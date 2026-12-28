#if MARGIN_TEST
import Cocoa
import WebKit
@MainActor func runChecks(_ host:WindowController){
 Task { @MainActor in
  do{
   let root=URL(fileURLWithPath:CommandLine.arguments[2]).resolvingSymlinksInPath()
   precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("recovery-test-"))
   precondition(Providers.orca.path==root.appendingPathComponent("mock").path)
   let fm=FileManager.default,file=root.appendingPathComponent("note.md")
   let web=host.web!
   @MainActor func run(_ js:String,_ args:Object=[:])async throws->Any{
    try await withCheckedThrowingContinuation{ k in
     web.callAsyncJavaScript(js,arguments:args,in:nil,in:.page){ k.resume(with:$0)}
    }
   }
   @MainActor func load()async throws{
    _=try await run("""
    nativeReceive(info)
    window.untilCheck=async f=>{for(let i=0;i<650;i++){if(f())return;await new Promise(r=>setTimeout(r,35))}throw Error('timeout '+mac.error)}
    await untilCheck(()=>!mac.lookup)
    if(!activeProject())throw Error('no workspace')
    return 1
    """,["info":try host.store.open(file)])
   }
   func saved()throws->String{try String(contentsOf:file,encoding:.utf8)}
   let original="原始段落。\n"
   try Data(original.utf8).write(to:file)
   let mode=CommandLine.arguments[3]
   try Data(mode.utf8).write(to:root.appendingPathComponent("mode"))
   let interrupted=["interrupt","shared-interrupt","race"].contains(mode)
   let offline=root.appendingPathComponent("offline")
   try Data().write(to:interrupted ? offline:root.appendingPathComponent("pending"))
   try await load()
   if mode=="chat"{
    print(try await run("""
     who=1;renderPanel()
     await $('#prompt').addPhoto(new File(['chat source 672'],'source.md',{type:'text/markdown'}))
     $('#prompt').value='聊天改稿验证';$('#prompt').dispatchEvent(new Event('input'))
     await nativeSend()
     if(mac.error||!doc.chat.at(-1).change||!$('.chatEditMark')||!doc.chat[0].files)throw Error('chat edit '+mac.error)
     return 'Native project chat with Markdown file, green marks and reply'
    """))
   }else{
   _=try await run("""
    who=1;noteEdit({start:0,quote:'原始段落。'});$('#bodyText').value='改写';$('#ok').click()
    await batchButton()
    await untilCheck(()=>!mac.jobs.size)
    return 1
   """)
   }
   if ["wrong-id","wrong-session","failed","unproven","refused","fenced","bad-history","unchanged"].contains(mode) {
    let tickets=PendingRevision.list(file,root)
    let text=try saved()
    precondition(text==original && tickets.count==1 && tickets[0].resultHash==nil)
    print(try await run("""
      if(!mac.error||doc.rev!==1||doc.notes.length!==1||mac.recoveries.length!==1)throw Error('unsafe acceptance')
      await recoverRevision(mac.recoveries[0])
      if(!mac.error||doc.rev!==1||doc.notes.length!==1||mac.recoveries.length!==1)throw Error('unsafe recovery')
      return mac.error
    """))
    let stillOriginal=try saved(),calls=try String(contentsOf:root.appendingPathComponent("sends"),encoding:.utf8)
    precondition(stillOriginal==original && calls=="send\n" && PendingRevision.list(file,root).count==1)
    print("PASS",mode);exit(0)
   }
   if interrupted{
    let originalDisk=try saved()
    let pending=PendingRevision.list(file,root)
    precondition(originalDisk==original && pending.count==1 && pending[0].request=="r1")
    let sibling=pending[0].url
    let late=try pending[0].read()
    precondition(late==original)
    try fm.removeItem(at:offline)
    try await load()
    if mode=="race" {
     let id=pending[0].id
     let result=try AssistantJob().recover(pending[0],file:file,root:root,markdown:original)
     try Data("助手继续编辑了工作稿。".utf8).write(to:sibling)
     print(try await run("""
        try{await bridge('commit',{text:revised,recovery:id})}
        catch(e){if(issue(e).includes('工作稿另有更新'))return 'late change blocked before commit';throw e}
        throw Error('stale work written')
     """,["revised":result["revised"] as! String,"id":id]))
     let unchanged=try saved()
     precondition(unchanged==original && PendingRevision.list(file,root).count==1)
     print("PASS",mode);exit(0)
    }
    print(try await run("""
     await untilCheck(()=>mac.recoveries.length===1&&!$('#recoveryBar').hidden)
     await batchButton()
     if(!dialog.open||!$('#retryBatch'))throw Error('duplicate submission not intercepted')
     $('#closeD').click()
     const ticket=mac.recoveries[0]
     if(!await renameDocument('等待恢复')||doc.name!=='note.md')throw Error('detached pending revision')
     doc.notes[0].body='changed'
     await recoverRevision(ticket)
     if(doc.rev!==1||!doc.notes.length)throw Error('stale selection changed')
     doc.notes[0].body='改写'
     await recoverRevision(ticket)
     if(mac.error)throw Error(mac.error)
     return 'Interrupted working copy retained, stale selection blocked, late result recovered'
    """))
    precondition(!fm.fileExists(atPath:sibling.path))
   }
   print(try await run("""
    if(!await checkpoint())throw Error('checkpoint')
    if(doc.rev!==2||doc.notes.length||(mode==='no-name'?mac.reports.length:mac.reports[0]?.rev!==2)||mac.reports[0]?.text.includes('不相关的回复')||mac.unread.length!==1||!historyStack.at(-1)?.auto)throw Error('review '+mac.error)
    return 'Verified report, green mark, undo and revision'
   """,["mode":mode]))
   let final=try saved(), calls=try String(contentsOf:root.appendingPathComponent("sends"),encoding:.utf8)
   precondition(final=="改写后的段落。\n" && calls=="send\n" && PendingRevision.list(file,root).isEmpty)
   if mode=="rename"{
    let renamed=root.appendingPathComponent("改名后.md")
    print(try await run("""
     const error=await renameDocument('改名后')
     if(error||doc.name!=='改名后.md'||!await checkpoint())throw Error('rename '+error)
     return 'Renamed after a successful batch'
    """))
    let info=try host.store.open(renamed)
    print(try await run("""
     nativeReceive(info)
     await untilCheck(()=>!mac.lookup)
     noteEdit({start:0,quote:'改写后的段落。'});$('#bodyText').value='再改写';$('#ok').click()
     await batchButton()
     await untilCheck(()=>!mac.jobs.size)
     if(doc.rev!==3||doc.notes.length||mac.error)throw Error('batch after rename '+mac.error)
     return 'Reopened and committed a second batch in the original session'
    """,["info":info]))
    let body=try String(contentsOf:renamed,encoding:.utf8)
    let launches=try String(contentsOf:root.appendingPathComponent("launches"),encoding:.utf8)
    precondition(body=="第二轮改文。\n" && launches=="launch\n" && !fm.fileExists(atPath:file.path) && PendingRevision.list(renamed,root).isEmpty)
   }
   print("PASS",mode)
   exit(0)
  }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(2)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+65){exit(5)}
}
#endif
