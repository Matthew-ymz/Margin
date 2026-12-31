import Cocoa
import CryptoKit
import ImageIO
import UniformTypeIdentifiers

/// Each review owns a private directory. The frequently saved draft and its
/// undo snapshots hold only content IDs, never megabytes of clipboard bytes.
struct CommentImages: Sendable {
    let folder:URL
    private static let maxBytes=32*1024*1024
    private func identifier(_ bytes:Data)->String{
        SHA256.hash(data:bytes).map{String(format:"%02x",$0)}.joined()
    }
    private func url(_ id:String)throws->URL{
        guard id.count==64,id.allSatisfy({$0.isASCII && $0.isHexDigit}) else{
            throw MarginError.message("图片编号无效。")
        }
        return folder.appendingPathComponent(id+".png")
    }
    func read(_ id:String)throws->Data{
        let f=try url(id)
        guard let attr=try? f.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]),
              attr.isRegularFile==true,attr.isSymbolicLink != true,(attr.fileSize ?? Int.max)<=Self.maxBytes,
              let data=try? Data(contentsOf:f),identifier(data)==id else{
            throw MarginError.message("找不到图片或图片已损坏，请重新添加。")
        }
        return data
    }
    private func write(_ data:Data)throws->String{
        let id=identifier(data),dest=try url(id)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        try data.write(to:dest,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:dest.path)
        return id
    }
    static func png(_ bytes:Data,edge:Int)throws->Data{
        guard bytes.count<=Self.maxBytes else{throw MarginError.message("请选择 32 MB 以内的图片。")}
        guard let src=CGImageSourceCreateWithData(bytes as CFData,nil),
              let kind=CGImageSourceGetType(src),let type=UTType(kind as String),
              type.conforms(to:.image),!type.conforms(to:.svg),
              let props=CGImageSourceCopyPropertiesAtIndex(src,0,nil) as? [CFString:Any],
              let w=props[kCGImagePropertyPixelWidth] as? Int,let h=props[kCGImagePropertyPixelHeight] as? Int,
              w>0,h>0,w<=100_000_000/h,
              let image=CGImageSourceCreateThumbnailAtIndex(src,0,[
                kCGImageSourceCreateThumbnailFromImageAlways:true,
                kCGImageSourceCreateThumbnailWithTransform:true,
                kCGImageSourceThumbnailMaxPixelSize:min(edge,max(w,h))
              ] as CFDictionary) else{throw MarginError.message("无法读取这张图片，请使用截图、PNG 或 JPEG。")}
        let data=NSMutableData()
        guard let dst=CGImageDestinationCreateWithData(data,UTType.png.identifier as CFString,1,nil) else{throw MarginError.message("无法生成图片。")}
        CGImageDestinationAddImage(dst,image,nil)
        guard CGImageDestinationFinalize(dst),data.length<=Self.maxBytes else{throw MarginError.message("图片过大，请截取需要的部分。")}
        return data as Data
    }
    func add(_ bytes:Data)throws->String {try write(Self.png(bytes,edge:4096))}
    func display(_ id:String,small:Bool)throws->String{
        let data=try read(id)
        let pngData=small ? try Self.png(data,edge:200):data
        return "data:image/png;base64,"+pngData.base64EncodedString()
    }
    static func ids(_ doc:Object)->Set<String>{
        let rows=(doc["notes"] as? [Object] ?? []) + (doc["chat"] as? [Object] ?? [])
        return Set(rows.flatMap{$0["attachments"] as? [String] ?? []})
    }
    func portable(_ json:String)throws->String{
        guard var doc=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? Object else{throw MarginError.message("无法导出审阅记录。")}
        let ids=Self.ids(doc)
        if ids.isEmpty{return json}
        var pictures=[String:String](),size=json.utf8.count
        for id in ids{
            let src=try display(id,small:false)
            size+=src.utf8.count+100
            guard size<24*1024*1024 else{throw MarginError.message("含图片的审阅记录超过 24 MB，请减少附图后再导出。")}
            pictures[id]=src
        }
        doc["attachmentData"]=pictures
        let bytes=try JSONSerialization.data(withJSONObject:doc,options:[.withoutEscapingSlashes])
        guard bytes.count<=24*1024*1024 else{throw MarginError.message("含图片的审阅记录超过 24 MB。")}
        return String(decoding:bytes,as:UTF8.self)
    }
    func unpack(_ doc:Object)throws->String{
        var record=doc
        let pictures=record.removeValue(forKey:"attachmentData") as? [String:String] ?? [:]
        let prefix="data:image/png;base64,"
        for id in Self.ids(record){
            guard let value=pictures[id],value.hasPrefix(prefix),
                  let bytes=Data(base64Encoded:String(value.dropFirst(prefix.count))),
                  identifier(bytes)==id,bytes.starts(with:[137,80,78,71,13,10,26,10]) else{
                throw MarginError.message("审阅记录里的图片缺失或损坏。")
            }
            _=try Self.png(bytes,edge:200)
            _=try write(bytes)
        }
        return String(decoding:try JSONSerialization.data(withJSONObject:record),as:UTF8.self)
    }
    // Called only after a successful final checkpoint, never while editing.
    func discardUnused(draft:URL){
        let fm=FileManager.default
        guard let files=try? fm.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil),
              let bytes=try? Data(contentsOf:draft),let state=try? JSONSerialization.jsonObject(with:bytes) as? Object,
              let doc=state["doc"] as? Object else{return}
        let undo=(state["undo"] as? Object)?["before"] as? Object ?? [:]
        var keep=Self.ids(doc).union(Self.ids(undo))
        // A tab may own several conversations, including image-only drafts.
        for thread in [state]+(state["threads"] as? [Object] ?? []){
            keep.formUnion(thread["draftImages"] as? [String] ?? [])
            keep.formUnion(Self.ids(thread))
        }
        for file in files{
            let id=file.deletingPathExtension().lastPathComponent
            if !keep.contains(id),(try? url(id))?.path==file.path{try? fm.removeItem(at:file)}
        }
    }
}

