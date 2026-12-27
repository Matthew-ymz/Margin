#if WINDOW_CHECK
import Cocoa
import WebKit
@MainActor func runWindowChecks(_ app:ReaderApp){
    Task { @MainActor in
        do{
            let root=URL(fileURLWithPath:CommandLine.arguments[2]).standardizedFileURL.resolvingSymlinksInPath()
            precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("links-"))
            let fm=FileManager.default
            let a=root.appendingPathComponent("notes/报告.md")
            let b=root.appendingPathComponent("more/报告 #1.MD")
            let c=root.appendingPathComponent("more/引用本文.markdown")
            for f in [a,b,c,root.appendingPathComponent(".git/config")]{
                try fm.createDirectory(at:f.deletingLastPathComponent(),withIntermediateDirectories:true)
            }
            let raw="""
            # 试验报告

            > **延伸阅读**：[报告甲](../more/报告%20%231.MD#第一个标题)、[第二次](../more/报告%20%231.MD#L48-L50)
            > **文件**：[python](analysis.py)、[数据](results.json)、[表格](table.csv)

            [网页](https://example.org/post.md) · [本文](#试验报告) · [失效](missing.md)

            `[伪链接](not.md)`
            """
            let next="# 报告甲\n\n"+String(repeating:"开篇。\n\n",count:20)+"## 第一个标题\n\n"+String(repeating:"后文。\n\n",count:35)
            let back="# 反向引用测试\n\n[引用报告][r]\n\n[r]: ../notes/报告.md\n"
            try Data(raw.utf8).write(to:a);try Data(next.utf8).write(to:b);try Data(back.utf8).write(to:c)
            try Data("[]()".utf8).write(to:root.appendingPathComponent("notes/analysis.py"))
            try Data("~~~\n[fake](报告.md)\n~~~".utf8).write(to:root.appendingPathComponent("notes/code.md"))
            try Data(back.utf8).write(to:root.appendingPathComponent("more/ignored.margin-12345678.md"))
            try fm.createSymbolicLink(at:root.appendingPathComponent("notes/fake.md"),withDestinationURL:root.appendingPathComponent("notes/analysis.py"))
            for path in ["fake.md","abc.py","data.json","../code.py#note.md","javascript:evil.md","//host/x.md","file://host/note.md","https://example.org/x.md","%2F%2Fhost/evil.md"]{
                precondition(NoteLink(path,from:a)==nil,path)
            }
            let href=NoteLink.encode(NoteLink.relative(b,from:a))
            precondition(NoteLink(href,from:a)?.url.path==b.path)
            let reference=NoteLink(href+"#L48-L50",from:a)!.reference("甲[乙]",from:a)
            precondition(reference == "[甲\\[乙\\]]("+href+"#L48-L50)")
            precondition(NoteLink("file://"+b.path.addingPercentEncoding(withAllowedCharacters:.urlPathAllowed)!,from:a)?.url.path==b.path)
            @MainActor func run(_ w:WindowController,_ js:String)async throws->Any{
                while !w.ready{try await Task.sleep(for:.milliseconds(20))}
                return try await withCheckedThrowingContinuation{ k in
                    w.web.callAsyncJavaScript("while(!doc||mac.lookup)await new Promise(r=>setTimeout(r,25));"+js,arguments:[:],in:nil,in:.page){k.resume(with:$0)}
                }
            }
            app.open(a)
            let first=app.windows[0]
            print(try await run(first,"""
            const check=(v,m)=>{if(!v)throw Error(m)}
            check($$('article [data-note-href]').length===3,'note links')
            check($$('article .localText').length===3&&!$('article .localText[href]'),'code/data')
            check($('article a[href^=https]')&&$('article a[data-fragment]'),'external or local fragment')
            const data=await getNotes()
            check(data.rows.length===4,JSON.stringify(data))
            check(data.rows.filter(r=>r.outgoing).length===2,'deduplication')
            check(data.rows.filter(r=>r.incoming).length===1,'backlinks and fences')
            await showNoteLinks()
            check(!!$('#noteMenu .noteRow'),'menu empty')
            const input=$('#noteMenu input')
            input.value='反向引用';input.dispatchEvent(new Event('input'))
            check($$('#noteMenu .noteRow').length===1,'search')
            pop.hidden=true
            await openNoteLink('missing.md')
            check($('#toast').textContent.includes('找不到'),'no error')
            const target=$('article [data-note-href]').dataset.noteHref
            await openNoteLink(target)
            return 'Verified graph, codes, search, relative paths, escapes, missing files'
            """))
            precondition(app.windows.count==2 && app.groups.count==1)
            let second=app.windows[1]
            precondition(second.store.path?.path==b.path && second.group===first.group && second.group?.selected===second)
            print(try await run(second,"""
            if(paper.scrollTop<180)throw Error('heading not reached')
            const data=await getNotes()
            if(!data.rows.find(r=>r.incoming&&r.relative.includes('报告.md')))throw Error('missing backlink')
            await openNoteLink(data.rows.find(r=>r.incoming).href)
            return 'New tab and heading target, return through backlink'
            """))
            precondition(app.windows.count==2 && first.group?.selected===first)
            print(try await run(first,"""
            await openNoteLink($$('article [data-note-href]')[1].dataset.noteHref)
            return 'Reused tab'
            """))
            precondition(app.windows.count==2 && first.group?.selected===second)
            print(try await run(second,"""
            const wanted=doc.raw.split('\\n').slice(0,47).join('\\n').length+1
            if(readingLock?.pos?.offset!==wanted)throw Error('line target '+JSON.stringify(readingLock?.pos))
            return 'L48-L50 reached'
            """))
            try Data("# 新标题\n\n已移除链接".utf8).write(to:c)
            print(try await run(first,"""
            const data=await getNotes()
            if(data.rows.some(r=>r.incoming)||!data.rows.find(r=>r.title==='新标题'))throw Error('stale cache')
            return 'Removal detected'
            """))
            let unchangedA=try String(contentsOf:a,encoding:.utf8),unchangedB=try String(contentsOf:b,encoding:.utf8)
            precondition(unchangedA==raw&&unchangedB==next)
            print("PASS. No source text changed")
            exit(0)
        }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(4)}
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+35){exit(5)}
}
#endif
