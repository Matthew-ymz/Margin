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
   let offline=root.appendingPathComponent("offline")
   try Data().write(to:mode=="interrupt" ? offline:root.appendingPathComponent("pending"))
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
   if mode=="interrupt"{
    let originalDisk=try saved()
    let pending=PendingRevision.list(file,root)
    precondition(originalDisk==original && pending.count==1 && pending[0].request=="r1")
    let sibling=pending[0].url
    let late=try pending[0].read()
    precondition(late==original)
    try fm.removeItem(at:offline)
    try await load()
    print(try await run("""
     await untilCheck(()=>mac.recoveries.length===1&&!$('#recoveryBar').hidden)
     await batchButton()
     if(!dialog.open||!$('#retryBatch'))throw Error('duplicate submission not intercepted')
     $('#closeD').click()
     const ticket=mac.recoveries[0]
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
    if(doc.rev!==2||doc.notes.length||mac.reports[0]?.rev!==2||mac.unread.length!==1||!historyStack.at(-1)?.auto)throw Error('review '+mac.error)
    return 'Verified report, green mark, undo and revision'
   """))
   let final=try saved(), calls=try String(contentsOf:root.appendingPathComponent("sends"),encoding:.utf8)
   precondition(final=="改写后的段落。\n" && calls=="send\n" && PendingRevision.list(file,root).isEmpty)
   print("PASS",mode)
   exit(0)
  }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(2)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+65){exit(5)}
}
#endif
