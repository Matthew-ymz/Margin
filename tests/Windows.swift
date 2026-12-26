#if WINDOW_CHECK
import Cocoa
import WebKit
@MainActor func runWindowChecks(_ app:ReaderApp){
    Task { @MainActor in
        do {
            let root=URL(fileURLWithPath:CommandLine.arguments[2])
            precondition(root.path.contains("/.build/"))
            let a=root.appendingPathComponent("one/同名.md")
            let b=root.appendingPathComponent("two/同名.md")
            for f in [a,b]{try FileManager.default.createDirectory(at:f.deletingLastPathComponent(),withIntermediateDirectories:true)}
            let check=CommandLine.arguments.last=="restore"
            if !check{
                UserDefaults(suiteName:"local.margin.test.windows")!.set([String](),forKey:"recentDocumentPaths.v1")
                try Data("# 第一份\n\n第一段\n".utf8).write(to:a)
                try Data("# 第二份\n\n第二段\n".utf8).write(to:b)
            }else{
                guard Set(app.recentURLs.map{$0.path})==Set([a.path,b.path]) else{throw MarginError.message("recent history lost")}
                print("Distinct same-name paths survived relaunch")
            }
            app.openAll([a,b])
            guard app.windows.count==2 else{throw MarginError.message("not 2 windows")}
            let first=app.windows[0],second=app.windows[1]
            guard app.groups.count==1,first.window===second.window,first.group?.tabs.count==2,
                  first.web.isHidden,!second.web.isHidden else{throw MarginError.message("tabs not in the same window")}
            print("Two independent readers in the SAME window")

            @MainActor func run(_ w:WindowController,_ js:String)async throws->Any{
                while !w.ready {try await Task.sleep(for:.milliseconds(45))}
                return try await withCheckedThrowingContinuation{ k in
                    w.web.callAsyncJavaScript("while(!doc||mac.lookup) await new Promise(r=>setTimeout(r,35));"+js,arguments:[:],in:nil,in:.page){k.resume(with:$0)}
                }
            }
            print(try await run(first,"""
            if(!doc.raw.includes('第一份'))throw Error('first')
            if(!doc.notes.length){
             $('[aria-label="给段落添加批注"]').click()
             $('#bodyText').value='甲窗批注'; $('#ok').click()
             $('#asText').click();sourceBox.value+='新写的一行';sourceBox.dispatchEvent(new Event('input'))
             await checkpoint()
            }
            return [doc.notes.length,doc.raw.includes('新写的一行')]
            """))
            print(try await run(second,"""
            if(!doc.raw.includes('第二份')||doc.notes.length||doc.raw.includes('新写的一行'))throw Error('leaked state')
            const rows=await bridge('history')
            if(rows.length!==2||!rows.every(row=>row.opened))throw Error('history')
            await $('#open').onclick()
            if($$('.recentRow').length!==2)throw Error('no file popup')
            return 'Isolated windows, recent menu OK'
            """))
            app.open(a)
            guard app.windows.count==2,app.windows.first===first else{throw MarginError.message("duplicate URL")}
            guard first.group?.selected===first else{throw MarginError.message("focus duplicate")}
            app.nextWindow()
            try await Task.sleep(for:.milliseconds(150))
            guard NSApp.keyWindow===second.window,app.current===second,first.web.isHidden,!second.web.isHidden else{throw MarginError.message("switch window")}
            app.prevWindow()
            guard app.current===first else {throw MarginError.message("previous tab")}
            let stored=try await run(first,"return doc.notes.length===1&&sourceMode&&sourceBox.value.includes('新写的一行')")
            guard stored as? Bool==true else {throw MarginError.message("tab state")}
            app.closeTab()
            try await Task.sleep(for:.milliseconds(500))
            guard app.windows.count==1,app.windows.first===second,let saved=try? String(contentsOf:a,encoding:.utf8),saved.contains("新写的一行"),try String(contentsOf:b,encoding:.utf8)=="# 第二份\n\n第二段\n" else{throw MarginError.message("bad save/close")}
            guard app.current===second && !second.web.isHidden else {throw MarginError.message("focus survivor")}
            app.open(a,separate:true)
            guard app.groups.count==2,app.windows.count==2,app.windows.last?.window !== second.window else{throw MarginError.message("separate group")}
            let final=app.windows.last!
            _=try await run(final,"return doc.name")
            final.window.performClose(nil)
            try await Task.sleep(for:.milliseconds(450))
            guard app.groups.count==1&&app.windows.count==1 else{throw MarginError.message("close group")}
            print("Tab switching, selection isolation, close, new window and autosave OK")
            UserDefaults(suiteName:"local.margin.test.windows")?.synchronize()
            exit(0)
        } catch { print(error.localizedDescription,(error as NSError).userInfo);exit(4) }
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+30){exit(5)}
}
#endif
