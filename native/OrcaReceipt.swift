import Foundation

// "shared" describes delivery, not failure. Never accept success for a
// different receipt, or use a completed session as proof of a completed turn.
enum OrcaTurn:String {
    case own, shared
    static func check(_ state:Object,request:String,session:String)throws->Self? {
        switch state["status"] as? String {
        case "timed_out": return nil
        case "unproven": throw MarginError.message("Orca 无法确认原请求由哪一轮处理。请核对工作稿，未自动写回。")
        case "refused": throw MarginError.message("Orca 拒绝了本轮请求，未修改原文。请查看原会话的提示。")
        case "fenced": throw MarginError.message("Orca 会话内容已被替换，无法归属原回复。请核对工作稿。")
        case "done": break
        default: throw MarginError.message("Orca 返回了无法识别的任务状态，未自动写回。")
        }
        guard state["requestId"] as? String==request,state["orcaSessionId"] as? String==session else{
            throw MarginError.message("Orca 回执与原请求或会话不匹配，未自动写回。")
        }
        guard state["outcome"] as? String=="success" else{
            let outcome=String((state["outcome"] as? String ?? "未知").prefix(60))
            throw MarginError.message("Orca 本轮未成功完成（\(outcome)），原文未改动。")
        }
        guard let turn=Self(rawValue:state["turn"] as? String ?? "") else{
            throw MarginError.message("Orca 没有说明本轮请求的归属，未自动写回。")
        }
        return turn
    }
}

// The 100-entry read window can include a user's confirmation after the
// original task, or no longer include the task at all. Match the prompt by
// exact digest, independently from choosing an optional assistant summary.
struct OrcaHistory {
    let messages:[Object]
    let limited:Bool
    let working:Bool
    init?(_ result:Object,session:String,agent:String) {
        guard result["orcaSessionId"] as? String==session,result["agent"] as? String==agent,
              result["kind"] as? String=="chat",let entries=result["entries"] as? [Object] else{return nil}
        messages=entries.filter{$0["kind"] as? String=="message"}
        limited=result["limited"] as? Bool==true
        working=result["state"] as? String=="working"
    }
    func promptIndex(_ hash:String)->Int? {
        messages.lastIndex{ message in
            guard message["role"] as? String=="user",let text=message["text"] as? String else{return false}
            return PendingRevision.hash(text)==hash
        }
    }
    func confirms(_ item:PendingRevision)->Bool {
        if promptIndex(item.taskHash) != nil{return true}
        // A previous positive observation belongs to this persisted request.
        // A shorter, different conversation cannot substitute for it.
        return limited && item.promptSeen==true
    }
    func answer(hash:String,belongs:((String)->Bool)?=nil)->String {
        let index=promptIndex(hash)
        let tail=messages.dropFirst(index.map{$0+1} ?? 0)
        let direct=index != nil && !tail.contains{$0["role"] as? String=="user"}
        for row in tail.reversed() where row["role"] as? String=="assistant" {
            guard let text=row["text"] as? String else{continue}
            // A later question in the same chat must not become this edit's report.
            if direct || belongs?(text)==true {
                return text.trimmingCharacters(in:.whitespacesAndNewlines)
            }
        }
        return ""
    }
}


// A confirmation can become the newest user message. Attribute a later
// report only via this unique sibling or a numbered, newly written excerpt.
extension PendingRevision {
    func identifiesReport(_ text:String,before:String,after:String)->Bool {
        if text.contains(name){return true}
        guard text.contains("改文"),!selection.targets.isEmpty else{return false}
        let ids=Set(selection.targets)
        for line in text.components(separatedBy:.newlines) {
            let parts=line.components(separatedBy:"改文「")
            guard parts.count==2,let prefix=parts.first?.trimmingCharacters(in:.whitespaces),
                  prefix.hasPrefix("批注 #"),let id=Int(prefix.dropFirst(4).trimmingCharacters(in:.whitespaces)),ids.contains(id),
                  let end=parts[1].firstIndex(of:"」") else{continue}
            let quote=String(parts[1][..<end])
            if (4...160).contains(quote.count),after.contains(quote),!before.contains(quote){return true}
        }
        return false
    }
}
