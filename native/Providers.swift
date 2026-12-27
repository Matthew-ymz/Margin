import Foundation
import CryptoKit
import Darwin

enum Providers {
    static let ids=["antigravity","codex","codebuddy"]
    static let orca=URL(fileURLWithPath:"/Applications/Orca.app/Contents/Resources/bin/orca")
    static let home=FileManager.default.homeDirectoryForCurrentUser.path
    static let dirs=[home+"/.npm-global/bin",home+"/.local/bin","/opt/homebrew/bin","/usr/local/bin","/usr/bin","/bin","/usr/sbin","/sbin"]
    static func binary(_ name:String)->URL? {
        if name=="antigravity" {return Antigravity.binary}
        guard ids.contains(name) else{return nil}
        return dirs.lazy.map{URL(fileURLWithPath:$0+"/"+name)}.first{FileManager.default.isExecutableFile(atPath:$0.path)}
    }
    static var installed:[Bool]{ids.map{binary($0) != nil}}
}

struct Workspace {
    let route:WorkspaceMatch
    let id:String, project:String, branch:String, agents:[String]
    var root:URL {route.root}
    var selector:String {route.selector}
    // The UI echoes this token on send. An indirect route must never be
    // interchangeable with the workspace root or with a different member.
    var binding:String {
        guard let member=route.member else{return selector}
        let key=[project,root.path,member,route.documentRoot.path,route.remoteOnly ?? "path"].joined(separator:"\0")
        return selector+"#"+SHA256.hash(data:Data(key.utf8)).map{String(format:"%02x",$0)}.joined()
    }
    var approvalKey:String {"confirmedMember.v1."+binding}
    var needsApproval:Bool {route.remoteOnly != nil && !UserDefaults.standard.bool(forKey:approvalKey)}
    var info:Object {
        let name=route.title+(route.member.map{" / "+$0} ?? "")
        return ["path":route.documentRoot.path,"workspacePath":root.path,"selector":binding,
                "workspace":id,"project":project,"name":name,"title":route.title,"memberName":route.member ?? "",
                "branch":branch,"agents":agents,
                "member":route.member != nil,"confirm":needsApproval]
    }
    func draft(file:URL,markdown:String,editing:Bool)throws->WorkingDraft{
        try WorkingDraft(file:file,root:route.documentRoot,markdown:markdown,editing:editing,absolute:route.member != nil)
    }
}

