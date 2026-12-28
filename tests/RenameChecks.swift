#if WINDOW_CHECK
import Cocoa
import WebKit

@MainActor func runWindowChecks(_ app:ReaderApp){
    Task { @MainActor in
        do {
            let root=URL(fileURLWithPath:CommandLine.arguments[2]).standardizedFileURL.resolvingSymlinksInPath()
            precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("rename-"))
            let fm=FileManager.default,restore=CommandLine.arguments.last=="restore"
            let a=root.appendingPathComponent("rpt-whole-brain-hierarchy.md")
            let b=root.appendingPathComponent("另一份.MD")
            let dest=root.appendingPathComponent("报告 #2 · 定稿.md")
            let original="# 原标题\n\n第一段。\n\n另一段。\n"
            let revised=original.replacingOccurrences(of:"第一段",with:"修订段")
            func check(_ ok:Bool,_ m:String)throws{if !ok{throw MarginError.message(m)}}
            @MainActor func waitFor(_ message:String,_ ok:()->Bool)async throws{
                for _ in 0..<240{if ok(){return};try await Task.sleep(for:.milliseconds(30))}
                throw MarginError.message(message)
            }
            @MainActor func run(_ w:WindowController,_ js:String,_ args:Object=[:])async throws->Any{
                try await waitFor("loading"){w.ready}
                return try await withCheckedThrowingContinuation{ k in
                    w.web.callAsyncJavaScript("while(!doc||mac.lookup)await new Promise(r=>setTimeout(r,25));"+js,arguments:args,in:nil,in:.page){k.resume(with:$0)}
                }
            }
            if restore {
                try check(app.recentURLs.first==dest && !app.recentURLs.contains(a),"recent restore")
                app.open(dest)
                let tab=app.windows[0]
                print(try await run(tab,"""
                    if(doc.name!==name||doc.raw!==raw||doc.notes.length!==1||doc.chat.length!==1||!draft||!mac.linked.example||
                       mac.unread.length!==1||mac.threads.length!==1||historyStack.at(-1)?.before.name!==name)throw Error('reload')
                    if(!await bridge('commentPreview',{text:doc.notes[0].attachments[0]}))throw Error('lost photo')
                    await undo()
                    if(doc.name!==name||!doc.raw.includes('第一段')||doc.notes.length!==2||!await checkpoint())throw Error('undo')
                    return 'PASS restore, chat, notes, green marks, undo at new path'
                    """,["name":dest.lastPathComponent,"raw":revised]))
                try check(tab.store.sessionIdentity==a.path,"session identity")
                try check(try String(contentsOf:dest,encoding:.utf8)==original && !fm.fileExists(atPath:a.path),"disk restore")
                try Data("外部更新".utf8).write(to:dest,options:.atomic)
                print(try await run(tab,"""
                    for(let i=0;i<70&&!mac.remote;i++)await new Promise(r=>setTimeout(r,40))
                    if(!mac.remote||!await renameDocument('冲突'))throw Error('external update')
                    return 'PASS new path watcher and external conflict'
                    """))
                exit(0)
            }
            UserDefaults(suiteName:"local.margin.test.windows")?.set([String](),forKey:"recentDocumentPaths.v1")
            try Data(original.utf8).write(to:a);try Data("乙文".utf8).write(to:b)
            app.openAll([a,b])
            let tab=app.windows[0],other=app.windows[1],group=app.groups[0],strip=group.strip
            let png=Data(base64Encoded:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
            let photo=try tab.store.commentImages.add(png)
            let attachment=try tab.store.chatFiles.put(Data("参考文件".utf8),name:"附件.txt")
            let oldFolder=tab.store.commentImages.folder,oldKey=tab.store.key
            print(try await run(tab,"""
                doc.chat=[{from:-1,text:'会话',files:[attachment]}]
                mac.threads=[{id:'past',chat:[{from:1,text:'另一会话'}]}]
                mac.linked.example='test';draft='追问'
                doc.notes=[{id:1,start:doc.raw.indexOf('第一段'),quote:'第一段',body:'改写',after:'修订段'},
                  {id:2,start:doc.raw.indexOf('另一段'),quote:'另一段',body:'保留',attachments:[photo]}]
                doc.next=3
                await finishBatch(new Map(),stamp())
                if(doc.notes.length!==1||!await checkpoint())throw Error('setup')
                return 'PASS initial revision'
                """,["photo":photo,"attachment":attachment]))
            _=try await run(other,"return true")
            @MainActor func button(_ i:Int)->TabTitleButton{
                strip.row.subviews[i].subviews.compactMap{$0 as? TabTitleButton}.first!
            }
            @MainActor func key(_ selector:Selector)throws{
                guard let input=strip.editor,let view=input.currentEditor() as? NSTextView else{throw MarginError.message("no focused text field")}
                view.doCommand(by:selector)
            }
            button(0).performClick(nil)
            try check(group.selected===tab && strip.editor==nil,"first click should only switch tabs")
            button(0).performClick(nil)
            try check(strip.editor?.stringValue==a.deletingPathExtension().lastPathComponent,"active left click")
            try check((strip.editor?.currentEditor() as? NSTextView)?.selectedRange().length==a.deletingPathExtension().lastPathComponent.utf16.count,"select basename")
            if let image=strip.bitmapImageRepForCachingDisplay(in:strip.bounds) {
                strip.cacheDisplay(in:strip.bounds,to:image)
                try image.representation(using:.png,properties:[:])?.write(to:root.appendingPathComponent("tab.png"))
            }
            try key(#selector(NSResponder.cancelOperation(_:)))
            try check(strip.editor==nil && tab.store.path==a,"cancel")
            button(1).performClick(nil)
            let event=NSEvent.mouseEvent(with:.rightMouseDown,location:.zero,modifierFlags:[],timestamp:0,windowNumber:group.window.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
            button(0).rightMouseDown(with:event)
            try check(group.selected===tab && strip.editor != nil,"right click inactive title")
            let occupied=root.appendingPathComponent("重名.md")
            try Data("不能覆盖".utf8).write(to:occupied)
            guard let attempt=strip.editor?.currentEditor() as? NSTextView else{throw MarginError.message("no field")}
            attempt.insertText("重名",replacementRange:attempt.selectedRange())
            try key(#selector(NSResponder.insertNewline(_:)))
            try await waitFor("name conflict should allow retry"){strip.editor?.isEditable==true && strip.editor?.currentEditor() != nil}
            try check(try String(contentsOf:occupied,encoding:.utf8)=="不能覆盖" && tab.store.path==a,"overwrote file")
            guard let editor=strip.editor?.currentEditor() as? NSTextView else{throw MarginError.message("missing editor")}
            editor.insertText(dest.lastPathComponent,replacementRange:editor.selectedRange())
            try key(#selector(NSResponder.insertNewline(_:)))
            try await waitFor("rename failed"){tab.store.path==dest && strip.editor==nil}
            print(try await run(tab,"""
                if(doc.name!==name||$('#file').textContent!==name||doc.raw!==raw||mac.remote||historyStack.at(-1).before.name!==name||!await checkpoint())throw Error('live title and undo')
                for(const s of ['','..','../上层','a/b','x:y','另一份','   ']){
                  if(!await renameDocument(s))throw Error('invalid name accepted '+s)
                }
                mac.jobs.set('busy',{mode:'question'})
                const locked=await renameDocument('工作中')
                mac.jobs.delete('busy')
                if(!locked||doc.name!==name||mac.key===oldKey)throw Error('invalid live state')
                return 'PASS tab clicks, cancel, return, extension, conflict and navigation guard'
                """,["raw":revised,"name":dest.lastPathComponent,"oldKey":oldKey]))
            try check(group.window.representedURL==dest && group.window.title.hasPrefix(dest.lastPathComponent),"window title")
            try check(app.recentURLs.first==dest && !app.recentURLs.contains(a),"recents")
            try check(!fm.fileExists(atPath:a.path) && !fm.fileExists(atPath:oldFolder.path),"old paths remain")
            try check(try String(contentsOf:dest,encoding:.utf8)==revised,"unchanged text")
            try check(try String(contentsOf:b,encoding:.utf8)=="乙文","overwrote other document")
            try check(try tab.store.commentImages.read(photo).count>0,"photo bytes")
            try check(try tab.store.chatFiles.source(attachment).path.hasPrefix(tab.store.commentImages.folder.path),"attachment bytes")
            try tab.store.verifyReviewSaved()
            do{
                try tab.store.replace("stale",token:oldKey)
                throw MarginError.message("stale token accepted")
            }catch{try check(error.localizedDescription != "stale token accepted","stale key")}
            app.open(dest)
            try check(app.windows.count==2 && group.selected===tab,"duplicate tab")
            print(try await run(tab,"await $('#open').onclick();$('[data-f=rename]').click();return 'PASS file dropdown'"))
            try await waitFor("dropdown"){strip.editor != nil}
            try key(#selector(NSResponder.cancelOperation(_:)))
            app.renameDocument()
            try check(strip.editor != nil,"file menu")
            try key(#selector(NSResponder.cancelOperation(_:)))
            app.focus(other)
            print(try await run(other,"""
                changeView(true)
                sourceBox.value+='尚未保存';sourceBox.dispatchEvent(new Event('input'))
                let error=await renameDocument('Paper')
                if(error||!sourceMode||doc.name!=='Paper.MD')throw Error('source rename '+error)
                error=await renameDocument('paper')
                if(error||doc.name!=='paper.MD')throw Error('case rename '+error)
                return 'PASS save-before-rename and case-only rename'
                """))
            try check(try String(contentsOf:other.store.path!,encoding:.utf8)=="乙文尚未保存","pending edits lost")
            try Data("另建的文稿".utf8).write(to:a)
            let recreated=try Documents(root:tab.store.root).open(a)
            try check((recreated["state"] as? String)?.isEmpty==true,"old name inherited moved state")
            try fm.removeItem(at:a)
            app.focus(tab)
            _=try await run(tab,"return await checkpoint()")
            UserDefaults(suiteName:"local.margin.test.windows")?.synchronize()
            print("PASS attachment move, original preserved, window and recent URLs")
            exit(0)
        }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(4)}
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+50){exit(5)}
}
#endif
