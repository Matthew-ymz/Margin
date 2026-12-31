import Cocoa

@main struct PictureProviderChecks {
    static func main()throws {
        signal(SIGPIPE,SIG_IGN)
        let root=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        precondition(root.lastPathComponent.hasPrefix("picture-fixture-"))
        for name in Providers.ids {
            precondition(Providers.binary(name)?.deletingLastPathComponent().path==root.path)
        }
        let images=try (1...5).map { n -> URL in
            let file=root.appendingPathComponent("\(n).png")
            let b=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:200+n,pixelsHigh:100,bitsPerSample:8,samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
            b.bitmapData![n]=255
            try b.representation(using:.png,properties:[:])!.write(to:file)
            return file
        }
        func run(_ agent:String,_ mode:String)throws->String{
            try mode.write(to:root.appendingPathComponent("mode"),atomically:true,encoding:.utf8)
            let res=try AssistantJob().run(mode=="text" ? "仅文字":"采纳这些建议",agent:agent,
                model:mode=="selected" ? "gemini-4-neon":"",batch:false,file:nil,selector:"",thread:"",links:root,
                effort:mode=="selected" ? "high":"",images:mode=="text" ? []:images){fatalError("unexpected retry")}
            return res["text"] as! String
        }
        for agent in Providers.ids {
            let answer=try run(agent,"default")
            precondition(answer=="收到五张")
            print("Passed five ordered pictures:",agent)
        }
        let selected=try run("antigravity","selected"),plain=try run("antigravity","text")
        precondition(selected=="收到五张" && plain=="收到文字")
        for mode in ["unsupported","partial"] {
            do{_=try run("antigravity",mode);fatalError("accepted \(mode)")}
            catch MarginError.message(let msg){precondition(msg.contains(mode=="unsupported" ? "图片接口":"完整返回"))}
        }
        precondition(!FileManager.default.fileExists(atPath:root.appendingPathComponent("unexpected").path))
        // Large input copies should only be reduced for transport.
        let big=root.appendingPathComponent("large.png")
        var bytes=try Data(contentsOf:images[0]);bytes.append(Data(count:7*1024*1024))
        try bytes.write(to:big)
        for provider in [InlinePictures.antigravity,.codeBuddy] {
            let blocks=try provider.blocks(Array(repeating:big,count:5))
            precondition(blocks.count==5)
            for block in blocks {
                let part=block["source"] as? Object ?? block
                let photo=Data(base64Encoded:part["data"] as! String)!
                precondition(photo.count<4*1024*1024 && NSImage(data:photo) != nil)
            }
        }
        let source=try Data(contentsOf:big)
        precondition(source==bytes)
        print("Passed model, text, capability, permission, partial response and size checks")
    }
}