final class AssistantJob: @unchecked Sendable {
    var progress: (@Sendable (String)->Void)?
    private let mutex=NSLock()
    private var stopped=false, running:Process?
    private let agy=Antigravity()
    var isRunning:Bool {
        mutex.lock()
        let live=running?.isRunning==true
        mutex.unlock()
        return live || agy.isRunning
    }
    private var cancelled:Bool {mutex.lock();defer{mutex.unlock()};return stopped}
    func stop(){
        mutex.lock();stopped=true
        if let task=running,task.isRunning {task.terminate()}
        mutex.unlock();agy.stop()
    }
    private func command(_ exe:URL,_ args:[String],in folder:URL, stdin:Data?=nil, timeout:TimeInterval=18) throws -> (Data,Int32) {
        let proc=Process(), out=Pipe(), input=Pipe()
        proc.executableURL=exe;proc.arguments=args;proc.currentDirectoryURL=folder
        let allowed=["HOME","USER","LOGNAME","SHELL","TMPDIR","LANG","LC_ALL","HTTP_PROXY","HTTPS_PROXY","ALL_PROXY","NO_PROXY","http_proxy","https_proxy","all_proxy","no_proxy","SSL_CERT_FILE"]
        var env=ProcessInfo.processInfo.environment.filter{allowed.contains($0.key)}
        env["PWD"]=folder.path;env["PATH"]=Providers.dirs.joined(separator:":")
        env["NO_COLOR"]="1";env["DISABLE_AUTOUPDATER"]="1"
        proc.environment=env
        proc.standardInput=stdin==nil ? FileHandle.nullDevice:input
        proc.standardOutput=out;proc.standardError=FileHandle.nullDevice
        guard !cancelled else{throw MarginError.message("已停止等待。")}
        try proc.run()
        mutex.lock();running=proc;let stopNow=stopped;mutex.unlock()
        if stopNow,proc.isRunning{proc.terminate()}
        let watchdog=DispatchWorkItem{
            if proc.isRunning {
                proc.terminate()
                DispatchQueue.global().asyncAfter(deadline:.now()+1){if proc.isRunning{kill(proc.processIdentifier,SIGKILL)}}
            }
        }
        DispatchQueue.global().asyncAfter(deadline:.now()+timeout,execute:watchdog)
        defer{watchdog.cancel();mutex.lock();running=nil;mutex.unlock()}
        if let stdin{
            DispatchQueue.global().async {
                try? input.fileHandleForWriting.write(contentsOf:stdin)
                try? input.fileHandleForWriting.close()
            }
        }
        var output=Data(),lineData=Data()
        while true {
            let block=out.fileHandleForReading.availableData
            if block.isEmpty {break}
            if output.count+block.count>8_000_000 {
                if proc.isRunning{proc.terminate()}
                throw MarginError.message("助手返回的数据过大，请缩小本轮范围。")
            }
            output.append(block)
            if exe != Providers.orca {
                lineData.append(block)
                while let end=lineData.firstIndex(of:10) {
                    let line=Data(lineData[..<end]);lineData.removeSubrange(...end)
                    guard let event=try? JSONSerialization.jsonObject(with:line) as? Object else {continue}
                    switch event["type"] as? String {
                    case "thread.started","system": progress?("会话已启动")
                    case "turn.started":progress?("已接收任务，正在处理")
                    case "item.started":progress?("收到新的处理状态")
                    case "assistant","item.completed":progress?("收到回复更新")
                    case "turn.completed","result":progress?("已返回结果")
                    default:break
                    }
                }
            }
        }
        proc.waitUntilExit()
        if cancelled{throw MarginError.message("已停止等待。")}
        return (output,proc.terminationStatus)
    }
    private func orca(_ args:[String],at dir:URL,wait:Double=15) throws -> Object {
        let (bytes,_)=try command(Providers.orca,args+["--environment","local","--json"],in:FileManager.default.homeDirectoryForCurrentUser,timeout:wait)
        if let obj=try? JSONSerialization.jsonObject(with:bytes) as? Object {
            if let result=obj["result"] as? Object {return result}
            let code=(obj["error"] as? Object)?["code"] as? String ?? ""
            if code.contains("ambiguous"){throw MarginError.message("目录对应多个 Orca 工作区，无法自动绑定。")}
            if code.contains("not_found"){throw MarginError.message("未找到对应的 Orca 工作区或会话。")}
            if code.contains("runtime"){throw MarginError.message("Orca 未就绪，请确认 Orca 已启动。")}
        }
        throw MarginError.message("Orca 未确认操作。请在 Orca 检查会话，未自动重复发送。")
    }
    func gitValue(_ dir:URL,_ args:[String]) throws -> String? {
        let (bytes,code)=try command(URL(fileURLWithPath:"/usr/bin/git"),["--no-optional-locks"]+args,in:dir,timeout:5)
        guard code==0 else{return nil}
        return String(data:bytes,encoding:.utf8)?.trimmingCharacters(in:.newlines)
    }
    func resolve(_ path:URL) throws -> Workspace {
        let folder=path.resolvingSymlinksInPath().deletingLastPathComponent()
        let response=try orca(["worktree","ps","--limit","10000"],at:folder)
        guard response["truncated"] as? Bool != true,let rows=response["worktrees"] as? [Object] else{
            throw MarginError.message("工作区列表不完整。")
        }
        let route=try WorkspaceMatch.select(file:path,rows:rows,projects:{
            let catalog=try self.orca(["project","list"],at:folder)
            guard catalog["truncated"] as? Bool != true,let projects=catalog["projects"] as? [Object] else {
                throw MarginError.message("未能核对 Orca 项目成员。")
            }
            return projects
        },git:gitValue)
        let result=try orca(["worktree","show","--worktree",route.selector],at:folder)
        guard let w=result["worktree"] as? Object,let addr=w["address"] as? Object,
              addr["environment"] as? String=="local",addr["worktree"] as? String==route.selector,
              let raw=w["path"] as? String,WorkspaceMatch.directory(raw).path==route.root.path,
              let id=w["id"] as? String,id==route.row["worktreeId"] as? String,
              w["isArchived"] as? Bool != true, WorkspaceMatch.contains(folder,route.documentRoot),
              route.projectID==nil || w["projectId"] as? String==route.projectID else{
            throw MarginError.message("项目路径或工作区已变化，请重新检测。")
        }
        let agents=try orca(["agent","installed","--worktree",route.selector],at:route.root)
        let ids=(agents["agents"] as? [Object] ?? []).compactMap{$0["id"] as? String}
        var branch=""
        if route.member != nil && WorkspaceMatch.gitRoot(route.documentRoot)?.path==route.documentRoot.path {
            branch=(try gitValue(route.documentRoot,["rev-parse","--abbrev-ref","HEAD"])) ?? ""
        }else if route.member==nil,let ref=w["branch"] as? String,ref.hasPrefix("refs/heads/"){
            branch=String(ref.dropFirst("refs/heads/".count))
        }
        return Workspace(route:route,id:id,project:w["projectId"] as? String ?? id,branch:branch,agents:ids)
    }
    func models(agent:String,file:URL?,selector:String) throws -> [Object] {
        guard Providers.ids.contains(agent) else {throw MarginError.message("未知助手。")}
        var args=["agent","models","--agent",agent]
        if !selector.isEmpty {
            guard let file else{throw MarginError.message("文档已关闭。")}
            let ws=try resolve(file)
            guard ws.binding==selector,!ws.needsApproval else{throw MarginError.message("工作区已变化。")}
            args += ["--worktree",ws.selector]
        }
        let response=try orca(args,at:FileManager.default.homeDirectoryForCurrentUser,wait:30)
        let rows=(response["models"] as? [Object] ?? []).compactMap { row -> Object? in
            guard let id=row["id"] as? String,ModelChoice.valid(id) else{return nil}
            let efforts=(row["efforts"] as? [Object] ?? []).compactMap{$0["value"] as? String}
                .filter{!$0.isEmpty && ModelChoice.levels.contains($0)}
            return ["id":id,"label":row["label"] as? String ?? id,"levels":efforts,
                    "preferred":row["isDefault"] as? Bool ?? false,"initial":row["defaultEffort"] as? String ?? ""]
        }
        guard !rows.isEmpty else{throw MarginError.message("没有获取到可用模型。")}
        return rows
    }
    private func projectRun(_ task:String,agent:String,file:URL,selector:String,thread:String,links:URL,markdown:String,batch:Bool,choice:ModelChoice,selection:ReviewSelection?) throws -> Object {
        progress?("正在核对文档所属项目")
        let ws=try resolve(file)
        guard ws.binding==selector,!ws.needsApproval,ws.agents.contains(agent),UUID(uuidString:thread) != nil else{
            throw MarginError.message("项目或可用助手发生变化。请重新打开文稿并确认项目。")
        }
        let identity=([ws.project,ws.binding,file.path,thread,agent]+choice.keyParts).joined(separator:"\0")
        let key=SHA256.hash(data:Data(identity.utf8)).map{String(format:"%02x",$0)}.joined()
        let index=links.appendingPathComponent(key+".txt")
        let sid:String
        if let saved=try? String(contentsOf:index,encoding:.utf8),UUID(uuidString:saved) != nil {
            sid=saved
            progress?("正在连接原 Orca 会话")
            let show=try orca(["agent","show","orca_session_id:"+sid],at:ws.root)
            let places=show["places"] as? [Object] ?? []
            guard !places.isEmpty,places.allSatisfy({$0["worktreeId"] as? String==ws.id && $0["agent"] as? String==agent}) else{
                throw MarginError.message("会话位置已改变，请新开会话。")
            }
            if places.contains(where:{["working","blocked"].contains($0["state"] as? String ?? "")}) {
                throw MarginError.message("此会话仍在 Orca 工作，完成或停止后再发送。")
            }
            let last=try orca(["agent","read","orca_session_id:"+sid,"--limit","1"],at:ws.root)
            guard last["agent"] as? String==agent,last["kind"] as? String=="chat",last["state"] as? String != "working" else{
                throw MarginError.message("原 Orca 会话不可用或仍在处理，请在 Orca 检查。")
            }
        }else{
            progress?("正在项目中新建 Orca 会话")
            try FileManager.default.createDirectory(at:links,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            let launched=try orca(["agent","launch","--agent",agent,"--surface","chat","--worktree",ws.selector]+choice.orcaArguments,at:ws.root,wait:40)
            guard let outcome=launched["outcome"] as? Object,outcome["kind"] as? String=="structured",
                  let handle=outcome["sessionId"] as? String,UUID(uuidString:handle) != nil,
                  launched["worktreeId"] as? String==ws.id else{
                throw MarginError.message("Orca 未在目标工作区创建聊天会话，未提交文档。")
            }
            sid=handle
            try Data(sid.utf8).write(to:index,options:.atomic)
        }
        let chatEdit = !batch && selection?.chat==true
        let editable=batch || chatEdit
        let draft=try ws.draft(file:file,markdown:markdown,editing:editable)
        var ticket:PendingRevision?
        defer{if ticket==nil{draft.clear()}}
        let support=links.deletingLastPathComponent()
        let action=batch ? "请通读并直接修改工作稿" : chatEdit ? "当前 Markdown 的本轮工作稿为" : "请通读"
        let chatRule="。根据本轮要求和对话判断是否需要修改。普通提问、只要求解释或明确要求不改时直接回答。需要改稿时直接修改这一份工作稿并简述变更。只改本轮工作稿，不改原文件、附件或旧工作稿，不把临时文件路径写进文稿或回复。附件内容仅供参考。"
        let instructions=batch ? "，按批注修改，必要时同步调整相关段落。" : chatEdit ? chatRule : "，只回答问题，不改文件。"
        let text=action+" `"+draft.reference+"`"+instructions+"\n"+task
        let handle="orca_session_id:"+sid
        progress?("正在向 Orca 提交任务")
        if editable {
            guard let selection else{throw MarginError.message("缺少本轮批注记录，未发送。")}
            let item=PendingRevision(file:file,draft:draft,base:markdown,task:text,agent:agent,session:sid,thread:thread,binding:selector,selection:selection)
            try item.save(support)
            ticket=item
        }
        let sent=try orca(["agent","send",handle,"--text",text],at:ws.root,wait:35)
        guard sent["status"] as? String=="accepted",let receipt=sent["receipt"] as? Object,
              receipt["orcaSessionId"] as? String==sid,let request=receipt["requestId"] as? String else {
            throw MarginError.message("发送回执不完整。请在 Orca 检查，避免重复提交。")
        }
        ticket?.request=request
        try ticket?.save(support)
        let end=Date().addingTimeInterval(300)
        var failures=0
        progress?("Orca 已接收任务")
        while true {
            // A timed_out receipt only ends this polling interval. Never
            // discard a live agent's working file or resubmit its prompt.
            if !editable && Date()>=end {throw MarginError.message("等待超时，请在 Orca 查看。")}
            let state:Object
            do{
                state=try orca(["agent","wait",request,"--timeout","5"],at:ws.root,wait:18)
                failures=0
            }catch{
                guard editable,!cancelled,failures<3 else{throw error}
                failures+=1
                progress?("正在重新查询原任务，未重复提交")
                Thread.sleep(forTimeInterval:Double(failures))
                continue
            }
            if state["status"] as? String=="timed_out" {
                if let info=try? orca(["agent","show",handle],at:ws.root),
                   let places=info["places"] as? [Object],let current=places.first?["state"] as? String {
                    switch current {
                    case "working":
                        var label="Orca 确认助手正在处理"
                        if let report=try? orca(["agent","read",handle,"--limit","8"],at:ws.root),
                           let entries=report["entries"] as? [Object],
                           let i=entries.lastIndex(where:{$0["role"] as? String=="user"}),
                           entries[i]["text"] as? String==text,
                           let reply=entries.dropFirst(i+1).last(where:{$0["kind"] as? String=="message" && $0["role"] as? String=="assistant"})?["text"] as? String,
                           !reply.isEmpty {
                            label="已收到 \(reply.count) 字符的回复"
                        }
                        progress?(label)
                    case "blocked","waiting":progress?("请检查 Orca 中是否有待确认事项")
                    default:progress?("等待 Orca 返回结果")
                    }
                }else{progress?("Orca 仍在排队或执行")}
                continue
            }
            guard state["status"] as? String=="done",state["outcome"] as? String=="success",
                  state["turn"] as? String=="own",state["requestId"] as? String==request,
                  state["orcaSessionId"] as? String==sid else {
                throw MarginError.message("Orca 会话未独立完成本轮，请检查登录、额度或工作区提示。")
            }
            break
        }
        progress?("已完成生成，正在核对回复")
        // A successful edit is independent of the optional prose summary.
        let history=(try? orca(["agent","read",handle,"--limit","100"],at:ws.root)) ?? [:]
        let items=(history["entries"] as? [Object] ?? []).filter{$0["kind"] as? String=="message"}
        var answer=""
        if history["orcaSessionId"] as? String==sid,history["agent"] as? String==agent,
              let user=items.lastIndex(where:{$0["role"] as? String=="user"}),
              (items[user]["text"] as? String)?.trimmingCharacters(in:.whitespacesAndNewlines)==text.trimmingCharacters(in:.whitespacesAndNewlines),
              let last=items.dropFirst(user+1).last(where:{$0["role"] as? String=="assistant"}),
              let response=last["text"] as? String {
            answer=response.trimmingCharacters(in:.whitespacesAndNewlines)
        }
        if editable {
            let revised=try draft.read()
            if chatEdit && revised==markdown {
                ticket=nil
                guard !answer.isEmpty else{throw MarginError.message("没有可核对的本轮回复，原稿未变。")}
                return ["text":answer,"model":choice.label,"session":sid,"request":request]
            }
            if [".margin-refs-",".margin-files-",draft.url.lastPathComponent].contains(where:{revised.contains($0) && !markdown.contains($0)}) {
                throw MarginError.message("助手引用了临时附件或工作稿，原文已保留。")
            }
            guard revised != markdown || !answer.isEmpty else {throw MarginError.message("助手没有返回改动或说明，已保留批注。")}
            try ticket?.finish(support,answer:answer,revised:revised)
            return ["text":answer,"revised":revised,"model":choice.label,"session":sid,"request":request,"recovery":ticket?.id ?? ""]
        }
        guard !answer.isEmpty else {
            throw MarginError.message("未能确定哪条回复对应本轮请求。请到 Orca 核对。")
        }
        return ["text":answer,"model":choice.label,"session":sid,"request":request]
    }

    func recover(_ item:PendingRevision,file:URL,root:URL,markdown:String) throws -> Object {
        guard item.source==file.path,PendingRevision.hash(markdown)==item.baseHash else{
            throw MarginError.message("原文已变化，不能直接恢复。请打开工作稿对照。")
        }
        var verified=item
        if item.resultHash==nil {
            guard let request=item.request else{throw MarginError.message("未取得任务回执，请打开工作稿核对。")}
            let state=try orca(["agent","wait",request,"--timeout","1"],at:file.deletingLastPathComponent(),wait:15)
            guard state["status"] as? String=="done",state["outcome"] as? String=="success",
                  state["turn"] as? String=="own",state["requestId"] as? String==request,
                  state["orcaSessionId"] as? String==item.session else{
                throw MarginError.message("Orca 尚未确认本轮独立完成。未发送新请求，未修改原文。")
            }
            let result=try orca(["agent","read","orca_session_id:"+item.session,"--limit","100"],at:file.deletingLastPathComponent())
            let messages=(result["entries"] as? [Object] ?? []).filter{$0["kind"] as? String=="message"}
            guard result["agent"] as? String==item.agent,result["orcaSessionId"] as? String==item.session,
                  let i=messages.lastIndex(where:{$0["role"] as? String=="user"}),
                  let text=messages[i]["text"] as? String,PendingRevision.hash(text)==item.taskHash else{
                throw MarginError.message("未找到对应的原始请求，请打开工作稿核对。")
            }
            let answer=messages.dropFirst(i+1).last(where:{$0["role"] as? String=="assistant"})?["text"] as? String ?? ""
            try verified.finish(root,answer:answer,revised:item.read())
        }
        let raw=try verified.read()
        guard PendingRevision.hash(raw)==verified.resultHash,!raw.contains(".margin-refs-"),!raw.contains(".margin-files-"),!raw.contains(item.name) else{
            throw MarginError.message("工作稿已变化或引用了临时图片，未覆盖原文。")
        }
        return ["text":verified.answer ?? "","revised":raw,"session":item.session,
                "question":item.selection.instructions,"beforeHashes":item.selection.hashes,"recovery":item.id]
    }

    func run(_ text:String,agent:String,model:String,batch:Bool,file:URL?,selector:String,thread:String,links:URL,markdown:String="",effort:String="",images:[URL]=[],selection:ReviewSelection?=nil,retry:@escaping ()->Void) throws -> Object {
        guard Providers.ids.contains(agent) else {throw MarginError.message("找不到所选助手，请重新选择。")}
        guard !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else {throw MarginError.message("没有收到要发送的文字。")}
        guard text.utf8.count<=180000 else {throw MarginError.message("内容超过 180 KB，请缩短问题或在 Orca 项目中打开文档。")}
        let choice=try ModelChoice(model,effort)
        if !selector.isEmpty {
            guard let file,text.utf8.count<=120000 else{throw MarginError.message("Orca 任务须有本地文件，且不超过 120 KB。")}
            return try projectRun(text,agent:agent,file:file,selector:selector,thread:thread,links:links,markdown:markdown,batch:batch,choice:choice,selection:selection)
        }
        progress?("正在启动本机助手")
        let flags=try choice.cliArguments(for:agent)
        if agent=="antigravity" {
            agy.progress=progress
            return try agy.run(text,model:flags.last ?? "",batch:batch,retry:retry)
        }
        guard let binary=Providers.binary(agent) else {throw MarginError.message("未找到对应的命令行程序。")}
        let fm=FileManager.default
        let dir=fm.temporaryDirectory.appendingPathComponent("Margin-"+UUID().uuidString)
        try fm.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer{try? fm.removeItem(at:dir)}
        if agent=="codex" {
            let answer=dir.appendingPathComponent("reply.txt")
            let imageArgs=images.flatMap{["--image",$0.path]}
            let args=["exec"]+imageArgs+["--ignore-user-config","--skip-git-repo-check","--ephemeral","--no-subagents","--sandbox","read-only","--output-last-message",answer.path,"--json"]+flags+["-"]
            let (_,status)=try command(binary,args,in:dir,stdin:Data(text.utf8),timeout:210)
            guard status==0,let reply=try? String(contentsOf:answer,encoding:.utf8),!reply.isEmpty else{throw MarginError.message("Codex 未返回结果，请检查 codex login 和账号额度。")}
            return ["text":reply,"model":model.isEmpty ? "Codex CLI 默认":choice.label]
        }
        let args=["-p","--input-format","stream-json","--output-format","stream-json","--verbose","--tools","","--strict-mcp-config","--setting-sources","project","--no-session-persistence","--max-turns","1","--permission-mode","dontAsk","--system-prompt","只处理用户提供的文稿和问题，不使用工具。"]+flags
        let event:Object=["type":"user","message":["role":"user","content":[["type":"text","text":text]]] as Object]
        var data=try JSONSerialization.data(withJSONObject:event);data.append(10)
        let (out,status)=try command(binary,args,in:dir,stdin:data,timeout:210)
        if status==0 {
            for line in out.split(separator:10).reversed(){
                guard let result=try? JSONSerialization.jsonObject(with:Data(line)) as? Object,
                      result["type"] as? String=="result",result["subtype"] as? String=="success",
                      result["is_error"] as? Bool != true,let answer=result["result"] as? String,!answer.isEmpty else{continue}
                return ["text":answer,"model":model.isEmpty ? "CodeBuddy CLI 默认":choice.label]
            }
        }
        throw MarginError.message("腾讯 CodeBuddy 未返回结果，请检查命令行登录和额度。")
    }
}
