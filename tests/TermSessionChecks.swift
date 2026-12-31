#if MARGIN_TEST
import Cocoa
import WebKit
@MainActor func runChecks(_ host:WindowController){
 Task { @MainActor in
  do {
   let root=URL(fileURLWithPath:CommandLine.arguments[2]).resolvingSymlinksInPath()
   precondition(root.path.contains("/.build/term-session-") && Providers.orca.path==root.appendingPathComponent("mock").path)
   @MainActor func run(_ js:String,_ args:Object=[:])async throws->Any{
    try await withCheckedThrowingContinuation{ k in
     host.web.callAsyncJavaScript(js,arguments:args,in:nil,in:.page){ k.resume(with:$0)}
    }
   }
   let file=root.appendingPathComponent("note.md"),original=Data("取一段观测窗。".utf8)
   try original.write(to:file)
   func mode(_ s:String)throws{try Data(s.utf8).write(to:root.appendingPathComponent("mode"))}
   func count(_ s:String)->Int{(try? Data(contentsOf:root.appendingPathComponent(s)).count) ?? 0}
   try mode("first")
   _=try await run("""
   nativeReceive(info)
   while(mac.lookup)await new Promise(r=>setTimeout(r,25))
   if(!activeProject())throw Error('test project')
   who=1;renderPanel()
   window.chatThread=mac.thread
   window.queryTerm=async()=>{
    const name='观测窗'
    lookupSelection({quote:name,start:doc.raw.indexOf(name)},{left:80,right:180,top:120,bottom:145})
    await extractTerms(termCard.entry)
    return !!termCard?.entry.unsaved&&termCard.entry.explanation==='选取信号的一段时间。'
   }
   if(!await queryTerm())throw Error('first '+$('#toast').textContent)
   $('#keepTerm').click()
   return 1
   """,["info":try host.store.open(file)])
   precondition(count("launches")==1 && count("sends")==1)
   for (state,launches,sends) in [("reuse",1,2),("closed",2,3),("reuse",2,4),("unknown",3,5)]{
    try mode(state)
    let ok=try await run("return await queryTerm()")
    precondition(ok as? Bool==true && count("launches")==launches && count("sends")==sends,state)
    print("OK",state,launches,sends)
   }
   for state in ["moved","other-agent","working","blocked","malformed","wrong-id","disconnected","normal","receipt"]{
    try mode(state)
    let blocked=try await run("""
    if(mode!=='normal')return !await queryTerm()
    try{
     await bridge('ask',{agent:'codex',thread:termBook.lookupThread,nonce:freshID(),workspace:activeProject().selector,
      model:'',markdown:doc.raw,text:'普通对话',batch:false})
    }catch(e){return issue(e).includes('已关闭')}
    return false
    """,["mode":state])
    precondition(blocked as? Bool==true && count("launches")==3 && count("sends")==((state=="receipt") ? 6:5),state)
    print("Blocked without replay:",state)
   }
   try mode("closed")
   print(try await run("""
   clearTip();await extractTerms()
   if(!termBook.thread||termBook.thread===termBook.lookupThread||termBook.ai.length!==1||termBook.manual.length!==1||window.chatThread!==mac.thread||doc.chat.length||doc.raw!=='取一段观测窗。')throw Error('isolation')
   return 'Collection preserved and full extraction restored'
   """))
   let end=try Data(contentsOf:file)
   precondition(original==end && count("launches")==4 && count("sends")==7)
   exit(0)
  } catch{print((error as NSError).userInfo);exit(1)}
 }
 DispatchQueue.main.asyncAfter(deadline:.now()+100){exit(2)}
}
#endif
