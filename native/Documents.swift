import Cocoa
import CryptoKit
import ImageIO
import UniformTypeIdentifiers

final class Documents {
    let root:URL
    let fm=FileManager.default
    init(root:URL?=nil){
        self.root=root ?? FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Margin/Drafts",isDirectory:true)
    }
    private func hash(_ bytes:Data)->String { SHA256.hash(data:bytes).map {String(format:"%02x",$0)}.joined() }
    private(set) var path:URL?
    private var base:Data?
    private var typingRevision:Int?
    private(set) var id="sample"
    private(set) var key=UUID().uuidString
    var label:String {path?.lastPathComponent ?? "同步现象.md"}
    var writable:Bool {path != nil && path?.pathExtension.lowercased() != "json"}
    private func draftURL(_ id:String)->URL {root.appendingPathComponent(id+".json")}
    func commentLibrary(_ key:String)->CommentImages{
        CommentImages(folder:root.deletingLastPathComponent().appendingPathComponent("Attachments",isDirectory:true).appendingPathComponent(key,isDirectory:true))
    }
    var commentImages:CommentImages {commentLibrary(id)}
    var chatFiles:ChatFiles {ChatFiles(folder:commentImages.folder.appendingPathComponent("Files",isDirectory:true))}
    func cleanCommentImages(){
        commentImages.discardUnused(draft:draftURL(id))
        if let bytes=try? Data(contentsOf:draftURL(id)),let state=try? JSONSerialization.jsonObject(with:bytes) as? Object{
            chatFiles.sweep(state)
        }
    }
    func open(_ source:URL?) throws -> Object {
        var content="", nextID="sample", bytes:Data?
        let url=source?.standardizedFileURL.resolvingSymlinksInPath()
        if let url {
            let ext=url.pathExtension.lowercased()
            guard ["md","markdown","mdown","txt","json"].contains(ext),url.isFileURL else {throw MarginError.message("请打开 Markdown、文本或审阅记录。")}
            let attr=try url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey])
            let max=ext=="json" ? 24*1024*1024 : 4*1024*1024
            guard attr.isRegularFile==true,(attr.fileSize ?? Int.max)<=max else {throw MarginError.message("仅支持 4 MB 内的 Markdown 和 24 MB 内的记录。")}
            let data=try Data(contentsOf:url)
            guard data.count<=max,let str=String(data:data,encoding:.utf8),!str.contains("\0") else {throw MarginError.message("请用 UTF-8 保存文档后再打开。")}
            if ext=="json" {
                guard let obj=(try? JSONSerialization.jsonObject(with:data)) as? Object,obj["format"] as? String=="margin/1" else {throw MarginError.message("请选择 Margin 导出的审阅记录。")}
            }
            content=str;bytes=data
            nextID=hash(Data(url.path.utf8))
            if ext=="json"{nextID+="-"+hash(data)}
        }
        if url?.pathExtension.lowercased()=="json",let bytes,
           let record=try JSONSerialization.jsonObject(with:bytes) as? Object {
            let lib=commentLibrary(nextID)
            let restored=try ChatFiles(folder:lib.folder.appendingPathComponent("Files",isDirectory:true)).unpack(record)
            content=try lib.unpack(restored)
        }
        let (saved,migrated)=readState(id:nextID,legacy:url != nil && url?.pathExtension.lowercased() != "json" ? nextID:nil,disk:content)
        path=url;base=bytes;id=nextID;key=UUID().uuidString
        typingRevision=nil
        return ["key":key,"name":label,"sample":url==nil,"writable":writable,"text":content,"state":saved,"migrated":migrated,"diskHash":bytes.map(hash) ?? ""]
    }
    private func readState(id:String,legacy:String?,disk:String?) -> (String,Bool){
        var migrated=false
        var input=draftURL(id)
        var expected:String?
        if let legacy,!fm.fileExists(atPath:input.path) {
            let all=(try? fm.contentsOfDirectory(at:root,includingPropertiesForKeys:[.contentModificationDateKey])) ?? []
            let options=all.filter{$0.lastPathComponent.hasPrefix(legacy+"-") && $0.pathExtension=="json" && $0.lastPathComponent.count==134}
            func date(_ f:URL)->Date{(try? f.resourceValues(forKeys:[.contentModificationDateKey]))?.contentModificationDate ?? .distantPast}
            if let old=options.max(by:{date($0)<date($1)}) {
                input=old;expected=String(old.deletingPathExtension().lastPathComponent.suffix(64));migrated=true
            }
        }
        guard let bytes=try? Data(contentsOf:input) else{return ("",false)}
        if !migrated {
            guard let text=String(data:bytes,encoding:.utf8),text.first=="{" else{return ("",false)}
            return (text,false)
        }
        guard var state=(try? JSONSerialization.jsonObject(with:bytes)) as? Object else{return ("",false)}
        if let expected {
            state["diskHash"]=expected
            if let raw=(state["doc"] as? Object)?["raw"] as? String,hash(Data(raw.utf8))==expected{
                state["diskBase"]=raw
            }else if let disk,hash(Data(disk.utf8))==expected {
                state["diskBase"]=disk
            }else{ state["unknownBase"]=true }
        }
        guard let data=try? JSONSerialization.data(withJSONObject:state) else{return ("",false)}
        return (String(decoding:data,as:UTF8.self),migrated)
    }
    func checkpoint(_ state:String,token:String) throws {
        guard token==key else {throw MarginError.message("文档已切换，未修改之前的草稿。")}
        guard state.utf8.count<=32*1024*1024,
              var object=try JSONSerialization.jsonObject(with:Data(state.utf8)) as? Object else {throw MarginError.message("草稿过大或格式有误，请导出副本。")}
        if writable,let base{
            object["diskHash"]=hash(base)
            // Only dirty drafts require an additional copy of their merge base.
            if let raw=(object["doc"] as? Object)?["raw"] as? String,Data(raw.utf8) != base {
                object["diskBase"]=String(decoding:base,as:UTF8.self)
            }
        }
        try fm.createDirectory(at:root,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        try JSONSerialization.data(withJSONObject:object).write(to:draftURL(id),options:.atomic)
    }
    func autosave(_ raw:String,state:String,revision:Int,token:String) throws {
        guard token==key,writable else{throw MarginError.message("当前文件不可写。")}
        if Data(raw.utf8) != base {
            // Persist the draft against the previous disk version before committing.
            try checkpoint(state,token:token)
            try replace(raw,token:token,backup:revision != typingRevision)
            typingRevision=revision
        }
        try checkpoint(state,token:token)
    }
    private func diskBytes() throws ->Data{
        guard writable,let url=path,url.resolvingSymlinksInPath()==url,
              let attr=try? url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey]),
              attr.isRegularFile==true,(attr.fileSize ?? Int.max)<=4*1024*1024,
              let bytes=try? Data(contentsOf:url),!bytes.contains(0),String(data:bytes,encoding:.utf8) != nil
        else{throw MarginError.message("原文件已移动或暂不可读，本地草稿仍会保留。")}
        return bytes
    }
    func verifyReviewSaved()throws{
        let disk=try diskBytes()
        guard disk==base,let bytes=try? Data(contentsOf:draftURL(id)),
              let state=try? JSONSerialization.jsonObject(with:bytes) as? Object,
              let doc=state["doc"] as? Object,let raw=doc["raw"] as? String,
              Data(raw.utf8)==disk,state["diskHash"] as? String==hash(disk) else{
            throw MarginError.message("正文和审阅记录还未同步，已保留工作稿。")
        }
    }
    func external() -> Object {
        guard writable else{return ["key":key,"status":"same"]}
        do{
            let now=try diskBytes()
            if now==base{return ["key":key,"status":"same"]}
            return ["key":key,"status":"new","hash":hash(now),"text":String(decoding:now,as:UTF8.self)]
        }catch{return ["key":key,"status":"missing","message":error.localizedDescription]}
    }
    func adopt(_ expected:String,token:String,preserve:String?) throws {
        guard key==token else {throw MarginError.message("文档已切换。")}
        let now=try diskBytes()
        guard hash(now)==expected else{throw MarginError.message("文件刚刚又有变化，请重新加载。")}
        if let preserve, let path, Data(preserve.utf8) != now {
            let backups=root.deletingLastPathComponent().appendingPathComponent("Backups",isDirectory:true)
            try fm.createDirectory(at:backups,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            let name="local-"+UUID().uuidString+"-"+String(path.lastPathComponent.prefix(48))
            try Data(preserve.utf8).write(to:backups.appendingPathComponent(name),options:.withoutOverwriting)
        }
        base=now;typingRevision=nil
    }

    func replace(_ raw:String,token:String,backup:Bool=false) throws {
        guard token==key, writable,let url=path,let previous=base else {throw MarginError.message("当前文档只支持另存。")}
        let bytes=Data(raw.utf8)
        guard bytes.count<=4*1024*1024 else {throw MarginError.message("修改后的文件超过 4 MB，请导出副本。")}
        let err=MarginError.message("原文件已被其他程序改动或移动。没有覆盖文件，请导出副本。")
        var error:NSError?,failed:Error?
        NSFileCoordinator().coordinate(writingItemAt:url,options:.forReplacing,error:&error){ dest in
            do {
                guard dest.resolvingSymlinksInPath()==url,
                      (try dest.resourceValues(forKeys:[.fileSizeKey])).fileSize==previous.count,
                      try Data(contentsOf:dest)==previous else {throw err}
                if backup {
                    let backups=root.deletingLastPathComponent().appendingPathComponent("Backups",isDirectory:true)
                    try fm.createDirectory(at:backups,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
                    let original=backups.appendingPathComponent(String(Int(Date().timeIntervalSince1970))+"-"+UUID().uuidString.prefix(8)+"-"+String(dest.lastPathComponent.prefix(48)))
                    try previous.write(to:original,options:.withoutOverwriting)
                    guard try Data(contentsOf:dest)==previous else{throw err}
                }
                try bytes.write(to:dest,options:.atomic)
            } catch {failed=error}
        }
        if let error {throw error}
        if let failed {throw failed}
        base=bytes
        typingRevision=nil
    }
    func image(_ name:String)->String? {
        guard let url=path, writable else{return nil}
        return Self.loadImage(name,relativeTo:url)
    }
    static func resolveImageURL(_ name:String,relativeTo url:URL)->URL? {
        guard let rel=name.removingPercentEncoding,
              !rel.isEmpty,!rel.hasPrefix("/"),!rel.contains(":"),!rel.contains("\0"),
              !rel.split(separator:"/").contains(where:{$0.hasPrefix(".")}) else{return nil}
        let folder=url.deletingLastPathComponent().resolvingSymlinksInPath()
        let pic=folder.appendingPathComponent(rel).standardizedFileURL.resolvingSymlinksInPath()
        guard pic.path.hasPrefix(folder.path+"/"),
              ["jpg","jpeg","png","svg","heic","gif","webp","tiff"].contains(pic.pathExtension.lowercased()),
              let attr=try? pic.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey]),
              attr.isRegularFile==true,(attr.fileSize ?? Int.max)<=32*1024*1024 else{return nil}
        return pic
    }
    static func loadImage(_ name:String,relativeTo url:URL)->String? {
        guard let pic=resolveImageURL(name,relativeTo:url) else{return nil}
        // Original bytes are loaded only as inert <img> data, never inline SVG markup.
        if let mime=["png":"png","svg":"svg+xml","jpg":"jpeg","jpeg":"jpeg","gif":"gif","webp":"webp"][pic.pathExtension.lowercased()] {
            guard let bytes=try? Data(contentsOf:pic,options:.mappedIfSafe),!bytes.isEmpty else{return nil}
            return "data:image/"+mime+";base64,"+bytes.base64EncodedString()
        }
        guard let source=CGImageSourceCreateWithURL(pic as CFURL,nil),
              let thumb=CGImageSourceCreateThumbnailAtIndex(source,0,[
                kCGImageSourceCreateThumbnailFromImageAlways:true,
                kCGImageSourceCreateThumbnailWithTransform:true,
                kCGImageSourceThumbnailMaxPixelSize:1600
              ] as CFDictionary) else {return nil}
        guard let data=NSBitmapImageRep(cgImage:thumb).representation(using:.png,properties:[:]) else {return nil}
        return "data:image/png;base64,"+data.base64EncodedString()
    }
    func copyImage(_ name:String,fallbackDataURL:String="")->Bool {
        var pngData:Data?
        var img:NSImage?
        if let url=path,writable,!name.isEmpty,let pic=Self.resolveImageURL(name,relativeTo:url) {
            if pic.pathExtension.lowercased()=="png",let bytes=try? Data(contentsOf:pic) {
                pngData=bytes
                img=NSImage(data:bytes)
            } else {
                img=NSImage(contentsOf:pic)
            }
        }
        if img==nil && pngData==nil,let range=fallbackDataURL.range(of:";base64,") {
            let b64=String(fallbackDataURL[range.upperBound...])
            if let bytes=Data(base64Encoded:b64) {
                pngData=bytes
                img=NSImage(data:bytes)
            }
        }
        guard let image=img else{return false}
        let pb=NSPasteboard.general
        pb.clearContents()
        var wrote=false
        if let pngData {
            wrote=pb.setData(pngData,forType:.png) || wrote
        } else if let tiff=image.tiffRepresentation,let rep=NSBitmapImageRep(data:tiff),let png=rep.representation(using:.png,properties:[:]) {
            wrote=pb.setData(png,forType:.png) || wrote
        }
        if let tiff=image.tiffRepresentation {
            wrote=pb.setData(tiff,forType:.tiff) || wrote
        }
        return wrote
    }
    func imageHashes(_ names:[String])->[String:String] {
        guard let url=path,writable else{return [:]}
        var out:[String:String]=[:]
        for name in Set(names) {
            guard let pic=Self.resolveImageURL(name,relativeTo:url),
                  let bytes=try? Data(contentsOf:pic,options:.mappedIfSafe) else{continue}
            out[name]=hash(bytes)
        }
        return out
    }
    func backupImages(_ names:[String]) {
        guard let url=path,writable else{return}
        let backups=root.deletingLastPathComponent().appendingPathComponent("Backups",isDirectory:true)
        try? fm.createDirectory(at:backups,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        for name in Set(names) {
            guard let pic=Self.resolveImageURL(name,relativeTo:url),
                  let bytes=try? Data(contentsOf:pic) else{continue}
            let stamp=String(Int(Date().timeIntervalSince1970))
            let dest=backups.appendingPathComponent(stamp+"-img-"+UUID().uuidString.prefix(8)+"-"+String(pic.lastPathComponent.prefix(48)))
            try? bytes.write(to:dest,options:.withoutOverwriting)
        }
    }
    func writeRegionRef(_ dataURL:String)->String? {
        guard let url=path,writable,let range=dataURL.range(of:"data:image/png;base64,") else{return nil}
        let b64=String(dataURL[range.upperBound...])
        guard let bytes=Data(base64Encoded:b64),!bytes.isEmpty,bytes.count<=16*1024*1024 else{return nil}
        let folder=url.deletingLastPathComponent().resolvingSymlinksInPath()
        let name=".margin-region-"+UUID().uuidString.prefix(8).lowercased()+".png"
        let dest=folder.appendingPathComponent(name)
        do {
            try bytes.write(to:dest,options:.withoutOverwriting)
            try? fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:dest.path)
            return name
        } catch { return nil }
    }
    func cleanRegionRefs(_ names:[String]) {
        guard let url=path,writable else{return}
        let folder=url.deletingLastPathComponent().resolvingSymlinksInPath()
        for name in names {
            guard name.hasPrefix(".margin-region-"),name.hasSuffix(".png"),!name.contains("/"),!name.contains("..") else{continue}
            let target=folder.appendingPathComponent(name)
            try? fm.removeItem(at:target)
        }
    }
}
