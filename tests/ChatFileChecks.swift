#if MARGIN_TEST
import Cocoa
import WebKit
import PDFKit
@MainActor func runChecks(_ host:WindowController){
 Task { @MainActor in
  do{
   let root=URL(fileURLWithPath:CommandLine.arguments[2]).resolvingSymlinksInPath()
   precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("files-"))
   let fm=FileManager.default
   let web=host.web as! ReaderView
   let file=root.appendingPathComponent("实验报告.md"),ref=root.appendingPathComponent("参考笔记.md")
   let original="# 实验报告\n\n初稿内容。\n\n保留这一段。\n"
   try Data(original.utf8).write(to:file)
   try Data("参考内容 298".utf8).write(to:ref)
   @MainActor func run(_ js:String,_ args:Object=[:])async throws->Any{
    try await withCheckedThrowingContinuation{ k in
     web.callAsyncJavaScript(js,arguments:args,in:nil,in:.page){k.resume(with:$0)}
    }
   }
   @MainActor func load(_ f:URL)async throws{
    _=try await run("nativeReceive(info);while(mac.lookup)await new Promise(r=>setTimeout(r,30));return 1",["info":try host.store.open(f)])
   }
   @MainActor func snap(_ name:String)async throws{
    try await Task.sleep(for:.milliseconds(150))
    let im=try await web.takeSnapshot(configuration:nil)
    let png=NSBitmapImageRep(data:im.tiffRepresentation!)!.representation(using:.png,properties:[:])!
    try png.write(to:root.appendingPathComponent(name+".png"))
   }
   try await load(file)
   let pdf=root.appendingPathComponent("实验方案.pdf")
   let view=NSTextView(frame:NSRect(x:0,y:0,width:420,height:320))
   view.string="Cross-check PDF 359"
   try view.dataWithPDF(inside:view.bounds).write(to:pdf)
   guard FileReferences.extract(pdf)?.contains("359")==true else{throw MarginError.message("PDF extraction")}
   let docx=root.appendingPathComponent("会议记录.docx")
   let word=NSAttributedString(string:"Workshop summary 428")
   try word.data(from:NSRange(location:0,length:word.length),documentAttributes:[.documentType:NSAttributedString.DocumentType.officeOpenXML]).write(to:docx)
   guard FileReferences.extract(docx)?.contains("428")==true else{throw MarginError.message("DOCX extraction")}
   let lib=host.store.chatFiles
   for url in [ref,pdf,docx]{
    let record=try lib.add(url)
    let originalBytes=try Data(contentsOf:url),copy=try Data(contentsOf:lib.source(record))
    precondition(originalBytes==copy)
   }
   let board=web.commentBoard
   defer{board.releaseGlobally()}
   board.clearContents();board.writeObjects([ref as NSURL,pdf as NSURL,docx as NSURL])
   _=try await run("""
    window.verify=(ok,msg)=>{if(!ok)throw Error(msg+' '+mac.error)}
    window.until=async f=>{for(let i=0;i<500;i++){if(f())return;await new Promise(r=>setTimeout(r,25))}throw Error('Timeout '+mac.error)}
    window.writeQuestion=t=>{$('#prompt').value=t;$('#prompt').dispatchEvent(new Event('input'))}
    window.attachFile=async()=>$('#prompt').addPhoto(new File(['参考内容 298'],'参考笔记.md',{type:'text/markdown'}))
    window.finish=()=>until(()=>!mac.jobs.size)
    who=1;renderPanel();$('#prompt').focus()
    return 1
   """)
   try await Task.sleep(for:.milliseconds(150))
   let paste=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:.command,timestamp:0,windowNumber:0,context:nil,characters:"v",charactersIgnoringModifiers:"v",isARepeat:false,keyCode:9)!
   precondition(web.performKeyEquivalent(with:paste))
   print(try await run("""
    await until(()=>draftFiles.length===3&&!chatImports.size)
    verify($$('#chatFiles .chatFile').length===3&&!$('#send').disabled,'picker')
    writeQuestion('请根据这三份材料，补充实验方法和数据来源。')
    return 'File paste, PDF, DOCX, Markdown and file-only send enabled'
   """))
   try await snap("files")
   print(try await run("""
    $$('#chatFiles button')[2].click();$$('#chatFiles button')[1].click()
    verify(draftFiles.length===1&&draftFiles[0].name==='参考笔记.md','remove')
    window.prior=mac.thread
    activateThread()
    verify(!draftFiles.length,'leaked file')
    activateThread(prior)
    await checkpoint()
    return 'Draft isolation'
   """))
   host.store.cleanCommentImages()
   try await load(file)
   print(try await run("""
    verify(draftFiles.length===1,'draft reopen')
    noteEdit({quote:'保留',start:doc.raw.indexOf('保留')});$('#bodyText').value='另一条待处理意见';$('#ok').click()
    writeQuestion('快改写测试');await nativeSend()
    verify(doc.rev===2&&doc.raw.includes('参考内容 298')&&doc.notes.length===1&&!mac.error,'writeback or notes')
    verify(mac.unread.length&&$('.editedText')&&$('.chatEditMark')&&$('.bubble .chatFile'),'green or file bubble')
    return 'Chat edit, transcript, green marks, pending annotations retained'
   """))
   try await snap("green")
   let persisted=try String(contentsOf:file,encoding:.utf8)
   precondition(persisted.contains("参考内容 298"))
   let portable=try lib.export(try await run("return JSON.stringify(doc)") as! String)
   let exported=root.appendingPathComponent("portable.json")
   try Data(portable.utf8).write(to:exported)
   try await load(exported)
   let restoredFile=try await run("return doc.chat[0].files[0]") as! Object
   let value=try String(contentsOf:host.store.chatFiles.source(restoredFile),encoding:.utf8)
   precondition(value=="参考内容 298")
   try await load(file)
   print(try await run("""
    verify(mac.unread.length&&$('.chatEditMark'),'reload')
    await undoBatch(historyStack.at(-1));showTab('talk')
    verify(doc.raw.includes('初稿内容')&&doc.notes.length===1,'undo')
    writeQuestion('快普通提问');await nativeSend()
    verify(doc.rev===1&&!mac.unread.length,'question changed file')
    writeQuestion('慢普通提问');nativeSend()
    await attachFile();$('#send').click()
    verify(mac.inflight.next.files.length===1,'queue')
    $('.messageAction').click()
    verify(draftFiles.length===1&&!mac.inflight.next,'cancel')
    await finish()
    writeQuestion('快模拟失败');await nativeSend()
    verify(draftFiles.length===1&&mac.error,'retry files')
    $('#dismiss').click()
    mac.isolated=true;who=0
    writeQuestion('快改写测试');await nativeSend()
    verify(doc.raw.includes('参考内容 298')&&mac.unread.length&&!mac.error,'local edits')
    await undoBatch(historyStack.at(-1));showTab('talk')
    const nonce='mock',req={raw:'重复重复',nonce}
    let refused=false
    try{localChatResult(req,{text:'<margin-edits-mock>[{"before":"重复","after":"新"}]</margin-edits-mock>'})}catch{refused=true}
    verify(refused,'ambiguous replacement accepted')
    return 'Reopen, undo, no-op, queue cancel, failure recovery, local replacement passed'
   """))
    print(try await run("""
     showTab('talk')
     const stable=doc.raw,version=stamp()
     const task={editChat:true,mode:'question',workspace:'fixture',thread:mac.thread,provider:1,base:structuredClone(doc),
                 version,selected:new Set(),target:new Set(),raw:stable,key:mac.key,nonce:freshID(),question:''}
     const other={...task,nonce:freshID()}
     const editA=stable.replace('初稿内容','甲修改')
     const editB=stable.replace('实验报告','改后的标题')
     await Promise.all([commitChatChanges(task,{revised:editA}),commitChatChanges(other,{revised:editB})])
     verify(doc.raw.includes('甲修改')&&doc.raw.includes('改后的标题')&&doc.notes.length===1,'concurrent merge')
     let overlap=false
     try{await commitChatChanges(task,{revised:stable.replace('初稿内容','乙修改')})}catch{overlap=true}
     verify(overlap&&doc.raw.includes('甲修改')&&!doc.raw.includes('乙修改'),'overlap protection')
     await undoBatch(historyStack.at(-1));await undoBatch(historyStack.at(-1))
     showTab('talk')
     $('.bubble .chatFile button').click()
     verify(draftFiles[0].name==='参考笔记.md','reattach from history')
     return 'Concurrent independent edits merged, conflict blocked, undo and reattachment verified'
    """))
   let finalText=try String(contentsOf:file,encoding:.utf8)
   let files=try fm.contentsOfDirectory(atPath:root.path)
   precondition(finalText==original && !files.contains{$0.hasPrefix(".margin-files-")})
   print("PASS without model calls")
   exit(0)
  }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(4)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+55){exit(5)}
}
#endif
