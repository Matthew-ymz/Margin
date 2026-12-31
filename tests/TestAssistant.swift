// Build the WebKit integration test with this file in place of Providers.swift.
// It has no transport, only delayed replies to synthetic requests.
#if MARGIN_TEST
import Foundation
enum Providers { static let installed=[true,true,true] }
final class AssistantJob: @unchecked Sendable {
    init(sessionIdentity:String?=nil,termQuery:Bool=false,inlineTerm:Bool=false){}
    var progress:(@Sendable (String)->Void)?
    private let signal=DispatchSemaphore(value:0)
    var isRunning:Bool {true}
    func stop(){signal.signal()}
    func resolve(_ file:URL)throws->AssistantJob {self}
    var info:Object {["name":"离线测试","selector":"fixture","agents":["codex","antigravity","codebuddy"]]}
    func models(agent:String,file:URL?,selector:String)throws->[Object] {[]}
    func recover(_ item:PendingRevision,file:URL,root:URL,markdown:String)throws->Object{
        guard PendingRevision.hash(markdown)==item.baseHash,let hash=item.resultHash,
              PendingRevision.hash(try item.read())==hash else{throw MarginError.message("无效测试工作稿")}
        return ["text":item.answer ?? "","revised":try item.read(),"session":item.session,
                "question":item.selection.instructions,"beforeHashes":item.selection.hashes,"recovery":item.id]
    }
    func run(_ text:String,agent:String,model:String,batch:Bool,file:URL?,selector:String,thread:String,links:URL,markdown:String="",effort:String="",images:[URL]=[],selection:ReviewSelection?=nil,retry:@escaping ()->Void)throws->Object {
        if !batch && !images.isEmpty {
            guard text.contains("本轮聊天附有"),text.contains("本轮聊天图片 1"),
                  images.enumerated().allSatisfy({i,url in
                    url.lastPathComponent=="chat-\(i+1).png" &&
                    (try? Data(contentsOf:url).starts(with:[137,80,78,71]))==true &&
                    (selector.isEmpty ? !text.contains(url.path):text.contains(url.path))
                  }),!text.contains("data:image") else {throw MarginError.message("聊天图片与消息不一致")}
        }
        if batch && text.contains("仅批注测试") && (!images.isEmpty || text.contains("只在聊天里")){
            throw MarginError.message("聊天图片或说明混入批注")
        }
        if text.contains("附图回归测试") {
            guard batch,images.count==2,images.allSatisfy({ (try? Data(contentsOf:$0).starts(with:[137,80,78,71]))==true }),
                  images.allSatisfy({text.contains($0.path) != selector.isEmpty}),text.contains("批注 #1 的参考图 2"),
                  !text.contains("批注 #2"),!text.contains("不提交的图片"),!text.contains("data:image") else{
                throw MarginError.message("图片编号、读写或选择范围不符")
            }
        }
        progress?("测试开始 · "+agent)
        let ms=text.contains("慢") ? 1600 : text.contains("快") ? 90 : 650
        if signal.wait(timeout:.now() + .milliseconds(ms)) == .success {throw MarginError.message("已停止")}
        if text.contains("模拟失败"){throw MarginError.message("测试失败")}
        // A simulated answer must not echo the isolated edit instructions.
        let visible=text.replacingOccurrences(of:"(?s)<margin-edits-[^>]+>.*?</margin-edits-[^>]+>",with:"",options:[.regularExpression])
        let reply=["回复",thread,agent,model,effort,visible].joined(separator:"/")
        var packet:Object=["text":reply,"session":thread,"model":model]
        if selection?.chat==true && text.contains("改写测试") {
            if !selector.isEmpty {
                guard let fileURL=text.split(separator:"`").first(where:{$0.hasSuffix(".md") && $0.contains(".margin-files-")}),
                      let bytes=try? String(contentsOfFile:String(fileURL),encoding:.utf8),bytes.contains("参考内容 298") else{throw MarginError.message("未收到附件副本")}
                packet["text"]="读到了参考内容，已修改对应段落。"
                packet["revised"]=markdown.replacingOccurrences(of:"初稿内容",with:"参考内容 298")
            }else{
                guard text.contains("参考内容 298"),let begin=text.range(of:"<margin-edits-"),let end=text[begin.upperBound...].firstIndex(of:">") else{throw MarginError.message("缺少本地输入")}
                let token=text[begin.upperBound..<end]
                packet["text"]="已按附件更新。\n<margin-edits-\(token)>\n[{\"before\":\"初稿内容\",\"after\":\"参考内容 298\"}]\n</margin-edits-\(token)>"
            }
        }
        if text.hasPrefix("提取本文中值得注解的") {
            packet["text"]="信号窗｜\\gamma｜只在指定的观测区间内计算读数。｜信号窗\n虚构词｜—｜未在正文出现的词。｜虚构词"
        }
        if text.hasPrefix("用简洁直白的话解释") {
            guard markdown.isEmpty,text.utf8.count<=4096,!text.contains("不要传输的其它文字"),!text.contains("不应发送文件名") else{throw MarginError.message("单词查询包含多余内容")}
            packet["text"]="### 观测时间\n- 用于观察信号的时间区间。"
        }
        if batch {
            if selector.isEmpty {
                let version=text.components(separatedBy:"\"version\":\"")[1].components(separatedBy:"\"")[0]
                packet["text"]="{\"version\":\""+version+"\",\"changes\":[{\"id\":1,\"after\":\"测试改文\"}]}"
            } else {
                packet["revised"]=markdown.replacingOccurrences(of:"待改原文",with:"助手改文")
                if let selection,let batchID=selection.batchID{
                    let rows:[Object]=selection.targets.map{["id":$0,"status":"done","evidence":"助手改文"]}
                    let sheet:Object=["schema":1,"batch":batchID,"version":selection.version,"items":rows]
                    packet["resultSheet"]=String(decoding:try JSONSerialization.data(withJSONObject:sheet),as:UTF8.self)
                }
            }
        }
        return packet
    }
}
#endif