/// Files visible to an assistant exist for this request only. Always use
/// absolute paths: a member checkout may be outside the agent's launch root.
struct CommentReferences {
    let files:[URL]
    let guide:String
    private let directory:URL?
    init(_ rows:[Object],library:CommentImages,beside file:URL?,chat:[String]=[])throws{
        let isChat = !chat.isEmpty
        guard !isChat || rows.isEmpty else{throw MarginError.message("聊天和批注图片不能混用。")}
        let groups:[Object]=isChat ? [["id":1,"attachments":chat]]:rows
        guard !groups.isEmpty else{files=[];guide="";directory=nil;return}
        let parent=file?.deletingLastPathComponent() ?? FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
        guard parent.standardizedFileURL.resolvingSymlinksInPath().path==parent.path else{throw MarginError.message("文稿目录已变化。")}
        let dir=parent.appendingPathComponent(".margin-refs-"+UUID().uuidString,isDirectory:true)
        let fm=FileManager.default
        try fm.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        var urls=[URL](),lines=[String](),total=0
        do{
            for row in groups {
                guard let number=row["id"] as? Int,number>0,let ids=row["attachments"] as? [String],(1...8).contains(ids.count)
                else{throw MarginError.message("图片列表无效。")}
                for (i,id) in ids.enumerated(){
                    let bytes=try library.read(id)
                    total+=bytes.count
                    guard total<=48*1024*1024 else{throw MarginError.message("图片合计超过 48 MB，请分批发送。")}
                    let url=dir.appendingPathComponent(isChat ? "chat-\(i+1).png":"note-\(number)-\(i+1).png")
                    try bytes.write(to:url,options:.withoutOverwriting)
                    urls.append(url)
                    let ref=file==nil ? "随附图片 \(urls.count)":"`"+url.path+"`"
                    lines.append((isChat ? "本轮聊天图片 \(i+1)":"批注 #\(number) 的参考图 \(i+1)")+"　"+ref)
                }
            }
            files=urls;directory=dir;guide="\n"+lines.joined(separator:"\n")
        }catch{try? fm.removeItem(at:dir);throw error}
    }
    func clear(){if let directory{try? FileManager.default.removeItem(at:directory)}}
}
