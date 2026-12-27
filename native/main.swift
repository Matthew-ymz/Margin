import Cocoa
import WebKit
import UniformTypeIdentifiers

@MainActor
final class WindowController:NSObject, WKNavigationDelegate,WKScriptMessageHandlerWithReply {
    weak var group:DocumentWindow?
    weak var window:NSWindow!
    var web:WKWebView!
    weak var owner:ReaderApp?
    var pending:Object?
    var ready=false
    var watcher:FileWatcher?
    var lastNotice=""
    func checkFile(){
        guard ready,store.writable else{return}
        let info=store.external()
        let identity=(info["hash"] as? String) ?? (info["status"] as? String ?? "")
        if lastNotice==identity{return}
        lastNotice=identity
        js("externalSignal(info)",["info":info])
    }
    // Each conversation can make progress independently. Only one job may
    // produce a new version of this tab's file at a time.
    private var jobs:[String:(thread:String,batch:Bool,job:AssistantJob)]=[:]
    func stopAll(){
        for item in jobs.values{item.job.stop()}
    }
    var closing=false
    var exporting=false
    var html:URL!
    #if WINDOW_CHECK
    let store=Documents(root:URL(fileURLWithPath:CommandLine.arguments[2]).appendingPathComponent("Drafts"))
    #elseif MARGIN_TEST
    let store=Documents(root:URL(fileURLWithPath:CommandLine.arguments[2]).appendingPathComponent("Drafts"))
    #else
    let store=Documents()
    #endif
    func start(){
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"margin")
        #if MARGIN_TEST || WINDOW_CHECK
        html=URL(fileURLWithPath:CommandLine.arguments[1]).absoluteURL
        #else
        html=Bundle.main.url(forResource:"Margin",withExtension:"html")!
        #endif
        let frame=NSRect(x:0,y:0,width:1290,height:826)
        let reader=ReaderView(frame:frame,configuration:config)
        reader.onFiles={ [weak self] urls in self?.owner?.openAll(urls,in:self?.group) }
        reader.registerForDraggedTypes([.fileURL])
        web=reader
        web.navigationDelegate=self
        web.allowsLinkPreview=false
        web.allowsMagnification=true
        web.loadFileURL(html,allowingReadAccessTo:html)
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url==html && action.targetFrame?.isMainFrame==true ? .allow:.cancel)
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        ready=true
        #if MARGIN_TEST
        runChecks(self)
        #else
        if let info=pending{pending=nil;js("nativeReceive(info)",["info":info])}
        if let url=store.path,store.writable {
            watcher?.stop();lastNotice="same"
            watcher=FileWatcher(url:url){[weak self] in self?.checkFile()}
            checkFile()
        }
        #endif
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        stopAll();ready=false;pending=try? store.open(store.path)
        webView.loadFileURL(html,allowingReadAccessTo:html)
    }
    func js(_ string:String,_ args:Object=[:]){
        guard ready else{return}
        web.callAsyncJavaScript(string,arguments:args,in:nil,in:.page){ result in
            if case .failure(_)=result {NSSound.beep()}
        }
    }
    func notice(_ text:String){js("toast(message)",["message":text])}
    func canClose() async -> Bool {
        guard ready else{return true}
        let saved:Bool=await withCheckedContinuation { continuation in
            web.callAsyncJavaScript("return await nativeBeforeQuit()",arguments:[:],in:nil,in:.page){ r in
                if case .success(let result)=r {continuation.resume(returning:result as? Bool==true)}
                else {continuation.resume(returning:false)}
            }
        }
        if saved && jobs.isEmpty {return true}
        let alert=NSAlert()
        alert.messageText=store.label
        alert.informativeText = !jobs.isEmpty ? "此标签页正在处理 \(jobs.count) 个任务，关闭会停止接收结果，排队的消息不会发送。" : "关闭将丢失尚未保存的输入。"
        alert.addButton(withTitle:"继续编辑");alert.addButton(withTitle:"仍然关闭")
        return alert.runModal() == .alertSecondButtonReturn
    }
    func dispose(){
        ready=false;watcher?.stop();stopAll()
        web.removeFromSuperview()
        web.configuration.userContentController.removeScriptMessageHandler(forName:"margin",contentWorld:.page)
        web.navigationDelegate=nil
        owner?.windows.removeAll{$0===self}
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,replyHandler reply:@escaping (Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url==html,
              let b=message.body as? Object,let op=b["op"] as? String else {reply(nil,"未知调用");return}
        do {
            let content=b["text"] as? String ?? ""
            let key=b["key"] as? String ?? ""
            let nonce=b["nonce"] as? String ?? ""
            switch op {
            case "info":
                reply(["available":Antigravity.binary != nil,"models":Antigravity.models,"providers":Providers.installed],nil)
            case "url":
                guard let url=URL(string:content),let scheme=url.scheme?.lowercased(),
                      ["https","http"].contains(scheme),url.host != nil,
                      url.user==nil,url.password==nil else {reply(nil,"只支持网页链接。");return}
                reply(NSWorkspace.shared.open(url),nil)
            case "reading":
                let prefs=UserDefaults.standard
                if let theme=b["theme"] as? String,["system","light","dark","paper"].contains(theme){
                    prefs.set(theme,forKey:"readingTheme")
                }
                if let toc=b["outline"] as? Bool{prefs.set(toc,forKey:"readingOutline")}
                if let terms=b["terms"] as? Bool{prefs.set(terms,forKey:"showTerms")}
                reply(["terms":prefs.object(forKey:"showTerms") as? Bool ?? true,"theme":prefs.string(forKey:"readingTheme") ?? "system",
                       "outline":prefs.bool(forKey:"readingOutline")],nil)
            case "models":
                guard key==store.key,let agent=b["agent"] as? String else {reply(nil,"请重新打开模型菜单。");return}
                let path=store.path,selector=b["workspace"] as? String ?? ""
                DispatchQueue.global(qos:.userInitiated).async{
                    let r=Result{try AssistantJob().models(agent:agent,file:path,selector:selector)}
                    DispatchQueue.main.async{
                        switch r{
                        case .success(let values):reply(values,nil)
                        case .failure(let error):reply(nil,error.localizedDescription)
                        }
                    }
                }
            case "confirmMember":
                guard key==store.key,let path=store.path,let expected=b["workspace"] as? String else{
                    throw MarginError.message("文档已变化，请重新检测。")
                }
                DispatchQueue.global(qos:.userInitiated).async {
                    let result=Result{try AssistantJob().resolve(path).info}
                    DispatchQueue.main.async { [self] in
                        guard key==store.key,case .success(var info)=result,info["selector"] as? String==expected,
                              info["member"] as? Bool==true else{reply(nil,"项目已变化，请重新检测。");return}
                        UserDefaults.standard.set(true,forKey:"confirmedMember.v1."+expected)
                        info["confirm"]=false
                        reply(info,nil)
                    }
                }
            case "project":
                guard key==store.key,let path=store.path else {reply(["name":"","unmanaged":true],nil);return}
                DispatchQueue.global(qos:.userInitiated).async {
                    let info:Object
                    do { info=try AssistantJob().resolve(path).info }
                    catch WorkspaceMatch.Missing.unmanaged { info=["name":"","unmanaged":true] }
                    catch { info=["name":"","error":error.localizedDescription] }
                    DispatchQueue.main.async { reply(info,nil) }
                }
            case "open","sample":
                reply(true,nil)
                DispatchQueue.main.async { [weak self] in if op=="open" {self?.group?.chooseFile()}else{self?.owner?.open(nil,in:self?.group)} }
            case "history":
                reply(owner?.history() ?? [],nil)
            case "recent","reveal":
                guard let url=owner?.recentURLs.first(where:{$0.path==content}) else {reply(nil,"该路径已从历史记录移除。");return}
                reply(true,nil)
                if op=="recent"{owner?.open(url,in:group)}
                else{NSWorkspace.shared.activateFileViewerSelecting([url])}
            case "disk":
                guard key==store.key else {reply(nil,"文档已切换。");return}
                reply(store.external(),nil)
            case "adopt":
                try store.adopt(content,token:key,preserve:b["preserve"] as? String)
                lastNotice="same";reply(true,nil)
            case "draft":
                try store.checkpoint(content,token:key)
                reply(true,nil)
            case "autosave":
                guard let state=b["state"] as? String,let rev=b["revision"] as? Int else{
                    throw MarginError.message("缺少审阅记录。")
                }
                try store.autosave(content,state:state,revision:rev,token:key)
                reply(true,nil)
            case "image":
                guard store.key==key,store.writable,let url=store.path else{reply("",nil);return}
                DispatchQueue.global(qos:.userInitiated).async {
                    let data=Documents.loadImage(content,relativeTo:url) ?? ""
                    DispatchQueue.main.async { reply(data,nil) }
                }
            case "copyImage":
                guard store.key==key else{reply(false,nil);return}
                let fallback=b["dataUrl"] as? String ?? ""
                reply(store.copyImage(content,fallbackDataURL:fallback),nil)
            case "imageHash":
                guard store.key==key,let paths=b["paths"] as? [String] else{reply([:],nil);return}
                if b["backup"] as? Bool==true {store.backupImages(paths)}
                reply(store.imageHashes(paths),nil)
            case "regionRef":
                guard store.key==key else{reply("",nil);return}
                reply(store.writeRegionRef(content) ?? "",nil)
            case "cleanRegionRef":
                guard store.key==key,let paths=b["paths"] as? [String] else{reply(true,nil);return}
                store.cleanRegionRefs(paths)
                reply(true,nil)
            case "save","commit":
                guard !jobs.values.contains(where:{$0.batch}) else {throw MarginError.message("正在处理批注，请稍后再写入改文。")}
                try store.replace(content,token:key,backup:op=="commit")
                reply(true,nil)
            case "pdf":
                reply(true,nil)
                DispatchQueue.main.async{[weak self] in self?.exportPDF()}
            case "export":
                let picker=NSSavePanel()
                picker.nameFieldStringValue=URL(fileURLWithPath:b["name"] as? String ?? "Margin.md").lastPathComponent
                picker.canCreateDirectories=true
                picker.beginSheetModal(for:window){ [self] code in
                    guard code == .OK,let url=picker.url else {reply(false,nil);return}
                    guard url.resolvingSymlinksInPath() != store.path,owner?.windows.contains(where:{$0.store.path==url.resolvingSymlinksInPath()}) != true else {reply(nil,"请用另一个文件名导出副本。");return}
                    do {try Data(content.utf8).write(to:url,options:.atomic);reply(true,nil)}
                    catch {reply(nil,error.localizedDescription)}
                }
            case "cancel":
                if key==store.key {jobs[nonce]?.job.stop()}
                reply(true,nil)
            case "running":
                reply(key==store.key && jobs[nonce]?.job.isRunning==true,nil)
            case "ask":
                guard key==store.key,UUID(uuidString:nonce) != nil,jobs[nonce]==nil,
                      let thread=b["thread"] as? String,UUID(uuidString:thread) != nil,
                      let model=b["model"] as? String else {throw MarginError.message("当前任务或文档已变化。")}
                let batch=b["batch"] as? Bool ?? false
                let markdown=b["markdown"] as? String ?? ""
                guard !jobs.values.contains(where:{$0.thread==thread || (batch && $0.batch)}) else {
                    throw MarginError.message("该会话或批注任务仍在处理中。")
                }
                let job=AssistantJob()
                jobs[nonce]=(thread,batch,job)
                job.progress = { [weak self] label in
                    DispatchQueue.main.async { [weak self] in
                        self?.js("reportProgress(nonce,label)",["nonce":nonce,"label":label])
                    }
                }
                let path=store.path, links=store.root.deletingLastPathComponent().appendingPathComponent("Sessions")
                let agent=b["agent"] as? String ?? "antigravity"
                let effort=b["effort"] as? String ?? ""
                let workspace=b["workspace"] as? String ?? ""
                DispatchQueue.global(qos:.userInitiated).async {
                    let result=Result {try job.run(content,agent:agent,model:model,batch:batch,file:path,selector:workspace,thread:thread,links:links,markdown:markdown,effort:effort){
                        DispatchQueue.main.async { [self] in
                            notice("连接检查中断，尚未生成。正在重试一次…")
                            #if MARGIN_TEST
                            print("retry eligibility EOF before generation")
                            #endif
                        }
                    }}
                    DispatchQueue.main.async { [self] in
                        jobs.removeValue(forKey:nonce)
                        switch result {
                        case .success(let v):reply(v,nil)
                        case .failure(let e):reply(nil,e.localizedDescription)
                        }
                    }
                }
            default:reply(nil,"不支持的操作")
            }
        }catch {reply(nil,error.localizedDescription)}
    }
}
signal(SIGPIPE,SIG_IGN)
MainActor.assumeIsolated {
    let app=NSApplication.shared
    #if MARGIN_TEST
    app.setActivationPolicy(.prohibited)
    #else
    app.setActivationPolicy(.regular)
    #endif
    let controller=ReaderApp()
    app.delegate=controller
    withExtendedLifetime(controller){app.run()}
}
