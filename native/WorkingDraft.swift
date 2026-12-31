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
    // Nil only for chat, standalone proposals and tickets saved by older readers.
    var batchID:String?=nil
    var manual:[Int]?=nil
    // The saved ledger must account for the exact submitted set once. A
    // resolved row must not coexist with an active note under the same ID.
    func verifyDecisions(in doc:Object)throws {
        guard let batchID else{return}
        let error=MarginError.message("批注结果与本轮选择不一致，原稿和工作稿已保留。")
        guard let batch=(doc["batches"] as? [Object])?.first,batch["id"] as? String==batchID,
              let rows=batch["items"] as? [Object],let notes=doc["notes"] as? [Object] else{throw error}
        var remaining=Set(targets+(manual ?? []))
        var current=[Int:Object]()
        for n in notes{
            guard let id=n["id"] as? Int,current[id]==nil else{throw error}
            current[id]=n
        }
        for row in rows{
            guard let id=row["id"] as? Int,remaining.remove(id) != nil else{throw error}
            let note=current[id],outcome=note?["outcome"] as? Object
            switch row["status"] as? String {
            case "done":guard note==nil else{throw error}
            case "check":guard outcome?["batch"] as? String==batchID,outcome?["status"] as? String=="check" else{throw error}
            case "open":guard note != nil,outcome?["status"] as? String != "check" else{throw error}
            default:throw error
            }
        }
        guard remaining.isEmpty else{throw error}
    }
}

// A task owns exactly one result sheet. The assistant fills in the preassigned
// rows; its ordinary chat answer is never a second source of completion state.
struct ResultSheet:Sendable {
    let url:URL
    let batch:String
    private static let maxBytes=1024*1024
    init?(_ selection:ReviewSelection,beside draft:URL) {
        guard let id=selection.batchID,UUID(uuidString:id) != nil else{return nil}
        batch=id
        url=draft.deletingLastPathComponent().appendingPathComponent(".margin-results-"+id+".json")
    }
    func create(_ selection:ReviewSelection)throws {
        let ids=selection.targets
        guard !ids.isEmpty,ids.allSatisfy({$0>0}),Set(ids).count==ids.count,
              !selection.version.isEmpty,selection.batchID==batch else{
            throw MarginError.message("批注编号或版本不完整，未发送。")
        }
        let rows:[Object]=ids.map{["id":$0,"status":"","evidence":""]}
        let data=try JSONSerialization.data(withJSONObject:["schema":1,"batch":batch,"version":selection.version,"items":rows],options:[.prettyPrinted,.sortedKeys])
        guard data.count<=Self.maxBytes else{throw MarginError.message("本轮批注过多，请分批处理。")}
        try data.write(to:url,options:.withoutOverwriting)
        do{try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)}
        catch{try? FileManager.default.removeItem(at:url);throw error}
    }
    var instructions:String {
        """

        改稿后请填写本轮结果单 `\(url.path)`，保留原有 JSON 结构、批次、版本和编号。逐条填写 status 和 evidence。
        done 表示已完成。evidence 逐字复制一小段本轮新增、改写或删除的 Markdown 源文，含改动本身。新图可填正文里的相对路径，原地改图填原图路径。多条批注可引用同一处。
        open 表示未完成或只完成一部分，evidence 写原因。无需改稿或要人确认时填 check，并写明理由。
        不要把结果单或临时路径写入正文。最后用自然语言简述改动。
        """
    }
    func read()throws->Data? {
        let fm=FileManager.default
        guard fm.fileExists(atPath:url.path) else{return nil}
        let attr=try fm.attributesOfItem(atPath:url.path)
        guard attr[.type] as? FileAttributeType == .typeRegular,
              url.resolvingSymlinksInPath().path==url.path,((attr[.size] as? NSNumber)?.intValue ?? Int.max)<=Self.maxBytes else{
            throw MarginError.message("结果单路径或大小异常，工作稿已保留。")
        }
        let data=try Data(contentsOf:url)
        guard data.count<=Self.maxBytes else{throw MarginError.message("结果单超过 1 MB，工作稿已保留。")}
        return data
    }
    // A blocked request may legitimately produce only a status and a reason.
    // This is a delivery check; per-note acceptance belongs to the reader.
    func hasReply(_ data:Data?,for selection:ReviewSelection)->Bool {
        guard let data,let obj=(try? JSONSerialization.jsonObject(with:data)) as? Object,
              obj["schema"] as? Int==1,obj["batch"] as? String==batch,
              obj["version"] as? String==selection.version,let rows=obj["items"] as? [Object] else{return false}
        let ids=Set(selection.targets)
        return rows.contains{row in
            guard let id=row["id"] as? Int,ids.contains(id),let status=row["status"] as? String else{return false}
            return ["done","open","check"].contains(status)
        }
    }
    func clear()throws {
        if FileManager.default.fileExists(atPath:url.path){
            _=try read()
            try FileManager.default.removeItem(at:url)
        }
    }
}
struct PendingRevision:Codable,Sendable {
    let id:String,source:String,name:String,baseHash:String,taskHash:String
    let agent:String,session:String,thread:String,binding:String,selection:ReviewSelection
    let created:Date
    var request:String?
    var promptSeen:Bool?
    var resultHash:String?
    var answer:String?
    var resultSheet:Data?
    var sheet:ResultSheet? {ResultSheet(selection,beside:url)}
    var sheetText:String {resultSheet.flatMap{String(data:$0,encoding:.utf8)} ?? ""}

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
         "version":selection.version,"verified":resultHash != nil,"chat":selection.chat==true,"batchID":selection.batchID ?? "",
         "manual":selection.manual ?? []]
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
    mutating func finish(_ root:URL,answer:String,revised:String,results:Data?)throws{
        resultSheet=results
        self.answer=answer;resultHash=Self.hash(revised);try save(root)
    }
    func verifyResult()throws{
        guard let resultHash,Self.hash(try read())==resultHash else{
            throw MarginError.message("工作稿另有更新，已保留。")
        }
        guard try sheet?.read()==resultSheet else{throw MarginError.message("批注结果单另有更新，工作稿已保留。")}
    }
    func acknowledge(_ root:URL)throws{
        try verifyResult()
        try sheet?.clear()
        try FileManager.default.removeItem(at:url)
        try FileManager.default.removeItem(at:recordURL(root))
    }
}
