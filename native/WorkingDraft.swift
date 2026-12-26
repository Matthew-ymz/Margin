import Foundation

/// A private, disposable Markdown sibling keeps relative links valid. The
/// original is written only by Documents.replace after validating the return.
struct WorkingDraft {
    let url:URL
    let temporary:Bool
    let reference:String
    init(file:URL, root:URL, markdown:String, editing:Bool, absolute:Bool=false) throws {
        let folder=file.deletingLastPathComponent()
        guard folder.standardizedFileURL.resolvingSymlinksInPath().path==folder.path,
              file.standardizedFileURL.resolvingSymlinksInPath().path==file.path,
              file.path.hasPrefix(root.path+"/"), markdown.utf8.count<=4*1024*1024 else {
            throw MarginError.message("无法提供完整文稿。请检查文件大小和项目路径。")
        }
        let bytes=Data(markdown.utf8)
        if !editing && file.pathExtension.lowercased() != "json" && (try? Data(contentsOf:file))==bytes {
            url=file
            temporary=false
        } else {
            let stem=String(file.deletingPathExtension().lastPathComponent.prefix(45))
            let name=stem+".margin-"+UUID().uuidString.prefix(8).lowercased()+".md"
            url=folder.appendingPathComponent(name)
            temporary=true
            try bytes.write(to:url,options:.withoutOverwriting)
            do {try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)}
            catch {try? FileManager.default.removeItem(at:url);throw error}
        }
        reference=absolute ? url.path:String(url.path.dropFirst(root.path.count+1))
    }
    func clear(){
        guard temporary, let attr=try? url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey]),
              attr.isRegularFile==true || attr.isSymbolicLink==true else{return}
        try? FileManager.default.removeItem(at:url)
    }
    func read() throws ->String{
        let attr=try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
        guard temporary,attr.isRegularFile==true,attr.isSymbolicLink != true,
              (attr.fileSize ?? Int.max)<=4*1024*1024,
              let raw=try? String(contentsOf:url,encoding:.utf8),!raw.contains("\0"),
              !raw.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{
            throw MarginError.message("工作稿无效，原文未改动。")
        }
        return raw
    }
}
