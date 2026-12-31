import Foundation

// Only the current turn's validated PNG snapshots enter the request. Keep
// ordinary screenshots byte-for-byte and resize only oversized send copies.
enum InlinePictures {
    case antigravity, codeBuddy

    func blocks(_ files:[URL])throws->[Object] {
        let mib=1024*1024
        let single=(self == .antigravity ? 20:4)*mib
        let total=(self == .antigravity ? 30:16)*mib
        let sizes=try files.map{try $0.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0}
        guard sizes.allSatisfy({$0>0 && $0<=32*mib}),sizes.reduce(0,+)<=48*mib else {
            throw MarginError.message("图片不可用或超过大小限制，请重新添加或分批发送。")
        }
        // Share the budget among large images without shrinking small ones.
        var remaining=total,cap=single
        for (i,size) in sizes.sorted().enumerated() {
            cap=min(single,remaining/(sizes.count-i))
            if size>=cap {break}
            remaining-=size
        }
        return try files.map { url in
            let data=try Data(contentsOf:url)
            var picture=data,edge=3584
            while picture.count>cap && edge>=128 {
                picture=try CommentImages.png(data,edge:edge)
                edge=edge*3/4
            }
            guard picture.count<=cap else{throw MarginError.message("图片过大，请分批发送。")}
            let base64=picture.base64EncodedString()
            switch self {
            case .antigravity:return ["type":"image","mimeType":"image/png","data":base64]
            case .codeBuddy:return ["type":"image","source":["type":"base64","media_type":"image/png","data":base64]]
            }
        }
    }
}

// agy print accepts only text. For pictures, use a fresh ACP conversation
// and verify image support before submitting anything from the document.
final class PicturePrompt {
    private let input:FileHandle
    private let output:FileHandle
    private let progress:((String)->Void)?
    private var pending=Data(),sequence=0,received=0
    private var session="",answer="",answerBytes=0
    private let diagnostic:(String)->String
    init(input:FileHandle,output:FileHandle,progress:((String)->Void)?,diagnostic:@escaping (String)->String) {
        self.input=input;self.output=output;self.progress=progress;self.diagnostic=diagnostic
    }

    private func write(_ packet:Object)throws {
        var data=try JSONSerialization.data(withJSONObject:packet,options:.withoutEscapingSlashes)
        data.append(10)
        try input.write(contentsOf:data)
    }
    private func read()throws->Object {
        while true {
            if let end=pending.firstIndex(of:10) {
                let line=Data(pending[..<end]);pending.removeSubrange(...end)
                if line.isEmpty {continue}
                guard let packet=try JSONSerialization.jsonObject(with:line) as? Object else{
                    throw MarginError.message("Antigravity 返回了无效的图片请求响应。")
                }
                return packet
            }
            let chunk=output.availableData
            if chunk.isEmpty {throw MarginError.message("Antigravity 图片连接已中断，请检查 agy 版本与登录状态。")}
            received+=chunk.count
            guard received<=12*1024*1024 else {throw MarginError.message("助手返回的数据过大，请缩小本轮范围。")}
            pending.append(chunk)
        }
    }
    private func call(_ method:String,_ params:Object)throws->Object {
        sequence+=1
        try write(["jsonrpc":"2.0","id":sequence,"method":method,"params":params])
        while true {
            let reply=try read()
            if let action=reply["method"] as? String {
                // Never approve tools or expose a filesystem or terminal to ACP.
                if let id=reply["id"] {
                    if action=="session/request_permission" {
                        try write(["jsonrpc":"2.0","id":id,"result":["outcome":["outcome":"cancelled"]]])
                    } else {
                        try write(["jsonrpc":"2.0","id":id,"error":["code":-32601,"message":"Method not supported"] as Object])
                    }
                } else if action=="session/update",method=="session/prompt",
                          let body=reply["params"] as? Object,body["sessionId"] as? String==session,
                          let update=body["update"] as? Object,update["sessionUpdate"] as? String=="agent_message_chunk",
                          let part=update["content"] as? Object,part["type"] as? String=="text",let chunk=part["text"] as? String {
                    if answer.isEmpty {progress?("正在生成回复")}
                    answerBytes+=chunk.utf8.count
                    guard answerBytes<1_000_000 else {throw MarginError.message("回复过长，请缩小本轮范围。")}
                    answer+=chunk
                }
                continue
            }
            guard reply["id"] as? Int==sequence else{continue}
            if let error=reply["error"] as? Object {
                let detail=error["message"] as? String ?? ""
                if error["code"] as? Int == -32000 {throw MarginError.message(diagnostic("login"))}
                if method=="session/set_model" {throw MarginError.message(diagnostic("invalid model"))}
                if detail.lowercased().contains("image") || detail.lowercased().contains("media") {
                    throw MarginError.message("Antigravity 未接受图片，请检查模型是否支持看图，或分批发送。")
                }
                throw MarginError.message(diagnostic(detail))
            }
            guard let result=reply["result"] as? Object else{throw MarginError.message("Antigravity 未确认图片请求。")}
            return result
        }
    }
    func run(_ text:String,model:String,batch:Bool,images:[URL],cwd:URL)throws->Object {
        let hello=try call("initialize",["protocolVersion":1,"clientCapabilities":Object(),"clientInfo":["name":"Margin"]])
        guard hello["protocolVersion"] as? Int==1,let caps=hello["agentCapabilities"] as? Object,
              let prompt=caps["promptCapabilities"] as? Object,prompt["image"] as? Bool==true else{
            throw MarginError.message("当前 agy 未提供图片接口，请更新 Antigravity CLI 后重试。")
        }
        let start=try call("session/new",["cwd":cwd.path,"mcpServers":[]])
        guard let sid=start["sessionId"] as? String,!sid.isEmpty else{throw MarginError.message("未能建立 Antigravity 图片会话。")}
        session=sid
        let current=(start["models"] as? Object)?["currentModelId"] as? String
        if !model.isEmpty && model != current {
            _=try call("session/set_model",["sessionId":sid,"modelId":model])
        }
        _=try call("session/set_mode",["sessionId":sid,"modeId":"plan"])
        let guidance="仅根据以下内容和随附图片回答，不调用工具。"+(batch ? "只输出指定格式的 JSON 对象，不加说明或代码围栏。":"")
        let content:[Object]=[["type":"text","text":guidance+"\n"+text]] + (try InlinePictures.antigravity.blocks(images))
        progress?("正在发送 \(images.count) 张图片")
        let result=try call("session/prompt",["sessionId":sid,"prompt":content])
        guard result["stopReason"] as? String=="end_turn",!answer.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{
            throw MarginError.message("Antigravity 没有完整返回图片处理结果，请重试。")
        }
        let usage=result["usage"] as? Object
        return ["text":answer,"model":model.isEmpty ? (current ?? "Antigravity CLI 默认"):model,
                "tokens":usage?["totalTokens"] as? Int ?? 0,"streamBytes":received]
    }
}
