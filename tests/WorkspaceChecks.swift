import Foundation

/// No provider, network or personal repository is used by this check.
@main struct WorkspaceChecks {
    static func main() throws {
        let fm=FileManager.default
        let root=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        defer{try? fm.removeItem(at:root)}
        func folder(_ name:String,git:Bool=true)throws->URL{
            let d=root.appendingPathComponent(name,isDirectory:true)
            try fm.createDirectory(at:git ? d.appendingPathComponent(".git"):d,withIntermediateDirectories:true)
            return d
        }
        let base=try folder("parent"), sibling=try folder("child"), clone=try folder("child-copy")
        let linked=try folder("linked"), nested=try folder("parent/embedded"), ordinary=try folder("普通文稿",git:false)
        func row(_ path:URL,_ name:String)->Object {
            ["path":path.path,"repoId":name,"repo":name,"worktreeId":name,"isMainWorktree":true,
             "address":["environment":"local","worktree":"identity:"+name]]
        }
        let primary=row(base,"Project")
        var child=row(sibling,"Child")
        child["parentWorktreeId"]="Project"
        var member:Object=["kind":"git","displayName":"Child","sourcePath":sibling.path,
                           "gitRemoteIdentity":["canonicalKey":"github.com/owner/child"]]
        func catalog(_ item:Object)->Object{["id":"project","members":[item],"sourceRepoIds":["Project"]]}
        let remote="git@github.com:Owner/Child.git"
        func select(_ dir:URL,_ rows:[Object],_ items:[Object],origin:String?=nil)throws->WorkspaceMatch{
            try WorkspaceMatch.select(file:dir.appendingPathComponent("test.md"),rows:rows,projects:{items}){src,args in
                switch args.first {
                case "config":return origin ?? remote
                case "worktree":return "worktree "+sibling.path+"\0\0worktree "+linked.path+"\0"
                case "rev-parse":return sibling.appendingPathComponent(".git").path
                default:return nil
                }
            }
        }
        func rejected(_ op:()throws->WorkspaceMatch){
            do{_=try op();fatalError("ambiguous or unverified route")}catch{}
        }
        let direct=try select(sibling,[primary,child],[catalog(member)])
        precondition(direct.title=="Project / Child" && direct.selector=="identity:Child" && direct.member==nil)
        let viaParent=try select(sibling,[primary],[catalog(member)])
        precondition(viaParent.documentRoot.path==sibling.path && viaParent.root.path==base.path && viaParent.remoteOnly==nil)
        let worktree=try select(linked,[primary],[catalog(member)])
        precondition(worktree.documentRoot.path==linked.path && worktree.member=="Child")
        rejected{try select(clone,[primary],[catalog(member)])}
        rejected{try select(sibling,[primary],[catalog(member)],origin:"https://github.com/other/child.git")}
        rejected{try select(sibling,[primary],[catalog(member),catalog(member)])}
        rejected{try select(sibling,[primary,child,child],[catalog(member)])}
        rejected{try select(nested,[primary],[])}
        rejected{try select(sibling,[],[catalog(member)])}
        var otherHost=member;otherHost["sourceHostId"]="ssh:elsewhere"
        rejected{try select(sibling,[primary],[catalog(otherHost)])}
        let plain=try select(ordinary,[primary],[catalog(["kind":"folder","displayName":"Other","sourcePath":ordinary.path])])
        precondition(plain.member=="Other" && plain.documentRoot.path==ordinary.path)
        member.removeValue(forKey:"sourcePath")
        let afterMerge=try select(sibling,[primary],[catalog(member)])
        precondition(afterMerge.remoteOnly=="github.com/owner/child")
        rejected{try select(sibling,[primary],[catalog(member)],origin:"https://github.com/owner/child-ish.git")}
        rejected{try select(sibling,[primary],[catalog(member)],origin:"https://github.com.evil.test/owner/child.git")}
        // Only a verified member may use an absolute reference in a different workspace.
        func workspace(_ m:WorkspaceMatch)->Workspace{
            Workspace(route:m,id:"id",project:"project",branch:"main",agents:["codex"])
        }
        let ws=workspace(viaParent)
        precondition(ws.binding != workspace(afterMerge).binding && ws.binding != ws.selector)
        let file=sibling.appendingPathComponent("test.md")
        try Data("original".utf8).write(to:file)
        let read=try ws.draft(file:file,markdown:"original",editing:false)
        precondition(read.reference==file.path && !read.temporary)
        let local=try workspace(direct).draft(file:file,markdown:"original",editing:false)
        precondition(local.reference=="test.md")
        let draft=try ws.draft(file:file,markdown:"changes",editing:true)
        precondition(draft.temporary && draft.reference==draft.url.path && draft.url.deletingLastPathComponent().path==sibling.path)
        let changed=try draft.read()
        draft.clear()
        let original=try String(contentsOf:file,encoding:.utf8)
        precondition(changed=="changes" && !fm.fileExists(atPath:draft.url.path) && original=="original")
        let alias=sibling.appendingPathComponent("alias")
        try fm.createSymbolicLink(at:alias,withDestinationURL:clone)
        do{_=try ws.draft(file:alias.appendingPathComponent("test.md"),markdown:"block",editing:true);fatalError("outside member")}catch{}
        print("Workspace selection, membership, ambiguity, links and draft boundaries passed")
    }
}
