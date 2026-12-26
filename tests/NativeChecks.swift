import Cocoa
import WebKit
#if MARGIN_TEST
@MainActor func runChecks(_ host:WindowController){
    Task { @MainActor in
        do {
            let args=CommandLine.arguments
            let transient:Object=["status":"ERROR","error":"Eligibility check failed: Get URL: EOF","num_turns":0,"usage":["total_tokens":0]]
            precondition(Antigravity.canRepeat(transient))
            for update:Object in [["num_turns":1],["usage":["total_tokens":1]],["usage":[:]],["error":"permission denied"],["response":"started"]] {
                precondition(!Antigravity.canRepeat(transient.merging(update){_,new in new}))
            }
            print("Retry policy checks OK")
            let root=URL(fileURLWithPath:args[2])
            try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
            let file=root.appendingPathComponent("测试.md")
            let script=try String(contentsOfFile:args[3],encoding:.utf8)
            let src="# 自动存稿\n\n这里是待改原文。还有一段保留文字。\n\n![插图](figure.png)\n"
            try Data(src.utf8).write(to:file)
            var initial=try host.store.open(file);initial["state"]=""
            if FileManager.default.fileExists(atPath:root.appendingPathComponent("figure.png").path){
                precondition(host.store.image("figure.png")?.hasPrefix("data:image/png;")==true)
                precondition(host.store.image("../figure.png")==nil)
            }
            let original=Data([137,80,78,71,13,10,26,10])
            let vector=Data("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 20 20\"><circle cx=\"10\" cy=\"10\" r=\"8\"/></svg>".utf8)
            try vector.write(to:root.appendingPathComponent("vector.svg"))
            precondition(host.store.image("vector.svg")=="data:image/svg+xml;base64,"+vector.base64EncodedString())
            if let bytes=try? Data(contentsOf:root.appendingPathComponent("figure.png")){
                precondition(bytes.starts(with:original))
                precondition(host.store.image("figure.png")=="data:image/png;base64,"+bytes.base64EncodedString())
            }
            let runner=host.web!
            @MainActor func run(_ code:String,_ obj:Object=[:]) async throws -> Any{
                try await withCheckedThrowingContinuation { result in runner.callAsyncJavaScript(code,arguments:obj,in:nil,in:.page){ result.resume(with:$0) } }
            }
            print(try await run("""
                nativeReceive(info)
                const check=(v,s)=>{if(!v)throw Error(s)}
                const test=await bridge('info')
                check(test.models.length===3&&doc.name==='测试.md','bridge')
                doc.notes.push({id:1,start:doc.raw.indexOf('待改原文'),quote:'待改原文',body:'简写',after:'新文'})
                doc.next=2
                newReview();accept()
                check(doc.raw.includes('新文')&&doc.rev===2,'accept')
                if(!await checkpoint())throw Error('draft')
                return 'WebKit document, accept and draft OK'
            """,["info":initial]))
            let reloaded=try host.store.open(file)
            print(try await run("""
                nativeReceive(info)
                if(!doc.raw.includes("新文")||doc.rev!==2)throw Error('restore')
                await bridge('save',{text:doc.raw})
                return 'autosave restore and write OK'
            """,["info":reloaded]))
            let updated=try String(contentsOf:file,encoding:.utf8)
            guard updated==src.replacingOccurrences(of:"待改原文",with:"新文") else {throw MarginError.message("Write mismatch")}
            try Data("external".utf8).write(to:file)
            print(try await run("""
                let rejected=false
                try {await bridge('save',{text:'should not overwrite'})}catch{rejected=true}
                if(!rejected)throw Error('conflict')
                return 'external change blocked'
            """))
            let saved=try String(contentsOf:file,encoding:.utf8)
            guard saved=="external" else {throw MarginError.message("External data lost")}
            var testInfo=try host.store.open(file)
            testInfo["state"]=""
            print(try await run("""
                nativeReceive(info)
                while(mac.lookup)await new Promise(r=>setTimeout(r,50))
                const orig=doc.raw
                doc.notes.push({id:1,start:0,body:"替换",quote:orig,after:"updated"})
                doc.next=2
                renderSource();renderPanel()
                $('#batch').click()
                while(mac.committing)await new Promise(r=>setTimeout(r,50))
                if(doc.raw!=="updated"||dialog.open||tab==="review"||doc.notes.length||!$('#confirmAll'))throw Error("direct apply")
                await checkpoint()
                return "one-click auto write OK"
            """,["info":testInfo]))
            guard try String(contentsOf:file,encoding:.utf8)=="updated" else{throw MarginError.message("No write")}
            let prior=try host.store.open(file)
            print(try await run("""
                nativeReceive(info)
                await undo()
                if(doc.raw!=="external"||doc.notes.length!==1)throw Error('disk undo')
                return "reopen and disk rollback OK"
            """,["info":prior]))
            guard try String(contentsOf:file,encoding:.utf8)=="external" else{throw MarginError.message("No restore")}
            try Data(src.utf8).write(to:file)
            var editor=try host.store.open(file);editor["state"]=""
            print(try await run("""
                nativeReceive(info)
                while(mac.lookup)await new Promise(r=>setTimeout(r,50))
                $('[aria-label="给段落添加批注"]').click()
                $('#bodyText').value='这段保留'
                $('#bodyText').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
                $('#asText').click()
                if(sourceBox.readOnly||sourceBox.disabled||!sourceMode)throw Error('source not editable')
                sourceBox.focus()
                sourceBox.setRangeText('新增 **说明**。\\n\\n',0,0,'end')
                sourceBox.dispatchEvent(new Event('input'))
                await new Promise(r=>setTimeout(r,520))
                if(mac.needsSave||mac.raw!==doc.raw||!sourceMode)throw Error('debounce')
                sourceBox.setRangeText('再加一行。\\n',0,0,'end')
                sourceBox.dispatchEvent(new Event('input'))
                if(!await nativeBeforeOpen())throw Error('flush')
                if(mac.raw!==doc.raw||dialog.open)throw Error('source save')
                return 'Source editing and save OK'
            """,["info":editor]))
            let content=try String(contentsOf:file,encoding:.utf8)
            guard content=="再加一行。\n新增 **说明**。\n\n"+src else {throw MarginError.message("Source bytes differ")}
            let reopened=try host.store.open(file)
            print(try await run("""
                nativeReceive(info)
                $('#asPage').click()
                if(!validate(doc)||doc.notes.length!==1||!$('mark')?.textContent.includes('待改原文')||$('strong')?.textContent!=='说明')throw Error('reopen source anchor')
                return 'Reopened source and matched retained paragraph annotation'
            """,["info":reopened]))
            let rollout=try host.store.open(file)
            print(try await run("""
                nativeReceive(info)
                const note=doc.notes[0]
                const revision=stamp(),orig=doc.raw
                const expanded=orig.replace('再加一行。','开头也做了调整。').replace('待改原文','修订正文')
                const result=await fileChanges(expanded,{version:revision,provider:1},new Set([note.id]))
                await finishBatch(new Map(),revision,result)
                if(doc.raw!==expanded||mac.unread.length!==2||dialog.open||mac.error)throw Error('expanded write')
                return 'Autosaved source with notes; expanded batch and 2 UI-only marks OK'
            """,["info":rollout]))
            let changed=try Data(contentsOf:file)
            let marks=try host.store.open(file)
            print(try await run("""
                nativeReceive(info)
                if(mac.unread.length!==2||!$('#confirmAll'))throw Error('restored green')
                $('#confirmAll').click()
                await checkpoint()
                if(mac.unread.length||$('#confirmAll')||$('.editedText'))throw Error('clear all')
                return 'Review marks survived restart and cleared'
            """,["info":marks]))
            let after=try Data(contentsOf:file)
            guard changed==after && String(decoding:after,as:UTF8.self)==content.replacingOccurrences(of:"再加一行。",with:"开头也做了调整。").replacingOccurrences(of:"待改原文",with:"修订正文") else{throw MarginError.message("Review changed file")}
            let useFile=args.count==5 && args[4]=="--fixture"
            if useFile {try Data(src.utf8).write(to:file)}
            var sample=try host.store.open(useFile ? file : nil)
            sample["state"]=""
            print(try await run(script,["sample":sample]))
            if useFile && args[3].hasSuffix("/term-ai.js"){
                let restored=try host.store.open(file)
                print(try await run("""
                    nativeReceive(info)
                    if(termBook.ai.length!==1||termBook.manual.length!==1||!termBook.ignored.includes('信号窗')||
                        !definitions.has('观测时间')||!termTab||termJob)throw Error("term cache")
                    return "Verified native draft reload without assistant requests"
                """,["info":restored]))
            }
            try await Task.sleep(for:.milliseconds(500))
            let image=try await runner.takeSnapshot(configuration:nil)
            guard let tiff=image.tiffRepresentation,let bmp=NSBitmapImageRep(data:tiff),let png=bmp.representation(using:.png,properties:[:]) else{exit(5)}
            try png.write(to:root.appendingPathComponent("result.png"))
            exit(0)
        } catch {
            print((error as NSError).userInfo);exit(2)
        }
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+215){print("timeout");exit(8)}
}
#endif
