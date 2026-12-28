#if WINDOW_CHECK
import Cocoa
import WebKit

@MainActor func runWindowChecks(_ app:ReaderApp){
    Task { @MainActor in
        do {
            let root=URL(fileURLWithPath:CommandLine.arguments[2]).standardizedFileURL.resolvingSymlinksInPath()
            precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("backlinks-"))
            let fm=FileManager.default,base=root.appendingPathComponent("project")
            let support=root.appendingPathComponent("Drafts")
            func url(_ name:String)->URL{base.appendingPathComponent(name)}
            func write(_ path:URL,_ text:String)throws{
                try fm.createDirectory(at:path.deletingLastPathComponent(),withIntermediateDirectories:true)
                try Data(text.utf8).write(to:path,options:.atomic)
            }
            func read(_ file:URL)throws->String{String(decoding:try Data(contentsOf:file),as:UTF8.self)}
            func check(_ value:Bool,_ message:String)throws{if !value{throw MarginError.message(message)}}
            @MainActor func run(_ w:WindowController,_ body:String,_ args:Object=[:])async throws->Any{
                while !w.ready{try await Task.sleep(for:.milliseconds(20))}
                return try await withCheckedThrowingContinuation{ c in
                    w.web.callAsyncJavaScript("while(!doc||mac.lookup)await new Promise(r=>setTimeout(r,30));"+body,arguments:args,in:nil,in:.page){c.resume(with:$0)}
                }
            }
            let a=url("notes/Old.md"),b=url("notes/记录.md"),c=url("other/未打开.markdown")
            let next=url("notes/新稿 #1(甲).md"),newName="新稿%20%231%28甲%29.md"
            try write(url(".git/config"),"")
            try write(a,"# 主报告\n\n正文不动。\n")
            try write(url("other/Old.md"),"# 同名笔记")
            let keep="""
            别动 Old.md 和 `[伪链接](Old.md)`。[网页](https://example.org/Old.md)
            <!-- [旧链接](Old.md) -->
            ![image](Old.md)
            [其他文件](../other/Old.md)
            ~~~
            [代码](Old.md)
            [id]: Old.md
            ~~~
            """
            func openText(_ name:String)->String{
                ("\u{FEFF}---\ntitle: [标签](Old.md)\n---\n# 笔记\n\n🪴 [显示名]("+name+"#L9-L12 \"标题\")、[主报告](./"+name+"?view=2#附录)\n\n保留批注。\n\n"+keep+"\n").replacingOccurrences(of:"\n",with:"\r\n")
            }
            func closedText(_ name:String)->String{
                """
                # 参见
                [参考][r]。[参考][r]。
                [同名](Old.md)
                > [说明](<../notes/\(name)#标题> '原题')

                [r]:
                 ../notes/\(name)#位置 "标题"

                |条目|再看|
                |---|---|
                |[1](../notes/\(name))|[2](../notes/\(name))|
                """
            }
            try write(b,openText("Old.md"));try write(c,closedText("Old.md"))
            let absolute=url("a.mdown")
            try write(absolute,"<file://"+a.path+"#L3>\n\n[绝对]("+a.path+")")
            let skip=[url("notes/x.margin-deadbeef.md"),url("nested/ignored.md"),url(".hidden/x.md"),url("vendor/x.md"),root.appendingPathComponent("outside.md")]
            try write(url("nested/.git/config"),"")
            for f in skip{try write(f,"[skip]("+a.path+")")}
            try fm.createSymbolicLink(at:url("symlink.md"),withDestinationURL:skip.last!)
            let plan=try await NoteIndex.shared.plan(from:a,to:next,drafts:[:])
            print("plan",plan.count,plan.changes.map{$0.file.lastPathComponent})
            try check(plan.count==8 && plan.changes.count==3 && !plan.limited,"link count or scope")
            try check(plan.changes.first{$0.file==b}?.updated==String(openText(newName).dropFirst()),"code, image, YAML, emoji, query, CRLF or label changed")
            try check(plan.changes.first{$0.file==c}?.updated==closedText(newName),"reference or table")
            let previous=try plan.changes.map{try read($0.file)}
            do{
                try LinkedDocument.apply(plan.changes,root:support,from:a,to:next){throw MarginError.message("simulated rename failure")}
            }catch{try check(error.localizedDescription=="simulated rename failure",error.localizedDescription)}
            try check(try plan.changes.map{try read($0.file)}==previous,"rollback")
            print("PASS rollback after a failed move")
            try write(c,"外部改动")
            var blocked=false
            do{try LinkedDocument.apply(plan.changes,root:support,from:a,to:next){}}catch{blocked=true}
            try check(try blocked && read(c)=="外部改动" && read(b)==openText("Old.md"),"lost concurrent edit")
            try write(c,closedText("Old.md"))
            print("PASS concurrent change rejected")
            app.openAll([b,a])
            let peer=app.windows[0],target=app.windows[1]
            _=try await run(peer,"""
             const quote='保留批注'
             doc.notes=[{id:1,start:doc.raw.indexOf(quote),quote,body:'保留'},{id:2,start:doc.raw.indexOf('笔记'),quote:'笔记',body:'更新',after:'摘要'}]
             doc.next=3
             await finishBatch(new Map(),stamp())
             if(doc.notes.length!==1||mac.unread.length!==1||!await checkpoint())throw Error('setup')
             return true
            """)
            print(try await run(target,"""
             const err=await renameDocument('新稿 #1(甲)')
             if(err)throw Error(err)
             if(!$('#toast').textContent.includes('8 处链接'))throw Error($('#toast').textContent)
             return $('#toast').textContent
            """))
            try check(try read(next)=="# 主报告\n\n正文不动。\n" && !fm.fileExists(atPath:a.path),"target rename")
            try check(try read(b)==openText(newName).replacingOccurrences(of:"笔记",with:"摘要") && read(c)==closedText(newName),"linked text mismatch")
            for f in skip{try check(try read(f)=="[skip]("+a.path+")","excluded file touched")}
            print(try await run(peer,"""
             if(!validate(doc)||mac.remote||mac.syncing||!doc.raw.includes('新稿%20')||doc.notes.length!==1||mac.unread.length!==1)throw Error('peer state')
             const link=$('article [data-note-href]')
             if(!link.dataset.noteHref.includes('%23'))throw Error('stale render')
             await openNoteLink(link.dataset.noteHref)
             return 'PASS live editor, active annotation, green mark and clickable link'
            """))
            try check(app.windows.count==2 && app.current===target,"link reopened wrong tab")
            _=try await run(peer,"await undo();if(!validate(doc)||!await checkpoint())throw Error('undo');return true")
            try check(try read(b)==openText(newName),"undo brought back old path")
            let relink=try await NoteIndex.shared.plan(from:next,to:a,drafts:[:])
            try check(relink.count==8,"round trip")
            print("PASS undo and link resolution after rename")
            exit(0)
        }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(4)}
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+50){exit(5)}
}
#endif
