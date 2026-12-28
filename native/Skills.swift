import Foundation
import CryptoKit

// Only enumerate known installation directories. The WebView chooses opaque
// IDs; it cannot supply a filesystem path to read at send time.
struct SkillLibrary {
    struct Skill {
        let id:String,name:String,detail:String,source:String,file:URL
        var row:Object { ["id":id,"name":name,"detail":detail,"source":source] }
    }
    let home:URL
    init(home:URL=FileManager.default.homeDirectoryForCurrentUser){self.home=home}
    static var current:Self {
        #if MARGIN_TEST || WINDOW_CHECK
        return Self(home:URL(fileURLWithPath:CommandLine.arguments[2]).appendingPathComponent("SkillsHome"))
        #else
        return Self()
        #endif
    }
    private func folders(_ root:URL)->[URL]{
        let all=(try? FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:[.isDirectoryKey],options:.skipsHiddenFiles)) ?? []
        return all.filter{(try? $0.resourceValues(forKeys:[.isDirectoryKey]).isDirectory)==true}
            .sorted{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}
    }
    private func metadata(_ url:URL)->(String,String)? {
        guard let info=try? url.resourceValues(forKeys:[.isRegularFileKey,.ubiquitousItemDownloadingStatusKey]),
              info.isRegularFile==true,info.ubiquitousItemDownloadingStatus != .notDownloaded,
              let stream=try? FileHandle(forReadingFrom:url) else{return nil}
        defer{try? stream.close()}
        guard let data=try? stream.read(upToCount:8192),!data.isEmpty,!data.contains(0) else{return nil}
        let lines=String(decoding:data,as:UTF8.self).split(whereSeparator:{$0.isNewline}).map(String.init)
        var name=url.deletingLastPathComponent().lastPathComponent,detail="",multiline=false
        if lines.first?.trimmingCharacters(in:.whitespaces)=="---"{
            for line in lines.dropFirst(){
                if line=="---"{break}
                if multiline && line.first?.isWhitespace==true{
                    detail+=" "+line.trimmingCharacters(in:.whitespaces);continue
                }
                multiline=false
                let pair=line.split(separator:":",maxSplits:1,omittingEmptySubsequences:false)
                guard pair.count==2 else{continue}
                let value=pair[1].trimmingCharacters(in:.whitespaces).trimmingCharacters(in:CharacterSet(charactersIn:"\"'"))
                if pair[0]=="name"{name=value}
                if pair[0]=="description"{
                    multiline=value.isEmpty || value.hasPrefix(">") || value.hasPrefix("|")
                    detail=multiline ? "":value
                }
            }
        }
        guard !name.isEmpty,name.count<=100,!name.contains("/"),name.rangeOfCharacter(from:.controlCharacters)==nil else{return nil}
        return (name,String(detail.trimmingCharacters(in:.whitespaces).prefix(480)))
    }
    func catalog()->[Skill]{
        var paths=Set<String>(),names=Set<String>(),items=[Skill]()
        let roots=[(".agents/skills","共享"),(".codex/skills","Codex"),(".codex/skills/.system","Codex 内置"),
                   (".gemini/antigravity/skills","Antigravity"),(".gemini/antigravity-cli/skills","Antigravity"),
                   (".gemini/skills","Gemini"),(".codebuddy/skills","CodeBuddy"),(".claude/skills","Claude")]
        let plugins=home.appendingPathComponent(".codex/plugins/cache")
        let orca=URL(fileURLWithPath:"/Applications/Orca.app/Contents/Resources/native-chat-visuals/skills")
        var allowed=(roots.map{home.appendingPathComponent($0.0)}+[plugins]).map{$0.resolvingSymlinksInPath().path+"/"}
        if home==FileManager.default.homeDirectoryForCurrentUser{allowed.append(orca.path+"/")}
        func add(_ root:URL,_ source:String,plugin:String?=nil){
            for folder in folders(root) {
                let file=folder.appendingPathComponent("SKILL.md").resolvingSymlinksInPath()
                guard file.lastPathComponent=="SKILL.md",allowed.contains(where:{file.path.hasPrefix($0)}),
                      paths.insert(file.path).inserted,let (title,detail)=metadata(file) else{continue}
                let name=plugin.map{$0+":"+title} ?? title
                guard names.insert(name.lowercased()).inserted else{continue}
                let id=SHA256.hash(data:Data(file.path.utf8)).map{String(format:"%02x",$0)}.joined()
                items.append(Skill(id:id,name:name,detail:detail,source:source,file:file))
            }
        }
        for (path,source) in roots{add(home.appendingPathComponent(path),source)}
        if home==FileManager.default.homeDirectoryForCurrentUser{add(orca,"Orca")}
        var latest=[String:URL]()
        for provider in folders(plugins){
            for plugin in folders(provider){
                let name=plugin.lastPathComponent
                for version in folders(plugin){
                    if let prev=latest[name],prev.lastPathComponent.localizedStandardCompare(version.lastPathComponent) != .orderedAscending{continue}
                    latest[name]=version
                }
            }
        }
        for name in latest.keys.sorted(){
            if let version=latest[name]{add(version.appendingPathComponent("skills"),"插件缓存",plugin:name)}
        }
        return items
    }

    func guide(ids:[String],inline:Bool)throws->String{
        guard !ids.isEmpty else{return ""}
        let installed=catalog()
        var parts=["本轮明确引用下列技能，请结合用户本轮要求使用。若技能或依赖不可用，请说明限制。不要把技能路径或说明写入文稿。"]
        var seen=Set<String>(),bytes=0
        for id in ids where seen.insert(id).inserted{
            guard let item=installed.first(where:{$0.id==id}) else{throw MarginError.message("引用的技能已移动或卸载，请重新选择。")}
            if inline {
                let size=try item.file.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? Int.max
                guard size<=120000-bytes,let data=try? Data(contentsOf:item.file),data.count<=120000-bytes,
                      let text=String(data:data,encoding:.utf8) else{throw MarginError.message("技能说明无法完整读取或超过 120 KB，请减少引用或使用项目会话。")}
                bytes+=data.count
                parts.append("技能 /"+item.name+" 的 SKILL.md（独立会话只提供主说明，不含脚本或其他文件）\n"+text)
            }else{
                parts.append("使用 /"+item.name+"，请先读取 `"+item.file.path+"`。")
            }
        }
        return "\n\n"+parts.joined(separator:"\n")+"\n"
    }
}
