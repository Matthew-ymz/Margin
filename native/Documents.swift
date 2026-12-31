import Cocoa
import Darwin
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
    // Keep the optional UTF-8 signature outside review coordinates. AppKit
    // JSON conversion can strip a leading U+FEFF from a nested string.
    private static let bom:[UInt8]=[0xef,0xbb,0xbf]
    static func decoded(_ data:Data)->String?{
        String(data:data.dropFirst(data.starts(with:bom) ? 3:0),encoding:.utf8)
    }
    private func fileBytes(_ raw:String)->Data{
        var data=Data()
        if base?.starts(with:Self.bom)==true{data.append(contentsOf:Self.bom)}
        data.append(contentsOf:raw.utf8)
        return data
    }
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
            guard data.count<=max,let str=Self.decoded(data),!str.contains("\0") else {throw MarginError.message("请用 UTF-8 保存文档后再打开。")}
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
        if let bytes,url?.pathExtension.lowercased() != "json"{try resumeReview(nextID,disk:bytes)}
        let (saved,migrated)=readState(id:nextID,legacy:url != nil && url?.pathExtension.lowercased() != "json" ? nextID:nil,disk:content)
        path=url;base=bytes;id=nextID;key=UUID().uuidString
        sessionIdentity=nil
        if saved.contains("\"sessionIdentity\""),let record=try? JSONSerialization.jsonObject(with:Data(saved.utf8)) as? Object {
            sessionIdentity=record["sessionIdentity"] as? String
        }
        typingRevision=nil
        return ["key":key,"name":label,"sample":url==nil,"writable":writable,"text":content,"state":saved,
                "directory":url?.deletingLastPathComponent().path ?? "","migrated":migrated,"diskHash":bytes.map(hash) ?? ""]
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
    private func reviewData(_ state:String,token:String,disk:Data?,committing:Bool=false,selection:ReviewSelection?=nil) throws ->Data {
        guard token==key else {throw MarginError.message("文档已切换，未修改之前的草稿。")}
        guard !fm.fileExists(atPath:stageURL(id).path) else{throw MarginError.message("有一笔审阅记录尚未写完，请重新打开文稿。")}
        guard state.utf8.count<=32*1024*1024,
              var object=try JSONSerialization.jsonObject(with:Data(state.utf8)) as? Object else {throw MarginError.message("草稿过大或格式有误，请导出副本。")}
        if let sessionIdentity{object["sessionIdentity"]=sessionIdentity}
        object.removeValue(forKey:"_priorReview")
        if writable,let base=disk{
            object["diskHash"]=hash(base)
            if committing {
                guard let doc=object["doc"] as? Object,let raw=doc["raw"] as? String,fileBytes(raw)==base else{
                    throw MarginError.message("审阅记录与本轮正文不匹配，未写入。")
                }
                try selection?.verifyDecisions(in:doc)
                object["_priorReview"]=try reviewDigest(id)
            }
            // Only dirty drafts require an additional copy of their merge base.
            if let raw=(object["doc"] as? Object)?["raw"] as? String,fileBytes(raw) != base {
                object["diskBase"]=Self.decoded(base)
            }
        }
        try fm.createDirectory(at:root,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        return try JSONSerialization.data(withJSONObject:object,options:.withoutEscapingSlashes)
    }
    func checkpoint(_ state:String,token:String) throws {
        try reviewData(state,token:token,disk:base).write(to:draftURL(id),options:.atomic)
    }
    // Stage the complete next review (including undo) before changing Markdown.
    // A crash between the two renames is resolved by matching both disk bytes
    // and the previous review. Never replay over a later local checkpoint.
    private func stageURL(_ id:String)->URL {root.appendingPathComponent("."+id+".review-stage")}
    private func reviewDigest(_ id:String)throws->String {
        let file=draftURL(id)
        return fm.fileExists(atPath:file.path) ? hash(try Data(contentsOf:file)) : ""
    }
    private func publishReview(_ id:String)throws{
        guard Darwin.rename(stageURL(id).path,draftURL(id).path)==0 else{
            throw MarginError.message("审阅记录已暂存，请重新打开文稿完成写入。")
        }
    }
    private func resumeReview(_ id:String,disk:Data)throws{
        let pending=stageURL(id)
        guard fm.fileExists(atPath:pending.path) else{return}
        let data=try Data(contentsOf:pending)
        if let obj=try JSONSerialization.jsonObject(with:data) as? Object,
           obj["diskHash"] as? String==hash(disk),
           obj["_priorReview"] as? String == (try reviewDigest(id)),
           let raw=(obj["doc"] as? Object)?["raw"] as? String,
           let text=Self.decoded(disk),text.utf8.elementsEqual(raw.utf8) {
            try publishReview(id)
        } else {
            let dir=root.deletingLastPathComponent().appendingPathComponent("Backups",isDirectory:true)
            try fm.createDirectory(at:dir,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            try fm.moveItem(at:pending,to:dir.appendingPathComponent("uncommitted-"+UUID().uuidString+".json"))
        }
    }
    func stageReview(_ raw:String,state:String,token:String,selection:ReviewSelection?=nil)throws {
        guard writable,try diskBytes()==base else{throw MarginError.message("文件已更新，未覆盖本地修改和批注。")}
        let data=try reviewData(state,token:token,disk:fileBytes(raw),committing:true,selection:selection)
        try data.write(to:stageURL(id),options:.atomic)
    }
    func commitReview(_ raw:String,state:String,token:String,selection:ReviewSelection?=nil)throws {
        try stageReview(raw,state:state,token:token,selection:selection)
        do{
            // An image-only update or a review decision must not rewrite the manuscript.
            if fileBytes(raw) != base {try replace(raw,token:token,backup:true)}
        }catch{
            try? fm.removeItem(at:stageURL(id))
            throw error
        }
        try publishReview(id)
    }
    func autosave(_ raw:String,state:String,revision:Int,token:String) throws {
        guard token==key,writable else{throw MarginError.message("当前文件不可写。")}
        if fileBytes(raw) != base {
            // Persist the draft against the previous disk version before committing.
            try checkpoint(state,token:token)
            try replace(raw,token:token,backup:revision != typingRevision)
            typingRevision=revision
        }
        try checkpoint(state,token:token)
    }
    // The path determines the local Drafts/Attachments keys. The session lookup
    // retains its original namespace across renames, but only the live URL is
    // used for workspace authorization, file I/O or assistant instructions.
    private(set) var sessionIdentity:String?
    var canRename:Bool { writable && path.map(NoteLink.isNote)==true }

    func renameDestination(_ input:String,token:String,otherTabs:[URL])throws->URL {
        guard key==token,canRename,let old=path else{throw MarginError.message("只能重命名已打开的 Markdown 文稿。")}
        let suffix="."+old.pathExtension
        var stem=input.trimmingCharacters(in:.whitespacesAndNewlines)
        if stem.lowercased().hasSuffix(suffix.lowercased()) {
            stem=String(stem.dropLast(suffix.count)).trimmingCharacters(in:.whitespaces)
        }
        guard !stem.isEmpty,stem != ".",stem != "..",
              stem.rangeOfCharacter(from:CharacterSet(charactersIn:"/:\\").union(.controlCharacters))==nil else{
            throw MarginError.message("请输入有效文件名，不能包含斜杠、反斜杠或冒号。")
        }
        let name=stem+suffix
        guard name.utf8.count<=255 else{throw MarginError.message("文件名太长，请缩短后再试。")}
        if name==old.lastPathComponent{return old}
        let parent=old.deletingLastPathComponent()
        let dest=parent.appendingPathComponent(name,isDirectory:false)
        guard dest.lastPathComponent==name,dest.deletingLastPathComponent().path==parent.path else{
            throw MarginError.message("只能修改当前文件的名称。")
        }
        guard !otherTabs.contains(dest) else{throw MarginError.message("另一个标签页已打开同名文件。")}
        let support=root.deletingLastPathComponent()
        guard PendingRevision.list(old,support).isEmpty else{
            throw MarginError.message("请先在「检查工作稿」中处理尚未写回的任务，再重命名。")
        }
        let nextID=hash(Data(dest.path.utf8))
        let updated=draftURL(nextID),newAttachments=commentLibrary(nextID).folder
        let conflict=MarginError.message("此文件夹已有同名文件，请换个名字。")
        let caseOnly=old.lastPathComponent.caseInsensitiveCompare(name) == .orderedSame
        if fm.fileExists(atPath:dest.path) && !caseOnly {throw conflict}
        guard !fm.fileExists(atPath:updated.path),!fm.fileExists(atPath:newAttachments.path),
              PendingRevision.list(dest,support).isEmpty else{
            throw MarginError.message("这个文件名已有关联的审阅记录或附件，请换个名字以免覆盖。")
        }
        return dest
    }

    func rename(_ input:String,token:String,state:String,otherTabs:[URL])throws->URL {
        let dest=try renameDestination(input,token:token,otherTabs:otherTabs)
        guard let old=path,let base,old.path != dest.path else{return dest}
        let name=dest.lastPathComponent,nextID=hash(Data(dest.path.utf8))
        let previous=draftURL(id),updated=draftURL(nextID)
        let attachments=commentImages.folder,newAttachments=commentLibrary(nextID).folder
        let caseOnly=old.lastPathComponent.caseInsensitiveCompare(name) == .orderedSame
        guard state.utf8.count<=32*1024*1024,
              var record=try JSONSerialization.jsonObject(with:Data(state.utf8)) as? Object,
              var doc=record["doc"] as? Object,doc["name"] as? String==label,
              let raw=doc["raw"] as? String,fileBytes(raw)==base else{
            throw MarginError.message("正文尚未保存，请先保存再重命名。")
        }
        doc["name"]=name;record["doc"]=doc
        if var undo=record["undo"] as? Object,var before=undo["before"] as? Object{
            before["name"]=name;undo["before"]=before;record["undo"]=undo
        }
        let identity=sessionIdentity ?? old.path
        record["sessionIdentity"]=identity
        record["diskHash"]=hash(base)
        let bytes=try JSONSerialization.data(withJSONObject:record)
        try fm.createDirectory(at:root,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        let coordinator=NSFileCoordinator()
        var error:NSError?,failure:Error?
        coordinator.coordinate(writingItemAt:old,options:.forMoving,writingItemAt:dest,options:[],error:&error){ from,to in
            do {
                guard from.path==old.path,to.path==dest.path,try diskBytes()==base else{
                    throw MarginError.message("文件已在外部更改，请重新加载后再试。")
                }
                // Publish the new review without overwriting any pre-existing
                // data. If the exclusive file move fails, restore the old keys.
                try bytes.write(to:updated,options:.withoutOverwriting)
                var movedAttachments=false
                do {
                    if fm.fileExists(atPath:attachments.path) {
                        try Self.moveExclusive(attachments,newAttachments)
                        movedAttachments=true
                    }
                    try Self.moveExclusive(old,dest,caseOnly:caseOnly)
                }catch{
                    if movedAttachments{try Self.moveExclusive(newAttachments,attachments)}
                    try fm.removeItem(at:updated)
                    throw error
                }
                path=dest;id=nextID;key=UUID().uuidString;sessionIdentity=identity
                try? fm.removeItem(at:previous)
                coordinator.item(at:old,didMoveTo:dest)
            }catch{failure=error}
        }
        if let failure{throw failure}
        if let error{throw error}
        return dest
    }
    private static func moveExclusive(_ from:URL,_ to:URL,caseOnly:Bool=false)throws{
        let result=from.withUnsafeFileSystemRepresentation{ a in
            to.withUnsafeFileSystemRepresentation{ b in renamex_np(a,b,UInt32(RENAME_EXCL)) }
        }
        if result==0{return}
        let code=errno
        if code==EEXIST {
            // A case-insensitive volume can see the old file at both names.
            // Never replace a distinct entry, including a symlink or hard link.
            let parent=from.deletingLastPathComponent()
            if caseOnly,let names=try? FileManager.default.contentsOfDirectory(atPath:parent.path),
               names.contains(from.lastPathComponent),!names.contains(to.lastPathComponent) {
                let intermediate=parent.appendingPathComponent(".margin-rename-"+UUID().uuidString)
                try moveExclusive(from,intermediate)
                do{try moveExclusive(intermediate,to)}
                catch{try moveExclusive(intermediate,from);throw error}
                return
            }
            throw MarginError.message("此文件夹已有同名文件，请换个名字。")
        }
        throw NSError(domain:NSPOSIXErrorDomain,code:Int(code))
    }

    private func diskBytes() throws ->Data{
        guard writable,let url=path,url.resolvingSymlinksInPath()==url,
              let attr=try? url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey]),
              attr.isRegularFile==true,(attr.fileSize ?? Int.max)<=4*1024*1024,
              let bytes=try? Data(contentsOf:url),!bytes.contains(0),String(data:bytes,encoding:.utf8) != nil
        else{throw MarginError.message("原文件已移动或暂不可读，本地草稿仍会保留。")}
        return bytes
    }
    func verifyReviewSaved(batchID:String?=nil)throws{
        let disk=try diskBytes()
        guard disk==base,let bytes=try? Data(contentsOf:draftURL(id)),
              let state=try? JSONSerialization.jsonObject(with:bytes) as? Object,
              let doc=state["doc"] as? Object,let raw=doc["raw"] as? String,
              fileBytes(raw)==disk,state["diskHash"] as? String==hash(disk) else{
            throw MarginError.message("正文和审阅记录还未同步，已保留工作稿。")
        }
        if let batchID,(doc["batches"] as? [Object])?.contains(where:{$0["id"] as? String==batchID}) != true {
            throw MarginError.message("本轮批注结果还未保存，工作稿已保留。")
        }
    }
    func external() -> Object {
        guard writable else{return ["key":key,"status":"same"]}
        do{
            let now=try diskBytes()
            if now==base{return ["key":key,"status":"same"]}
            return ["key":key,"status":"new","hash":hash(now),"text":Self.decoded(now) ?? ""]
        }catch{return ["key":key,"status":"missing","message":error.localizedDescription]}
    }
    func adopt(_ expected:String,token:String,preserve:String?) throws {
        guard key==token else {throw MarginError.message("文档已切换。")}
        let now=try diskBytes()
        guard hash(now)==expected else{throw MarginError.message("文件刚刚又有变化，请重新加载。")}
        if let preserve, let path, fileBytes(preserve) != now {
            let backups=root.deletingLastPathComponent().appendingPathComponent("Backups",isDirectory:true)
            try fm.createDirectory(at:backups,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            let name="local-"+UUID().uuidString+"-"+String(path.lastPathComponent.prefix(48))
            try fileBytes(preserve).write(to:backups.appendingPathComponent(name),options:.withoutOverwriting)
        }
        base=now;typingRevision=nil
    }

    func replace(_ raw:String,token:String,backup:Bool=false) throws {
        guard token==key, writable,let url=path,let previous=base else {throw MarginError.message("当前文档只支持另存。")}
        let bytes=fileBytes(raw)
        guard bytes.count<=4*1024*1024 else {throw MarginError.message("修改后的文件超过 4 MB，请导出副本。")}
        let err=MarginError.message("原文件已被其他程序改动或移动。没有覆盖文件，请导出副本。")
        var error:NSError?,failed:Error?
        NSFileCoordinator().coordinate(writingItemAt:url,options:.forReplacing,error:&error){ dest in
            do {
                // URL resource values may still describe the previous inode
                // immediately after an atomic write (including a rollback).
                let attrs=try fm.attributesOfItem(atPath:dest.path)
                guard dest.resolvingSymlinksInPath()==url,attrs[.type] as? FileAttributeType == .typeRegular,
                      (attrs[.size] as? NSNumber)?.intValue==previous.count,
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
