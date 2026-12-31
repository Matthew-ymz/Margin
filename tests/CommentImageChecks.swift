import Cocoa
import WebKit
#if MARGIN_TEST
@MainActor func runChecks(_ host:WindowController){
 Task { @MainActor in
  do{
   let root=URL(fileURLWithPath:CommandLine.arguments[2]).resolvingSymlinksInPath()
   precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("photos-"))
   let web=host.web as! ReaderView,board=web.commentBoard
   defer{board.releaseGlobally()}
   @MainActor func run(_ js:String,_ data:Object=[:])async throws->Any{
    try await withCheckedThrowingContinuation{ k in
     web.callAsyncJavaScript(js,arguments:data,in:nil,in:.page){k.resume(with:$0)}
    }
   }
   @MainActor func snap(_ name:String)async throws{
    try await Task.sleep(for:.milliseconds(150))
    let image=try await web.takeSnapshot(configuration:nil)
    let png=NSBitmapImageRep(data:image.tiffRepresentation!)!.representation(using:.png,properties:[:])!
    try png.write(to:root.appendingPathComponent(name+".png"))
   }
   @MainActor func load(_ file:URL)async throws{
    let info=try host.store.open(file)
    _=try await run("nativeReceive(info);while(mac.lookup)await new Promise(r=>setTimeout(r,30));return 1",["info":info])
   }
   let doc=root.appendingPathComponent("测试.md")
   let raw="# 参考图测试\n\n这里是待改原文。\n\n保留这一行。\n\n![原图](plot.png)\n"
   let immutable=Data(raw.utf8)
   try immutable.write(to:doc)
   let png=try await run("""
    const c=document.createElement('canvas')
    c.width=880;c.height=430
    const p=c.getContext('2d')
    p.fillStyle='#eef4ff';p.fillRect(0,0,880,430)
    p.fillStyle='#25436f';p.font='bold 30px sans-serif'
    p.fillText("示例 · 两组曲线",45,55)
    for(let n=0;n<2;n++){
     p.beginPath();p.strokeStyle=n?'#ff7046':'#147c8b';p.lineWidth=6
     for(let x=0;x<780;x++)p.lineTo(50+x,255-(n?60:100)*Math.sin(x/110+n))
     p.stroke()
    }
    return c.toDataURL('image/png').split(',')[1]
   """) as! String
   let picture=Data(base64Encoded:png)!
   try picture.write(to:root.appendingPathComponent("plot.png"))
   try await load(doc)
   print(try await run("""
   noteEdit({start:doc.raw.indexOf('待改原文'),quote:'待改原文'})
   $('#bodyText').value='附图回归测试。请按截图里的配色区分两组曲线。'
   return document.activeElement.id
   """))
   try await Task.sleep(for:.milliseconds(120))
   guard !web.commentToken.isEmpty else{throw MarginError.message("No native paste target")}
   let paste=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:.command,timestamp:0,windowNumber:0,context:nil,characters:"v",charactersIgnoringModifiers:"v",isARepeat:false,keyCode:9)!
   board.clearContents();board.setData(picture,forType:.png)
   guard web.performKeyEquivalent(with:paste) else{throw MarginError.message("Cmd V not handled")}
   print(try await run("""
    for(let i=0;i<100&&!$('.photoShow img')?.naturalWidth;i++)await new Promise(r=>setTimeout(r,30))
    if(!$('.photoShow img')?.naturalWidth)throw Error('Paste failed '+$('.photoStatus').textContent)
    const text=new DataTransfer();text.setData('text/plain','ordinary text')
    if(!$('#bodyText').dispatchEvent(new ClipboardEvent('paste',{clipboardData:text,cancelable:true,bubbles:true})))throw Error('text paste blocked')
    return 'Native Cmd+V, thumbnail and text paste passed'
   """))
   try await snap("composer")
   print(try await run("""
    const strip=()=>$$('.photoEditor .photoShow')
    const c=document.createElement('canvas');c.width=110;c.height=88
    const ctx=c.getContext('2d');ctx.fillStyle='#ce5026';ctx.fillRect(0,0,110,88)
    const blob=await new Promise(r=>c.toBlob(r)),f=new File([blob],'second.png',{type:'image/png'})
    const dt=new DataTransfer();dt.items.add(f)
    $('#bodyText').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,cancelable:true,bubbles:true}))
    for(let i=0;i<100&&strip().length<2;i++)await new Promise(r=>setTimeout(r,25))
    if(strip().length!==2)throw Error('second paste failed')
    await $('.photoEditor').addPhoto(f)
    if(strip().length!==2)throw Error('duplicate')
    strip()[0].click()
    for(let i=0;i<100&&!$('.photoStage img')?.naturalWidth;i++)await new Promise(r=>setTimeout(r,25))
    if($('.photoStage img')?.naturalWidth!==880)throw Error('preview')
    $('.photoClose').click()
    if(!dialog.open||!$('#bodyText').value.includes('附图'))throw Error('lost editor')
    $('#ok').click()
    if(doc.notes[0].attachments.length!==2||!$('.photoBadge'))throw Error('attachments not saved')
    showTab('notes')
    $('[data-edit="1"]').click()
    $('.photoRemove').click();$('#cancel').click()
    if(doc.notes[0].attachments.length!==2)throw Error('cancel lost images')
    noteEdit({start:doc.raw.indexOf('保留'),quote:'保留'})
    await $('.photoEditor').addPhoto(f)
    $('#bodyText').value='不提交的图片';$('#ok').click()
    if(!await checkpoint())throw Error('draft failed')
    return 'DOM paste, duplicate, preview, selection and cancel passed'
   """))
   try await load(doc)
   try await snap("cards")
   let portable=try host.store.commentImages.portable(try await run("return JSON.stringify(doc)") as! String)
   let exported=root.appendingPathComponent("export.margin.json")
   try Data(portable.utf8).write(to:exported)
   let originalIDs=try await run("return doc.notes[0].attachments") as! [String]
   try await load(exported)
   let ids=try await run("return doc.notes[0].attachments") as! [String]
   let copied=try host.store.commentImages.read(ids[0])
   precondition(ids==originalIDs && !copied.isEmpty)
   try await load(doc)
   let unchanged=try Data(contentsOf:doc)
   precondition(immutable==unchanged)
   print(try await run("""
    if(doc.notes.length!==2||doc.notes[0].attachments.length!==2)throw Error('reload')
    if(prepare('question','测试').text.includes('参考图'))throw Error('sent on chat')
    showTab('notes');$('[data-pick="2"]').click()
    const before=stamp()
    if(!prepare('batch').text.includes('参考图 2 张')||prepare('batch').text.includes('不提交'))throw Error('scope')
    $('#batch').click()
    for(let i=0;i<150&&mac.jobs.size;i++)await new Promise(r=>setTimeout(r,35))
    if(mac.error||doc.notes.length!==1||doc.notes[0].id!==2||!doc.raw.includes('助手改文'))throw Error('batch '+mac.error)
    await undoBatch(historyStack.at(-1))
    if(stamp()!==before||doc.notes.length!==2||doc.notes[0].attachments.length!==2)throw Error('undo')
    mac.isolated=true
    for(const i of [0,2]){
     who=i;showTab('notes');mac.skipped.add(2);renderPanel()
     $('#batch').click()
     for(let j=0;j<150&&mac.jobs.size;j++)await new Promise(r=>setTimeout(r,35))
     if(mac.error||!doc.raw.includes('测试改文')||doc.notes.length!==1)throw Error('local image batch '+i+' '+mac.error)
     await undoBatch(historyStack.at(-1))
     if(stamp()!==before)throw Error('local undo')
    }
    mac.isolated=false;showTab('notes')
    $('[data-edit="1"]').click();$('.photoRemove').click();$('#ok').click()
    if(stamp()===before||doc.notes[0].attachments.length!==1)throw Error('edit/remove')
    return 'Draft, JSON, only selected attachments, cleanup, edit and undo passed'
   """))
   let listed=try FileManager.default.contentsOfDirectory(atPath:root.path)
   guard !listed.contains(where:{$0.hasPrefix(".margin-refs-")}) else{throw MarginError.message("temporary files")}
   _=try await run("""
    const im=$('.localimg')
    if(!im)throw Error('missing image')
    im.click();setViewerSelectMode(true)
    openRegionComposer({x:0.25,y:0.15,w:0.35,h:0.35})
    $('#regionBody').value='按参考图调整这一小块'
    return 1
   """)
   let tiff=NSImage(data:picture)!.tiffRepresentation!
   board.clearContents();board.setData(tiff,forType:.tiff)
   print(try await run("""
    $('.photoPaste').click()
    for(let i=0;i<100&&!$('.photoEditor img')?.naturalWidth;i++)await new Promise(r=>setTimeout(r,25))
    if(!$('.photoEditor img')?.naturalWidth)throw Error('TIFF not added')
    return 'TIFF region attachment passed'
   """))
   try await snap("region")
   print(try await run("""
    $('#regionSave').click()
    if(!doc.notes.at(-1).region||!doc.notes.at(-1).attachments?.length)throw Error('lost region image')
    $('#closeD').click()
    if(!await checkpoint())throw Error('checkpoint')
    return 'Region saved'
   """))
   let final=try Data(contentsOf:doc)
   precondition(final==immutable)
   print("PASS: reference images did not alter the original Markdown")
   exit(0)
  }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(4)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+50){exit(5)}
}
#endif
