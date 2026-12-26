import Foundation

struct ModelChoice: Sendable, Equatable {
    let model:String
    let effort:String
    static let levels:Set<String>=["","none","minimal","low","medium","high","xhigh","max","ultra","persistent","enabled","disabled"]
    static func valid(_ id:String)->Bool {
        id.range(of:"^[A-Za-z0-9][A-Za-z0-9_./:+-]{0,159}$",options:.regularExpression) != nil
    }
    init(_ model:String, _ effort:String) throws {
        guard (model.isEmpty ? effort.isEmpty : Self.valid(model)), Self.levels.contains(effort)
        else {throw MarginError.message("该模型或推理强度不可用，请重新选择。")}
        self.model=model;self.effort=effort
    }
    var keyParts:[String] {model.isEmpty ? []:[model,effort]}
    var label:String {model.isEmpty ? "Orca 默认":model+(effort.isEmpty ? "":" · "+effort)}
    var orcaArguments:[String] {
        model.isEmpty ? []:["--model",model]+(effort.isEmpty ? []:["--effort",effort])
    }
    func cliArguments(for agent:String) throws -> [String] {
        if model.isEmpty{return []}
        if agent=="antigravity" {
            return ["--model",effort.isEmpty ? model:model+"-"+effort]
        }
        if agent=="codex" {
            return ["--model",model]+(effort.isEmpty ? []:["-c","model_reasoning_effort=\""+effort+"\""])
        }
        if agent=="codebuddy" && ["","enabled","minimal","low","medium","high","xhigh","max"].contains(effort){
            return ["--model",model]+(["","enabled"].contains(effort) ? []:["--effort",effort])
        }
        throw MarginError.message("本机命令行不支持这个推理档位。")
    }
}
