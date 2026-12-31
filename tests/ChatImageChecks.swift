import Cocoa
import WebKit
#if MARGIN_TEST
@MainActor func runChecks(_ host:WindowController){
 Task { @MainActor in
  do{
    let root=URL(fileURLWithPath:CommandLine.arguments[2]).resolvingSymlinksInPath()
    precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("chat-ui-"))
    let web=host.web as! ReaderView, board=web.commentBoard
    defer{board.releaseGlobally()}
    let file=root.appendingPathComponent("扩散实验.md")
    let original=Data(("""
    # 两条曲线为什么会分开？

    > 同一时刻的差值和曲线的斜率描述了不同的变化。

    先看一段很短的时间。两个节点从相同的读数出发，最初几次测量几乎重合。再把观察时间拉长，橙色曲线继续上升，绿色曲线逐渐变平。

    ## 先看起点

    我们把两组记录放到同一条时间轴上，记下最早的几次观测。需要区分的是，两组从哪里出发，以及它们在最初一段时间里上升得有多快。

    ## 再看平台

    如果要比较最终到达的位置，可以先估计两条曲线各自的平台高度。若要比较接近平台的快慢，可以把每组的变化量除以它自己的总变化量。

    ## 实验记录

    """+String(repeating:"\n\n比较两组曲线在同一时间点的差异。",count:24)+"\n\n这里是待改原文。\n").utf8)
    try original.write(to:file)
    @MainActor func run(_ js:String,_ args:Object=[:])async throws->Any{
        try await withCheckedThrowingContinuation{ k in
            web.callAsyncJavaScript(js,arguments:args,in:nil,in:.page){k.resume(with:$0)}
        }
    }
    @MainActor func load(_ f:URL)async throws{
        _=try await run("nativeReceive(info);while(mac.lookup)await new Promise(r=>setTimeout(r,20));return 1",["info":try host.store.open(f)])
    }
    @MainActor func snap(_ name:String)async throws{
        try await Task.sleep(for:.milliseconds(170))
        let im=try await web.takeSnapshot(configuration:nil)
        let bytes=NSBitmapImageRep(data:im.tiffRepresentation!)!.representation(using:.png,properties:[:])!
        try bytes.write(to:root.appendingPathComponent(name+".png"))
    }
    try await load(file)
    let png=try await run("""
        window.expectChat=(v,s)=>{if(!v)throw Error(s+' '+mac.error)}
        window.untilChat=async f=>{for(let i=0;i<180;i++){if(f())return;await new Promise(r=>setTimeout(r,30))}throw Error('timeout '+mac.error)}
        window.writeChat=t=>{$('#prompt').value=t;$('#prompt').dispatchEvent(new Event('input'))}
        window.chatFile=async color=>{
         const c=document.createElement('canvas'),ctx=c.getContext('2d');c.width=600;c.height=370
         ctx.fillStyle='white';ctx.fillRect(0,0,600,370)
         ctx.fillStyle='#263b5e';ctx.font='bold 26px sans-serif';ctx.fillText('A    两组观测',34,48)
         ctx.strokeStyle='#a4b5c9';ctx.lineWidth=2
         ctx.beginPath();ctx.moveTo(40,85);ctx.lineTo(40,325);ctx.lineTo(555,325);ctx.stroke()
         for(let i=0;i<2;i++){
          ctx.beginPath();ctx.lineWidth=5;ctx.strokeStyle=i?color:'#009388'
          for(let x=0;x<506;x++)ctx.lineTo(44+x,300-(i?205:145)*(1-Math.exp(-x/(i?155:92))));ctx.stroke()
         }
         return new File([await new Promise(r=>c.toBlob(r))],'示例.png',{type:'image/png'})
        }
        window.addChat=async color=>$('#prompt').addPhoto(await chatFile(color))
        window.dragTo=w=>{
         const from=divider.getBoundingClientRect().left+5, to=from+sidebar.offsetWidth-w
         for(const [type,x] of [['pointerdown',from],['pointermove',to],['pointerup',to]]){
          divider.dispatchEvent(new PointerEvent(type,{pointerId:90,clientX:x,button:0,bubbles:true,cancelable:true}))
         }
        }
        window.chatOrig=mac.thread
        $('#prompt').focus()
        return (await readCommentFile(await chatFile('#ec763f'))).split(',')[1]
    """) as! String
    try await Task.sleep(for:.milliseconds(150))
    guard !web.commentToken.isEmpty else{throw MarginError.message("No focused composer")}
    let key=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:.command,timestamp:0,windowNumber:0,context:nil,characters:"v",charactersIgnoringModifiers:"v",isARepeat:false,keyCode:9)!
    board.clearContents();board.setData(Data(base64Encoded:png)!,forType:.png)
    guard web.performKeyEquivalent(with:key) else{throw MarginError.message("Cmd+V not handled")}
    print(try await run("""
        await untilChat(()=>draftImages.length===1&&$('#chatImages img')?.naturalWidth)
        expectChat(!$('#send').disabled,'image-only blocked')
        window.chatID=draftImages[0]
        writeChat('这两条曲线为何在起点接近，随后逐渐分开？')
        const input=$('#prompt')
        input.setSelectionRange(3,4);paper.scrollTop=320
        dragTo(506)
        await untilChat(()=>sidebar.offsetWidth===506)
        expectChat($('#prompt')===input&&input.selectionStart===3&&$('#chatImages img')&&paper.scrollTop>0,'resize lost draft')
        expectChat(await bridge('sidebarWidth')===506,'preference did not persist')
        return 'Native Cmd+V, draft, drag and saved width passed'
    """))
    _=try await run("readingLock=null;paper.scrollTop=0;return 1")
    try await snap("composer")
    print(try await run("""
        $('#send').click()
        expectChat(mac.inflight?.chatImages[0]===chatID&&!draftImages.length&&$('.bubble img'),'send')
        const f=await chatFile('#4499dd'),drop=new Event('drop',{cancelable:true,bubbles:true})
        Object.defineProperty(drop,'dataTransfer',{value:{files:[f]}})
        $('#prompt').dispatchEvent(drop)
        await untilChat(()=>draftImages.length===1)
        const queued=draftImages[0]
        expectChat(queued!==chatID,'same file')
        $('#send').click()
        expectChat(mac.inflight?.next?.chatImages[0]===queued,'queue did not capture image')
        $('.messageAction').click()
        expectChat(draftImages[0]===queued&&!mac.inflight.next,'cancel lost image')
        $('#send').click()
        await untilChat(()=>!mac.jobs.size)
        expectChat(doc.chat.length===4&&doc.chat[2].attachments[0]===queued&&doc.chat[0].attachments[0]===chatID&&!doc.chat[2].text,'queue order')
        expectChat(!mac.error&&doc.chat[1].text.includes('本轮聊天图片'),'missing reference')
        $('.bubble .photoShow').click();await untilChat(()=>$('.photoStage img')?.naturalWidth)
        $('.photoClose').click()
        return 'Drag, image-only queue, cancel, replay and preview passed'
    """))
    print(try await run("""
        await addChat('#117733')
        writeChat('快模拟失败')
        const id=draftImages[0];$('#send').click();await untilChat(()=>!mac.jobs.size)
        expectChat(draft==='快模拟失败'&&draftImages[0]===id&&mac.error,'restore on failure')
        $('#dismiss').click();$('.composer .photoRemove').click();writeChat('')
        const incoming=$('#prompt').addPhoto(await chatFile('#f1d830'))
        activateThread()
        await incoming
        expectChat(!draftImages.length&&mac.threads[0].draftImages.length===1,'in-flight switch')
        window.altThread=mac.thread
        await addChat('#a331bd');window.alternateID=draftImages[0]
        activateThread(chatOrig)
        expectChat(draftImages[0]!==alternateID&&draftImages.length===1,'thread contamination')
        writeChat('只在聊天里')
        noteEdit({quote:'待改原文',start:doc.raw.indexOf('待改原文')});$('#bodyText').value='仅批注测试';$('#ok').click()
        $('#batch').click();await untilChat(()=>!mac.jobs.size)
        expectChat(!mac.error&&draft==='只在聊天里'&&draftImages.length===1&&doc.notes.length===0,'batch leaked')
        await undoBatch(historyStack.at(-1));showTab('talk')
        expectChat(await checkpoint(),'checkpoint')
        return 'Failure recovery, image-only archived draft, switching during import, batch isolation passed'
    """))
    host.store.cleanCommentImages()
    try await load(file)
    print(try await run("""
        expectChat(draft==='只在聊天里'&&draftImages.length===1&&doc.chat.length===4,'load state')
        await untilChat(()=>$$('.bubble img').length===2&&$$('.bubble img').every(i=>i.naturalWidth>0))
        activateThread(altThread)
        await untilChat(()=>$('#chatImages img')?.naturalWidth)
        expectChat(draftImages[0]===alternateID,'archived draft image lost')
        activateThread(chatOrig)
        mac.isolated=true;who=0;renderPanel();pickConfig('','')
        for(const color of ['#117722','#227733','#337744','#447755'])await addChat(color)
        const ids=draftImages.slice()
        expectChat(ids.length===5,'five pictures')
        writeChat('采纳这些建议');$('#send').click()
        expectChat(mac.inflight?.provider===0&&mac.inflight?.model===''&&!draftImages.length,'Antigravity CLI default')
        await untilChat(()=>!mac.jobs.size)
        expectChat(!mac.error&&doc.chat.at(-1).from===0&&doc.chat.at(-1).text.includes('随附图片 5')&&doc.chat.at(-2).attachments.join()===ids.join(),'five-picture send')
        for(const i of [1,2]){
         who=i;renderPanel();await addChat('#556688');writeChat('')
         $('#send').click();await untilChat(()=>!mac.jobs.size)
         const last=doc.chat.at(-1)
         expectChat(!mac.error&&last.from===i&&last.text.trim().endsWith('随附图片 1')&&doc.chat.at(-2).attachments.length===1,'image only '+agents[i])
        }
        who=0;renderPanel();await addChat('#a331dd');writeChat('快模拟失败')
        const keep=draftImages[0]
        $('#send').click();await untilChat(()=>!mac.jobs.size)
        expectChat(mac.error&&draft==='快模拟失败'&&draftImages[0]===keep,'local error discarded draft')
        $('#dismiss').click();$('.composer .photoRemove').click();writeChat('')
        mac.isolated=false;renderPanel()
        return 'Message and draft restore and standalone channels passed'
    """))
    let portable=try host.store.commentImages.portable(try await run("return JSON.stringify(doc)") as! String)
    let record=root.appendingPathComponent("review.json")
    try Data(portable.utf8).write(to:record)
    try await load(record)
    print(try await run("""
        await untilChat(()=>$$('.bubble img').length===9&&$$('.bubble img').every(i=>i.naturalWidth))
        divider.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft'}))
        expectChat(sidebar.offsetWidth===522,'keyboard')
        divider.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))
        expectChat(!preferredWidth&&await bridge('sidebarWidth')===0,'reset')
        side(false);expectChat(!divider.getClientRects().length,'divider when closed');side(true)
        dragTo(675);return 'JSON image roundtrip, keyboard, double-click and collapse passed'
    """))
    web.frame=NSRect(x:0,y:0,width:840,height:530)
    try await Task.sleep(for:.milliseconds(250))
    print(try await run("""
        toggleTOC(true,false);fitSidebar();dragTo(290)
        const fits=el=>el.scrollWidth<=el.clientWidth+2
        for(const el of [$('#tabs'),$('#bar'),$('.composer'),$('#panel'),$('#work')])expectChat(fits(el),'overflow '+el.id+' '+el.scrollWidth+' vs '+el.clientWidth)
        expectChat(sidebar.offsetWidth===300,'minimum')
        dragTo(800)
        expectChat($('#reader').offsetWidth>=tocBox.offsetWidth+345,'minimum reader')
        $('#toast').hidden=true;return '840px width bounds, controls and outline passed'
    """))
    try await snap("narrow")
    _=try await run("rememberSidebar(0);return 1")
    let unchanged=try Data(contentsOf:file)
    precondition(unchanged==original)
    let files=try FileManager.default.contentsOfDirectory(atPath:root.path)
    precondition(!files.contains{$0.hasPrefix(".margin-refs-")})
    print("PASS. No actual provider was called.")
    exit(0)
  }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(4)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+65){exit(5)}
}
#endif
