// Build the WebKit integration test with this file in place of Providers.swift.
// It has no transport, only delayed replies to synthetic requests.
#if MARGIN_TEST
import Foundation
enum Providers { static let installed=[true,true,true] }
final class AssistantJob: @unchecked Sendable {
    var progress:(@Sendable (String)->Void)?
    private let signal=DispatchSemaphore(value:0)
    var isRunning:Bool {true}
    func stop(){signal.signal()}
    func resolve(_ file:URL)throws->AssistantJob {self}
    var info:Object {["name":"离线测试","selector":"fixture","agents":["codex","antigravity","codebuddy"]]}
    func models(agent:String,file:URL?,selector:String)throws->[Object] {[]}
    func run(_ text:String,agent:String,model:String,batch:Bool,file:URL?,selector:String,thread:String,links:URL,markdown:String="",effort:String="",retry:@escaping ()->Void)throws->Object {
        progress?("测试开始 · "+agent)
        let ms=text.contains("慢") ? 1600 : text.contains("快") ? 90 : 650
        if signal.wait(timeout:.now() + .milliseconds(ms)) == .success {throw MarginError.message("已停止")}
        if text.contains("模拟失败"){throw MarginError.message("测试失败")}
        let reply=["回复",thread,agent,model,effort,text].joined(separator:"/")
        var packet:Object=["text":reply,"session":thread,"model":model]
        if text.hasPrefix("提取本文中值得注解的") {
            packet["text"]="信号窗｜\\gamma｜只在指定的观测区间内计算读数。｜信号窗\n虚构词｜—｜未在正文出现的词。｜虚构词"
        }
        if text.hasPrefix("用简洁直白的话解释") {
            packet["text"]="### 观测时间\n- 用于观察信号的时间区间。"
        }
        if batch {
            if selector.isEmpty {
                let version=text.components(separatedBy:"\"version\":\"")[1].components(separatedBy:"\"")[0]
                packet["text"]="{\"version\":\""+version+"\",\"changes\":[{\"id\":1,\"after\":\"测试改文\"}]}"
            } else {
                packet["revised"]=markdown.replacingOccurrences(of:"待改原文",with:"助手改文")
            }
        }
        return packet
    }
}
#endif
