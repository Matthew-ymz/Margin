import Foundation

/// A checkout can be a project member without being the directory the chat runs in.
/// Keep the document boundary separate from the actual Orca launch address.
struct WorkspaceMatch {
    let row:Object
    let root:URL
    let documentRoot:URL
    let selector:String
    let projectID:String?
    let title:String
    let member:String?
    let remoteOnly:String?

    enum Missing:Error { case unmanaged }
    typealias Git = (URL,[String]) throws -> String?

    static func directory(_ path:String)->URL {
        URL(fileURLWithPath:path,isDirectory:true).standardizedFileURL.resolvingSymlinksInPath()
    }
    static func contains(_ folder:URL,_ root:URL)->Bool {
        folder.path==root.path || folder.path.hasPrefix(root.path+"/")
    }
    static func gitRoot(_ folder:URL)->URL? {
        var dir=folder
        while dir.path != "/" {
            if FileManager.default.fileExists(atPath:dir.appendingPathComponent(".git").path){return dir}
            dir.deleteLastPathComponent()
        }
        return nil
    }
    // Compare host and full repository path, never a basename, credential or substring.
    static func canonical(_ value:String)->String? {
        var url=value
        if !url.contains("://") {
            if let colon=url.firstIndex(of:":"),!url[..<colon].contains("/") {
                url.replaceSubrange(colon...colon,with:"/")
            }
            url="https://"+url
        }
        guard let parts=URLComponents(string:url),let host=parts.host,!host.isEmpty,
              ["https","http","ssh","git"].contains(parts.scheme?.lowercased() ?? ""),
              parts.query==nil,parts.fragment==nil else{return nil}
        var path=parts.percentEncodedPath
        if path.hasSuffix("/"){path.removeLast()}
        if path.hasSuffix(".git"){path.removeLast(4)}
        guard path.count>1 else{return nil}
        let authority=host.lowercased()+(parts.port.map{":"+String($0)} ?? "")
        return authority+(authority=="github.com" ? path.lowercased():path)
    }
    static func select(file:URL,rows:[Object],projects:() throws -> [Object],git:Git) throws -> WorkspaceMatch {
        let folder=file.standardizedFileURL.resolvingSymlinksInPath().deletingLastPathComponent()
        let local=rows.filter{($0["hostId"] as? String ?? "local")=="local" && $0["isArchived"] as? Bool != true}
        let checkout=gitRoot(folder)
        func route(_ row:Object,documentRoot:URL?=nil,project:String?=nil,member:String?=nil,remoteOnly:String?=nil)throws->WorkspaceMatch {
            guard let path=row["path"] as? String,path.hasPrefix("/"),
                  let address=row["address"] as? Object,address["environment"] as? String=="local",
                  let selector=address["worktree"] as? String,!selector.isEmpty else{
                throw MarginError.message("该工作区没有可验证的本机地址。请在 Orca 中检查。")
            }
            let root=directory(path)
            let repo=row["repo"] as? String ?? root.lastPathComponent
            let parent=(row["parentWorktreeId"] as? String).flatMap{ id in local.first{$0["worktreeId"] as? String==id}?["repo"] as? String }
            let title=parent.flatMap{$0==repo ? nil:$0+" / "+repo} ?? repo
            return WorkspaceMatch(row:row,root:root,documentRoot:documentRoot ?? root,selector:selector,
                                  projectID:project,title:title,member:member,remoteOnly:remoteOnly)
        }
        let direct=local.compactMap{row -> (URL,Object)? in
            guard let path=row["path"] as? String,path.hasPrefix("/") else{return nil}
            let root=directory(path)
            return contains(folder,root) ? (root,row):nil
        }
        if let depth=direct.map({$0.0.path.count}).max(){
            let choices=direct.filter{$0.0.path.count==depth}
            guard choices.count==1 else{throw MarginError.message("有多个同路径的工作区，请在 Orca 确认。")}
            let (root,row)=choices[0]
            // A folder workspace can intentionally contain several Git repositories.
            let nested=checkout.map{!contains(root,$0)} ?? false
            if !nested || !FileManager.default.fileExists(atPath:root.appendingPathComponent(".git").path) {
                return try route(row)
            }
        }

        let all=try projects()
        var candidates:[(project:Object,root:URL,name:String,remoteOnly:String?)]=[]
        var remote:String?
        if let checkout,let raw=try git(checkout,["config","--local","--get","remote.origin.url"]) {remote=canonical(raw)}
        for project in all {
            for item in project["members"] as? [Object] ?? [] {
                guard (item["sourceHostId"] as? String ?? "local") == "local",
                      let name=item["displayName"] as? String else{continue}
                let src=(item["sourcePath"] as? String).flatMap{$0.hasPrefix("/") ? directory($0):nil}
                if item["kind"] as? String=="folder" {
                    if let src,contains(folder,src){candidates.append((project,src,name,nil))}
                    continue
                }
                guard item["kind"] as? String=="git",let checkout else{continue}
                let key=(item["gitRemoteIdentity"] as? Object)?["canonicalKey"] as? String
                let sameRemote=remote != nil && key.flatMap(canonical)==remote
                if let src {
                    if src.path != checkout.path {
                        // An additional checkout must be listed by the source Git repository.
                        // A second clone of the same origin is not a linked worktree.
                        guard sameRemote,
                              let list=try git(src,["worktree","list","--porcelain","-z"]),
                              list.split(separator:"\0").contains("worktree "+checkout.path),
                              let common=try git(checkout,["rev-parse","--path-format=absolute","--git-common-dir"]),
                              let sourceCommon=try git(src,["rev-parse","--path-format=absolute","--git-common-dir"]),
                              directory(common).path==directory(sourceCommon).path else{continue}
                    }
                    if key != nil && !sameRemote {throw MarginError.message("本机仓库的 origin 与 Orca 项目成员不符，请核对仓库。")}
                }else if !sameRemote {continue}
                candidates.append((project,checkout,name,src==nil ? remote:nil))
            }
        }
        guard let depth=candidates.map({$0.root.path.count}).max() else{
            if !direct.isEmpty{throw MarginError.message("文件位于另一个嵌套的 Git 仓库，请先在 Orca 确认工作区。")}
            throw Missing.unmanaged
        }
        let best=candidates.filter{$0.root.path.count==depth}
        guard best.count==1,let match=best.first,let project=match.project["id"] as? String,
              let ids=match.project["sourceRepoIds"] as? [String] else {
            throw MarginError.message("文件对应多个项目或成员信息不完整，请先在 Orca 确认。")
        }
        let targets=local.filter{ids.contains($0["repoId"] as? String ?? "") && $0["isMainWorktree"] as? Bool==true}
        guard targets.count==1 else{throw MarginError.message("已找到项目成员，但无法唯一定位本机主工作区。")}
        return try route(targets[0],documentRoot:match.root,project:project,member:match.name,remoteOnly:match.remoteOnly)
    }
}
