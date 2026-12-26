#if MARGIN_TEST
import Cocoa
import WebKit
import CryptoKit
@MainActor func runChecks(_ host:WindowController){
 Task { @MainActor in
  do{
   let fm=FileManager.default
   let root=URL(fileURLWithPath:CommandLine.arguments[2])
   precondition(root.path.contains("/.build/") && root.lastPathComponent.hasPrefix("external-"))
   let file=root.appendingPathComponent("文稿.md")
   let drafts=root.appendingPathComponent("Drafts")
   try fm.createDirectory(at:drafts,withIntermediateDirectories:true)
   func hash(_ v:String)->String{SHA256.hash(data:Data(v.utf8)).map{String(format:"%02x",$0)}.joined()}
   @MainActor func run(_ code:String,_ args:Object=[:]) async throws->Any{
    try await withCheckedThrowingContinuation{ cont in
     host.web.callAsyncJavaScript(code,arguments:args,in:nil,in:.page){r in cont.resume(with:r)}
    }
   }
   @MainActor func load()async throws{
    let info=try host.store.open(file)
    _=try await run("nativeReceive(info);while(mac.lookup)await new Promise(r=>setTimeout(r,40));return await checkpoint()",["info":info])
   }
   let initial="# 工作稿\n\n保留一个重点词。\n\n刚才改写的段落。\n\n最后一节。\n"
   try Data(initial.utf8).write(to:file)
   try await load()
   let docID=host.store.id
   let oldJSON=try await run("""
   doc.pins=['约定甲'];doc.chat=[{from:-1,text:'测试问题'},{from:0,text:'测试回答'}]
   mac.threads=[{id:'past',chat:[{from:0,text:'另一轮'}]}]
   mac.reports=[{source:'Codex',rev:1,text:'修改说明'}]
   mac.linked[1]='local-test'
   mac.choices[menuKey(1)]={model:'gpt-6.3-astra',effort:'high'}
   doc.notes=[{id:1,start:doc.raw.indexOf('重点词'),quote:'重点词',body:'需要解释'}];doc.next=2
   mac.unread=[{id:'marker',start:doc.raw.indexOf('改写'),before:'原词',after:'改写'}]
   renderDoc();renderPanel()
   await checkpoint()
   return serialize()
   """) as! String
   let oldURL=drafts.appendingPathComponent(hash(file.path)+"-"+hash(initial)+".json")
   let newURL=drafts.appendingPathComponent(hash(file.path)+".json")
   try Data(oldJSON.utf8).write(to:oldURL)
   try fm.removeItem(at:newURL)
   let second="新增 ✨\n\n"+initial
   try Data(second.utf8).write(to:file,options:.atomic)
   try await load()
   guard host.store.id==docID,fm.fileExists(atPath:newURL.path),fm.fileExists(atPath:oldURL.path) else{throw MarginError.message("migration")}
   let validate="""
   if(doc.chat.length!==2||mac.threads.length!==1||mac.reports.length!==1||mac.linked[1]!=='local-test'||!doc.pins.length||doc.notes.length!==1||mac.unread.length!==1||selectedModel(1).effort!=='high')throw Error('state lost')
   if(!validate(doc)||!doc.raw.startsWith('改写',mac.unread[0].start))throw Error('offset')
   """
   print(try await run(validate+";if(doc.notes[0].start!==doc.raw.indexOf('重点词'))throw Error('note');return 'legacy + offline migration OK'"))
   host.watcher=FileWatcher(url:file){[weak host] in host?.checkFile()}
   host.lastNotice="same"
   @MainActor func expectBanner()async throws{
    _=try await run("""
    for(let i=0;i<55&&!mac.remote;i++)await new Promise(r=>setTimeout(r,50))
    if(!mac.remote||$('#externalBar').hidden)throw Error('watcher did not notify')
    return true
    """)
   }
   var text="新章\n"+second
   try Data(text.utf8).write(to:file,options:.atomic)
   try await expectBanner()
   print(try await run("if(!await syncExternal())throw Error('reload');"+validate+";return 'atomic replacement, banner and reload OK'"))
   text += "\n现场写入\n"
   try Data(text.utf8).write(to:file)
   try await expectBanner()
   print(try await run("""
    sourceBox.value=doc.raw
    changeView(true)
    sourceBox.value=sourceBox.value.replace('最后一节','本地修改')
    sourceBox.dispatchEvent(new Event('input'));commitSource()
    if(!await syncExternal())throw Error('nonoverlap')
    if(!doc.raw.includes('现场写入')||!doc.raw.includes('本地修改'))throw Error('merge')
   """+";"+validate+";return 'in-place save and disjoint merge OK'"))
   let synced=try String(contentsOf:file,encoding:.utf8)
   guard synced==text.replacingOccurrences(of:"最后一节",with:"本地修改") else{throw MarginError.message("missing merged file")}
   let third=synced.replacingOccurrences(of:"本地修改",with:"外部替换")
   try Data(third.utf8).write(to:file,options:.atomic)
   try await expectBanner()
   print(try await run("""
    sourceBox.value=sourceBox.value.replace('本地修改','内部替换')
    sourceBox.dispatchEvent(new Event('input'));commitSource()
    if(await syncExternal()||!dialog.open)throw Error('conflict not detected')
    $('#notNow').click();await checkpoint()
    return 'same-region conflict detected and deferred'
   """))
   guard try String(contentsOf:file,encoding:.utf8)==third else{throw MarginError.message("overwrote concurrent changes")}
   host.watcher?.stop()
   try await load()
   print(try await run("""
   if(!mac.remote||!doc.raw.includes('内部替换'))throw Error('lost unsaved conflict')
   if(!await syncExternal('external'))throw Error('adopt failed')
   if(!doc.raw.includes('外部替换'))throw Error('wrong content')
   """+";"+validate+";return 'conflict retained over restart and resolved OK'"))
   let fourth=third.replacingOccurrences(of:"保留一个重点词。",with:"")
   try Data(fourth.utf8).write(to:file,options:.atomic)
   try await load()
   print(try await run(validate+";if(!doc.notes[0].detached||doc.notes[0].body!=='需要解释')throw Error('orphan');return 'removed passage retained for reattachment'"))
   let backups=try fm.contentsOfDirectory(at:root.appendingPathComponent("Backups"),includingPropertiesForKeys:nil)
   guard backups.contains(where:{(try? String(contentsOf:$0,encoding:.utf8).contains("内部替换"))==true})else{throw MarginError.message("conflict backup lost")}
   print("Backup and stable path verified")
   exit(0)
  }catch{print(error.localizedDescription,(error as NSError).userInfo);exit(2)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+38){exit(3)}
}
#endif
