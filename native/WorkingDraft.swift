import Foundation
import CryptoKit

/// A private Markdown sibling keeps relative links valid. The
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
        guard temporary else{throw MarginError.message("不能把原文当作工作稿。")}
        return try Self.readTemporary(url)
    }
    static func readTemporary(_ url:URL)throws->String{
        let attr=try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
        guard attr.isRegularFile==true,attr.isSymbolicLink != true,url.resolvingSymlinksInPath().path==url.path,
              (attr.fileSize ?? Int.max)<=4*1024*1024,
              let raw=try? String(contentsOf:url,encoding:.utf8),!raw.contains("\0"),
              !raw.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{
            throw MarginError.message("工作稿无效，原文未改动。")
        }
        return raw
    }
}


// Only metadata is kept here. The actual sibling stays at the path the
// assistant knows until BOTH the Markdown and its review checkpoint succeed.
struct ReviewSelection:Codable,Sendable {
    let version:String
    let targets:[Int]
    let instructions:String
    let hashes:[String:String]
    var chat:Bool?=nil
}
struct PendingRevision:Codable,Sendable {
    let id:String,source:String,name:String,baseHash:String,taskHash:String
    let agent:String,session:String,thread:String,binding:String,selection:ReviewSelection
    let created:Date
    var request:String?
    var promptSeen:Bool?
    var resultHash:String?
    var answer:String?

    static func hash(_ raw:String)->String{
        SHA256.hash(data:Data(raw.utf8)).map{String(format:"%02x",$0)}.joined()
    }
    init(file:URL,draft:WorkingDraft,base:String,task:String,agent:String,session:String,thread:String,binding:String,selection:ReviewSelection){
        id=UUID().uuidString;source=file.path;name=draft.url.lastPathComponent
        baseHash=Self.hash(base);taskHash=Self.hash(task)
        self.agent=agent;self.session=session;self.thread=thread
        self.binding=binding;self.selection=selection;created=Date()
    }
    static func folder(_ file:URL,_ root:URL)->URL{
        root.appendingPathComponent("Recoveries",isDirectory:true)
            .appendingPathComponent(hash(file.path),isDirectory:true)
    }
    private func recordURL(_ root:URL)->URL{
        Self.folder(URL(fileURLWithPath:source),root).appendingPathComponent(id+".json")
    }
    var url:URL {URL(fileURLWithPath:source).deletingLastPathComponent().appendingPathComponent(name)}
    var info:Object {
        ["id":id,"name":name,"time":created.timeIntervalSince1970*1000,
         "thread":thread,"workspace":binding,"agent":agent,"targets":selection.targets,
         "version":selection.version,"verified":resultHash != nil,"chat":selection.chat==true]
    }
    func save(_ root:URL)throws{
        let file=recordURL(root)
        try FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        try JSONEncoder().encode(self).write(to:file,options:.atomic)
    }
    static func list(_ file:URL,_ root:URL)->[Self]{
        let fm=FileManager.default
        let urls=(try? fm.contentsOfDirectory(at:folder(file,root),includingPropertiesForKeys:nil)) ?? []
        return urls.compactMap{ location -> Self? in
            guard location.pathExtension=="json",
                  let data=try? Data(contentsOf:location),
                  let item=try? JSONDecoder().decode(Self.self,from:data),
                  item.source==file.path,UUID(uuidString:item.id) != nil,
                  item.recordURL(root).path==location.path,
                  item.name.range(of:#"^.+\.margin-[a-f0-9]{8}\.md$"#,options:.regularExpression) != nil,
                  !item.name.contains("/"),item.url.resolvingSymlinksInPath().path==item.url.path,
                  fm.fileExists(atPath:item.url.path) else{return nil}
            return item
        }.sorted{$0.created>$1.created}
    }
    static func find(_ id:String,file:URL,root:URL)throws->Self{
        guard let ticket=list(file,root).first(where:{$0.id==id}) else{
            throw MarginError.message("找不到本轮工作稿，请检查原文所在目录。")
        }
        return ticket
    }
    func read()throws->String{
        try WorkingDraft.readTemporary(url)
    }
    mutating func finish(_ root:URL,answer:String,revised:String)throws{
        self.answer=answer;resultHash=Self.hash(revised);try save(root)
    }
    func verifyResult()throws{
        guard let resultHash,Self.hash(try read())==resultHash else{
            throw MarginError.message("工作稿另有更新，已保留。")
        }
    }
    func acknowledge(_ root:URL)throws{
        try verifyResult()
        try FileManager.default.removeItem(at:url)
        try FileManager.default.removeItem(at:recordURL(root))
    }
}
