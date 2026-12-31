import Foundation
import Darwin
import SystemConfiguration

enum MarginError: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let text) = self { return text }; return nil }
}

typealias Object = [String:Any]
final class Antigravity: @unchecked Sendable {
    var progress: ((String)->Void)?
    static let models = ["gemini-4-hydrogen-low", "gemini-helium-medium", "gemini-4-neon-high"]
    static let settings = #"{"useG1Credits":false,"disableSlashCommands":true,"permissions":{"deny":["read_file(*)","write_file(*)","command(*)","read_url(*)","execute_url(*)","mcp(*)"]}}"#
    static let schema = #"{"type":"object","properties":{"version":{"type":"string"},"changes":{"type":"array","items":{"type":"object","properties":{"id":{"type":"integer"},"after":{"type":"string"}},"required":["id","after"]}}},"required":["version","changes"]}"#
    static var binary: URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        for path in ["\(home)/.local/bin/agy", "/opt/homebrew/bin/agy","/usr/local/bin/agy", "\(home)/.antigravity/antigravity/bin/agy"] {
            if FileManager.default.isExecutableFile(atPath: path) { return URL(fileURLWithPath:path) }
        }
        return nil
    }
    private let lock=NSLock()
    private var running:Process?
    private var reason:String?
    private func stopped() -> String? { lock.lock();defer{lock.unlock()};return reason }
    var isRunning:Bool {lock.lock();defer{lock.unlock()};return running?.isRunning==true}
    func stop(_ msg:String="已停止，保留本轮批注。") {
        lock.lock();defer{ lock.unlock() }
        if reason == nil {reason=msg}
        if let process=running,process.isRunning {
            process.terminate()
            DispatchQueue.global().asyncAfter(deadline:.now()+2){
                if process.isRunning { kill(process.processIdentifier,SIGKILL) }
            }
        }
    }
    private func diagnostic(_ s:String) -> String {
        let d=s.lowercased()
        if d.contains("location is not supported") {return "Antigravity 未向当前地区提供服务。本轮没有改动。"}
        if d.contains("unauthenticated") || d.contains("not logged") || d.contains("login") || d.contains("sign in") || d.contains("authentication required") {
            return "需要登录 Antigravity。请在终端运行 agy login 完成授权，再重试。"
        }
        if d.contains("quota") || d.contains("resource_exhausted") || d.contains("429") {return "Antigravity 的额度或速率受限。请稍后再试。"}
        if d.contains("timeout") || d.contains("timed out") || d.contains("deadline") {return "等待 Antigravity 超时，请重试或缩小上下文。"}
        if d.contains("invalid model") || d.contains("unknown model") {return "此模型不可用，请选择其他 Antigravity 模型。"}
        if d.contains("eligibility check failed") && d.contains("eof") {return "Antigravity 连接检查中断，请稍后重试。内容已保留。"}
        if d.contains("eof") || d.contains("network") || d.contains("connection") || d.contains("dial tcp") {return "无法连接 Antigravity，请检查网络后重试。"}
        if d.contains("schema") {return "返回的修订格式有误，请缩小改动范围后重试。"}
        return "Antigravity 未返回可用结果。请检查 agy 登录状态、模型和网络。"
    }
    static func canRepeat(_ result:Object?) -> Bool {
        guard let r=result,let error=r["error"] as? String,
              r["status"] as? String=="ERROR",error.hasPrefix("Eligibility check failed: Get "),
              error.hasSuffix(": EOF"),r["num_turns"] as? Int==0,
              let usage=r["usage"] as? Object,usage["total_tokens"] as? Int==0,
              (r["response"] as? String ?? "").isEmpty else{return false}
        return true
    }
    func run(_ text:String, model:String, batch:Bool, images:[URL]=[], retry:@escaping ()->Void = {}) throws -> Object {
        try call(text,model:model,batch:batch,images:images,retry:retry)
    }
    private func call(_ text:String, model:String, batch:Bool, images:[URL], retry:(()->Void)?) throws -> Object {
        let process=Process()
        lock.lock();running=process;lock.unlock()
        guard (model.isEmpty || ModelChoice.valid(model)), !text.isEmpty, text.utf8.count <= 180_000 else {throw MarginError.message("输入过长或模型无效。请减少上下文，单次上限为 180 KB。")}
        guard let executable=Self.binary else {throw MarginError.message("未找到 agy，请安装 Antigravity CLI 并登录。")}
        let fm=FileManager.default
        let temp=fm.temporaryDirectory.appendingPathComponent("Margin-"+UUID().uuidString,isDirectory:true)
        try fm.createDirectory(at:temp,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer {try? fm.removeItem(at:temp)}
        let args:[String]
        var profile:URL?
        defer {if let profile {try? fm.removeItem(at:profile)}}
        if images.isEmpty {
            var flags=["--sandbox","--mode","plan","--disable-slash-commands","--settings",Self.settings,
                       "--input-format","stream-json","--output-format","stream-json","--print-timeout","150s"]
            if !model.isEmpty {flags += ["--model",model]}
            if batch {flags += ["--json-schema",Self.schema]}
            args=flags
        }else{
            // Keep the ACP settings, conversation and media out of the user's
            // regular CLI history. The CLI resolves app-data-dir under ~/.gemini.
            let name="margin-"+UUID().uuidString
            let folder=fm.homeDirectoryForCurrentUser.appendingPathComponent(".gemini/"+name,isDirectory:true)
            try fm.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            profile=folder
            try Data(Self.settings.utf8).write(to:folder.appendingPathComponent("settings.json"),options:.withoutOverwriting)
            args=["--settings",Self.settings,"acp","--app-data-dir",name,"--sandbox","--disable-telemetry","--include-default-customizations=false"]
        }
        let input = Pipe(), output = Pipe(), errorPipe = Pipe()
        process.executableURL=executable
        process.currentDirectoryURL=temp
        process.arguments=args
        let keep = ["HOME","USER","LOGNAME","SHELL","TMPDIR","LANG","LC_ALL","HTTP_PROXY","HTTPS_PROXY","ALL_PROXY","NO_PROXY","http_proxy","https_proxy","all_proxy","no_proxy","SSL_CERT_FILE"]
        var env = ProcessInfo.processInfo.environment.filter{keep.contains($0.key)}
        env["PATH"]=executable.deletingLastPathComponent().path+":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        // Finder does not inherit the proxy variables of an interactive shell.
        // Respect the Mac's existing local system proxy if no shell proxy is set.
        if let proxy = SCDynamicStoreCopyProxies(nil) as? Object {
            for scheme in ["HTTP","HTTPS"] {
                let k=scheme+"_PROXY"
                if env[k]==nil,env[k.lowercased()]==nil,
                   (proxy[scheme+"Enable"] as? Int)==1,
                   let host=proxy[scheme+"Proxy"] as? String,["127.0.0.1","localhost"].contains(host),
                   let port=proxy[scheme+"Port"] as? Int,(1...65535).contains(port) {
                    env[k]="http://\(host):\(port)"
                    env[k.lowercased()]=env[k]
                }
            }
        }
        if env["NO_PROXY"]==nil && env["no_proxy"]==nil {env["NO_PROXY"]="localhost,127.0.0.1,::1"}
        env["PWD"]=temp.path
        process.environment=env
        process.standardInput=input;process.standardOutput=output;process.standardError=errorPipe
        if let why=stopped(){throw MarginError.message(why)}
        try process.run()
        if stopped() != nil {stop()}
        let limit=DispatchWorkItem { [weak self] in self?.stop("Antigravity 请求超时，请重试。") }
        DispatchQueue.global().asyncAfter(deadline:.now()+175,execute:limit)
        defer{limit.cancel()}
        let group=DispatchGroup(), errors=LimitedBuffer()
        group.enter()
        DispatchQueue.global().async {
            defer {group.leave()}
            let handle=errorPipe.fileHandleForReading
            while true {
                let chunk=handle.availableData
                if chunk.isEmpty {break}
                errors.keep(chunk,cap:96*1024)
            }
        }
        if !images.isEmpty {
            let client=PicturePrompt(input:input.fileHandleForWriting,output:output.fileHandleForReading,
                                     progress:progress,diagnostic:diagnostic)
            let turn=Result {try client.run(text,model:model,batch:batch,images:images,cwd:temp)}
            try? input.fileHandleForWriting.close()
            // End the one-shot ACP server on EOF, even on a malformed reply.
            let shutdown=DispatchWorkItem { if process.isRunning {process.terminate()} }
            DispatchQueue.global().asyncAfter(deadline:.now()+3,execute:shutdown)
            while !output.fileHandleForReading.availableData.isEmpty {}
            process.waitUntilExit();group.wait();shutdown.cancel()
            if let why=stopped(){throw MarginError.message(why)}
            return try turn.get()
        }
        var payload=try JSONSerialization.data(withJSONObject:["event":"user","message":["content":text]] as Object)
        payload.append(10)
        let outgoing=payload
        DispatchQueue.global().async {
            let w=input.fileHandleForWriting
            defer {try? w.close()}
            try? w.write(contentsOf:outgoing)
        }
        var pending=Data(), result:Object?, count=0, modelUsed="", toolCalls=0
        func parse(_ line:Data){
            guard !line.isEmpty, let event=try? JSONSerialization.jsonObject(with:line) as? Object else{return}
            switch event["event"] as? String {
            case "init":
                modelUsed=(event["init"] as? Object)?["model"] as? String ?? ""
                progress?("Antigravity 已启动，等待模型响应")
            case "step_update":
                if let step=event["step_update"] as? Object {
                    switch step["step_type"] as? String {
                    case "tool": toolCalls += 1; progress?("收到工具状态更新")
                    case "user_input": progress?("已接收任务")
                    case "agent_response":
                        progress?(step["state"] as? String=="DONE" ? "已收到回复，等待完成":"正在生成回复")
                    case "checkpoint":progress?("已收到处理进度")
                    default:break
                    }
                }
            case "result":result=event["result"] as? Object
            default:break
            }
        }
        while true {
            let data=output.fileHandleForReading.availableData
            if data.isEmpty {break}
            count += data.count
            if count>12*1024*1024 {stop("输出过大，请减少本轮选段。");break}
            pending.append(data)
            while let i=pending.firstIndex(of:10) {
                parse(Data(pending[..<i]));pending.removeSubrange(...i)
            }
        }
        parse(pending)
        process.waitUntilExit();group.wait()
        if let why=stopped(){throw MarginError.message(why)}
        guard process.terminationStatus==0,let reply=result,reply["status"] as? String=="SUCCESS" else {
            let detail=errors.description+" "+String(describing:result?["error"] ?? "")
            if let retry, toolCalls==0, Self.canRepeat(result) {
                retry()
                Thread.sleep(forTimeInterval:1.5)
                if let why=stopped(){throw MarginError.message(why)}
                return try call(text,model:model,batch:batch,images:images,retry:nil)
            }
            #if MARGIN_TEST
            print("agy exit",process.terminationStatus,"result",result?["status"] ?? "missing","bytes",count,"turns",result?["num_turns"] ?? "?", "usage", (result?["usage"] as? Object)?["total_tokens"] ?? "?")
            #endif
            throw MarginError.message(diagnostic(detail))
        }
        let usage=reply["usage"] as? Object ?? [:]
        var answer=reply["response"] as? String ?? ""
        if batch,let obj=reply["structured_output"] as? Object {
            answer=String(decoding:try JSONSerialization.data(withJSONObject:obj),as:UTF8.self)
        }
        guard !answer.isEmpty, answer.utf8.count<1_000_000 else {throw MarginError.message("没有收到有效答复，文稿保持不变。")}
        return ["text":answer,"model":modelUsed.isEmpty ? model:modelUsed,"tokens":usage["total_tokens"] as? Int ?? 0,"tools":toolCalls,"streamBytes":count]
    }
}

private final class LimitedBuffer {
    private var data=Data()
    func keep(_ chunk:Data,cap:Int){data.append(chunk.prefix(max(0,cap-data.count)))}
    var description:String{String(decoding:data,as:UTF8.self)}
}
