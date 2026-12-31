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
   let mode=CommandLine.arguments[3]
   let supplement=mode.hasPrefix("supplement")
   let image=supplement || mode=="image-only"
   let anchor=image ? "![一步预测](one.svg)":"原始段落。"
   let comment=supplement ? "长期预测呢？":"改写"
   let original=anchor+"\n"
   if image {
    let svg="<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"40\"><circle cx=\"20\" cy=\"20\" r=\"10\"/></svg>"
    try Data(svg.utf8).write(to:root.appendingPathComponent("one.svg"))
   }
   try Data(original.utf8).write(to:file)
   try Data(mode.utf8).write(to:root.appendingPathComponent("mode"))
   let interrupted=["interrupt","shared-interrupt","supplement-interrupt","race","sheet-race"].contains(mode)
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
    if(mode==='ack-gap')acknowledgeRevision=async()=>{}
    who=1;noteEdit({start:0,quote:anchor});$('#bodyText').value=comment;$('#ok').click()
    await batchButton()
    await untilCheck(()=>!mac.jobs.size)
    return 1
   """,["anchor":anchor,"comment":comment,"mode":mode])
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
    if mode=="race" || mode=="sheet-race" {
     let id=pending[0].id
     let result=try AssistantJob().recover(pending[0],file:file,root:root,markdown:original)
     try Data("助手又有修改。".utf8).write(to:mode=="race" ? sibling:pending[0].sheet!.url)
     print(try await run("""
        try{await bridge('commit',{text:revised,recovery:id})}
        catch(e){if(issue(e).includes('另有更新'))return 'late change blocked before commit';throw e}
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
     const prior=doc.notes[0].body
     doc.notes[0].body='changed'
     await recoverRevision(ticket)
     if(doc.rev!==1||!doc.notes.length)throw Error('stale selection changed')
     doc.notes[0].body=prior
     await recoverRevision(ticket)
     if(mac.error)throw Error(mac.error)
     return 'Interrupted working copy retained, stale selection blocked, late result recovered'
    """))
    precondition(!fm.fileExists(atPath:sibling.path))
   }
   if mode=="ack-gap" {
    let tickets=PendingRevision.list(file,root)
    precondition(tickets.count==1 && tickets[0].resultSheet != nil)
    try await load()
    print(try await run("""
      await refreshRecoveries()
      if(mac.recoveries.length||doc.batches.length!==1||doc.notes.length||doc.rev!==2)throw Error('reapplied after commit')
      return 'Prior write acknowledged on reopen, without a second edit or submission'
    """))
    precondition(PendingRevision.list(file,root).isEmpty)
   }
   let leftovers=try fm.contentsOfDirectory(atPath:root.path).filter{$0.hasPrefix(".margin-results-")}
   precondition(leftovers.isEmpty)
   if ["wrong-batch","duplicate","missing-sheet","malformed","no-op","open","image-only"].contains(mode){
    try await load()
    print(try await run("""
      if(mac.error||mac.recoveries.length||doc.batches?.length!==1)throw Error('bad recovery '+mac.error)
      const expected=mode==='open'?'open':mode==='image-only'?'done':'check'
      if(doc.batches[0].items[0].status!==expected)throw Error('outcome '+JSON.stringify(doc.batches))
      if(expected==='check'){
       if(ordered().length||selectedPending().length||checks().length!==1||!$('.checkNotice')||$('mark[data-id],.queueitem,#batch'))throw Error('unverified result submitted as pending')
       $('.checkNotice').click()
       if(!$('[data-return]')||$('[data-pick]'))throw Error('no verification actions')
       $('[data-return]').click()
       if(selectedPending().length!==1||checks().length!==0)throw Error('failed to return')
      }else if(expected==='open'){
       if(ordered().length!==1||!$('.queueitem')||doc.rev!==1)throw Error('lost open note')
      }else{
       if(doc.rev!==2||doc.notes.length||mac.unread.length)throw Error('image-only outcome')
       await undo()
       if(doc.rev!==1||doc.notes.length!==1)throw Error('image-only undo')
      }
      return 'Reopened '+expected+' outcome'
    """,["mode":mode]))
    let final=try saved(),calls=try String(contentsOf:root.appendingPathComponent("sends"),encoding:.utf8)
    precondition(calls=="send\n" && final==(["no-op","open","image-only"].contains(mode) ? original:"改写后的段落。\n"))
    print("PASS",mode);exit(0)
   }
   print(try await run("""
    if(!await checkpoint())throw Error('checkpoint')
    if(mode!=='chat'&&doc.batches?.[0]?.items[0]?.status!=='done')throw Error('no outcome '+mac.error)
    if(doc.rev!==2||doc.notes.length||(mode==='no-name'?mac.reports.length:mac.reports[0]?.rev!==2)||mac.reports[0]?.text.includes('不相关的回复')||mac.unread.length!==1||!historyStack.at(-1)?.auto)throw Error('review '+mac.error)
    return 'Verified report, green mark, undo and revision'
   """,["mode":mode]))
   let final=try saved(), calls=try String(contentsOf:root.appendingPathComponent("sends"),encoding:.utf8)
   let expected=supplement ? original+"\n![长期预测](extra.svg)\n":"改写后的段落。\n"
   precondition(final==expected && calls=="send\n" && PendingRevision.list(file,root).isEmpty)
   if supplement {
    try await load()
    print(try await run("""
     if(doc.raw!==expected||doc.notes.length||$('.queueitem,mark[data-id],#markers [data-id]'))throw Error('stale note after reopen')
     if(mac.unread[0]?.body!==comment||!mac.unread[0].after.includes('extra.svg')||!$('#confirmAll'))throw Error('missing supplement credit')
     await undo()
     if(doc.raw!==original||doc.notes.length!==1||doc.notes[0].body!==comment||!$('mark.pictureMark')||mac.unread.length)throw Error('undo supplement')
     return 'Verified companion figure, clean queue after reopen and restored annotation on undo'
    """,["expected":expected,"comment":comment,"original":original]))
    let reverted=try saved()
    precondition(reverted==original)
   }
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
