// Real AppKit clicks in an off-screen WKWebView. Capture the native URL
// request without opening a browser or making a network request.
import Cocoa
import WebKit
@MainActor
final class LinkProbe:NSObject, WKNavigationDelegate,WKScriptMessageHandlerWithReply {
    var web:ReaderView!
    var window:NSWindow!
    var requests:[String]=[]
    let file=URL(fileURLWithPath:CommandLine.arguments[1]).standardizedFileURL
    let target="https://example.org/article"
    func begin(){
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"margin")
        let frame=NSRect(x:0,y:0,width:1230,height:810)
        window=NSWindow(contentRect:frame,styleMask:[.borderless],backing:.buffered,defer:false)
        window.setFrameOrigin(NSPoint(x:-4000,y:-2000))
        web=ReaderView(frame:frame,configuration:config)
        web.navigationDelegate=self
        web.allowsLinkPreview=false
        window.contentView=web
        window.orderBack(nil)
        web.loadFileURL(file,allowingReadAccessTo:file)
        DispatchQueue.main.asyncAfter(deadline:.now()+18){print("timeout");exit(4)}
    }
    func userContentController(_ c:WKUserContentController,didReceive m:WKScriptMessage,replyHandler reply:@escaping (Any?,String?)->Void){
        guard let body=m.body as? [String:Any],let op=body["op"] as? String else{return reply(nil,"unknown")}
        switch op {
        case "url":
            guard m.frameInfo.isMainFrame,m.frameInfo.request.url==file,let u=body["text"] as? String,let url=URL(string:u),["http","https"].contains(url.scheme?.lowercased() ?? ""),url.host != nil,url.user==nil,url.password==nil else{return reply(nil,"invalid url")}
            precondition(u==target,"wrong destination")
            requests.append(u)
            return reply(true,nil)
        case "info":return reply(["available":false,"models":[],"providers":[false,false,false]],nil)
        case "reading":return reply(["theme":"light","outline":false,"terms":true],nil)
        case "sidebarWidth":return reply(0,nil)
        case "ask":print("unexpected ask");exit(12)
        default:return reply(true,nil)
        }
    }
    func webView(_ view:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url==file && action.targetFrame?.isMainFrame==true ? .allow:.cancel)
    }
    func webView(_ view:WKWebView,didFinish:WKNavigation!){
        Task{@MainActor in
            do {
                let value:Any=try await withCheckedThrowingContinuation{done in web.callAsyncJavaScript("""
                  nativeReceive({sample:true,name:'probe.md',writable:false,key:'test'})
                  setDocument(startDocument('probe.md','[可以从中间选取文字的学术文献链接](https://example.org/article)'))
                  window.seen=[]
                  const a=article.querySelector('a.link')
                  a.click()
                  a.dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}))
                  document.addEventListener('click',e=>seen.push([e.target.localName,e.isTrusted,e.metaKey,e.defaultPrevented]))
                  await document.fonts.ready
                  const r=article.querySelector('a.link').getClientRects()[0]
                  return [r.left+25,r.top+r.height/2]
                """,arguments:[:],in:nil,in:.page){done.resume(with:$0)} }
                let pt=value as! [Double]
                let p=web.convert(NSPoint(x:pt[0],y:web.isFlipped ? pt[1]:web.bounds.height-pt[1]),to:nil)
                try await Task.sleep(nanoseconds:100000000)
                precondition(requests.isEmpty,"scripted click")
                for i in 0..<4 {
                    _=try await web.evaluateJavaScript("getSelection().removeAllRanges()")
                    try await Task.sleep(nanoseconds:275000000)
                    let moves:[(NSEvent.EventType,CGFloat)]=[(.leftMouseDown,0)]+(i<2 ? []:[(.leftMouseDragged,15),(.leftMouseDragged,88),(.leftMouseDragged,i==2 ? 140:0)])+[(.leftMouseUp,i==2 ? 140:0)]
                    for (t,dx) in moves {
                        let e=NSEvent.mouseEvent(with:t,location:NSPoint(x:p.x+dx,y:p.y),modifierFlags:i==1 ? [.command]:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:window.windowNumber,context:nil,eventNumber:i+1,clickCount:1,pressure:1)!
                        window.sendEvent(e)
                        try await Task.sleep(nanoseconds:50000000)
                    }
                    try await Task.sleep(nanoseconds:170000000)
                    let selected=try await web.evaluateJavaScript("getSelection().toString()") as? String ?? ""
                    let ok=try await web.evaluateJavaScript("seen.at(-1)[1] && seen.at(-1)[3] && !!article.querySelector('a.webLink[href]')") as? Bool
                    precondition(ok==true && requests.count==min(i+1,2),"unexpected click or missing href, step \(i)")
                    if i==2 {
                        let quote=try await web.evaluateJavaScript("selection?.quote") as? String
                        precondition(!selected.isEmpty && selected==quote,"cannot select or quote link text")
                    }
                    print("PASS",["single click","Command-click","drag selection","drag back to origin"][i],requests.count,"total browser requests")
                }
                exit(0)
            } catch{print((error as NSError).userInfo);exit(3)}
        }
    }
}
@main struct LinkTest {
 @MainActor static func main(){
 let app=NSApplication.shared
 app.setActivationPolicy(.prohibited)
 let test=LinkProbe();test.begin();app.run()
}
}
