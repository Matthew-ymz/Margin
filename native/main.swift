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
    var pendingFragment=""
    private var droppedDocuments=[String:[URL]]()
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
        reader.pasteScreenshot={ [weak self] token in
            self?.js("pasteCommentImage(token)",["token":token])
        }
        reader.onChatDrop={ [weak self] urls,token in
            guard let self else{return}
            let id=UUID().uuidString
            self.droppedDocuments[id]=urls
            self.js("acceptChatDrop(token,id)",["token":token,"id":id])
            DispatchQueue.main.asyncAfter(deadline:.now()+30){[weak self] in self?.droppedDocuments.removeValue(forKey:id)}
        }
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
        if let info=pending{
            let fragment=pendingFragment
            pending=nil;pendingFragment=""
            js("nativeReceive(info);if(fragment)goToNoteFragment(fragment)",["info":info,"fragment":fragment])
        }
        watchDocument()
        #endif
    }
    private func watchDocument(){
        if let url=store.path,store.writable {
            watcher?.stop();lastNotice="same"
            watcher=FileWatcher(url:url){[weak self] in self?.checkFile()}
            checkFile()
        }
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
        ready=false;watcher?.stop();stopAll();store.cleanCommentImages()
        web.removeFromSuperview()
        web.configuration.userContentController.removeScriptMessageHandler(forName:"margin",contentWorld:.page)
        web.navigationDelegate=nil
        owner?.windows.removeAll{$0===self}
    }
    private func evaluateLinkTask(_ code:String,_ args:Object=[:])async throws->Any{
        try await withCheckedThrowingContinuation{ continuation in
            web.callAsyncJavaScript(code,arguments:args,in:nil,in:.page){continuation.resume(with:$0)}
        }
    }

    // Only lock tabs that actually refer to the old file. Late writes use the
    // normal disk checks. On failure, resume each editor at its original URL.
    private func renameWithLinks(_ name:String,token:String,state:String)async throws->Object{
        guard let old=store.path,let owner,!owner.renaming else{throw MarginError.message("请等上一份文稿改名完成。")}
        owner.renaming=true
        var locked=[WindowController]()
        defer{
            owner.renaming=false
            for peer in locked{peer.js("finishLinkUpdate(null)")}
        }
        func others()->[URL]{owner.windows.filter{$0 !== self}.compactMap{$0.store.path}}
        let new=try store.renameDestination(name,token:token,otherTabs:others())
        if new.path==old.path{return ["key":store.key,"name":store.label]}
        let folder=old.deletingLastPathComponent(),root=WorkspaceMatch.gitRoot(folder) ?? folder
        var drafts=[URL:String]()
        for peer in owner.windows where peer !== self && peer.ready {
            guard let url=peer.store.path,NoteLink.isNote(url),WorkspaceMatch.contains(url,root) else{continue}
            if let text=try await peer.evaluateLinkTask("return doc && doc.raw!==mac.raw ? doc.raw : null") as? String{drafts[url]=text}
        }
        let plan=try await NoteIndex.shared.plan(from:old,to:new,drafts:drafts)
        for item in plan.changes{
            guard let peer=owner.windows.first(where:{$0.store.path==item.file}) else{continue}
            guard peer.ready,!peer.closing,peer.jobs.isEmpty,!peer.exporting,
                  try await peer.evaluateLinkTask("return await prepareLinkUpdate(expected)",["expected":item.original]) as? Bool==true else{
                throw MarginError.message("「"+item.file.lastPathComponent+"」正在编辑或有未同步改动，请稍后重试。")
            }
            locked.append(peer)
        }
        guard ready,!closing,store.key==token,jobs.isEmpty,owner.windows.contains(where:{$0===self}) else{
            throw MarginError.message("文稿状态有变化，请重试。")
        }
        for peer in owner.windows where plan.changes.contains(where:{$0.file==peer.store.path}){
            guard locked.contains(where:{$0===peer}),peer.ready,!peer.closing,peer.jobs.isEmpty else{
                throw MarginError.message("引用文稿状态有变化，请重试。")
            }
        }
        _=try LinkedDocument.apply(plan.changes,root:store.root,from:old,to:new){
            try store.rename(name,token:token,state:state,otherTabs:others())
        }
        NoteIndex.shared.invalidate(plan.changes.map{$0.file}+[old,new])
        watchDocument()
        for peer in locked{
            if let path=peer.store.path,let info=try? peer.store.open(path){
                peer.js("finishLinkUpdate(info)",["info":info])
                peer.watchDocument()
            }else{
                peer.js("finishLinkUpdate(null)")
                peer.notice("链接已在磁盘更新，请重新打开文稿。")
            }
        }
        locked.removeAll()
        owner.renamed(self,from:old)
        return ["key":store.key,"name":store.label,"links":plan.count,"files":plan.changes.count,"limited":plan.limited]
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
            case "sidebarWidth":
                #if MARGIN_TEST || WINDOW_CHECK
                let prefs=UserDefaults(suiteName:"local.margin.test.sidebar")!
                #else
                let prefs=UserDefaults.standard
                #endif
                let name="sidebarWidth.v1"
                if let width=b["width"] as? Int,(0...20000).contains(width){
                    if width==0{prefs.removeObject(forKey:name)}else{prefs.set(width,forKey:name)}
                    for tab in owner?.windows ?? [] where tab !== self && tab.ready{
                        tab.js("applySidebarWidth(width)",["width":width])
                    }
                }
                reply(prefs.integer(forKey:name),nil)
            case "reading":
                let prefs=UserDefaults.standard
                if let theme=b["theme"] as? String,["system","light","dark","paper"].contains(theme){
                    prefs.set(theme,forKey:"readingTheme")
                }
                if let toc=b["outline"] as? Bool{prefs.set(toc,forKey:"readingOutline")}
                if let terms=b["terms"] as? Bool{prefs.set(terms,forKey:"showTerms")}
                if let collapse=b["collapseAppendices"] as? Bool {
                    prefs.set(collapse,forKey:"collapseAppendices")
                    for tab in owner?.windows ?? [] where tab !== self && tab.ready {
                        tab.js("applyAppendixDefault(collapse)",["collapse":collapse])
                    }
                }
                reply(["terms":prefs.object(forKey:"showTerms") as? Bool ?? true,"theme":prefs.string(forKey:"readingTheme") ?? "system",
                       "collapseAppendices":prefs.object(forKey:"collapseAppendices") as? Bool ?? true,
                       "outline":prefs.bool(forKey:"readingOutline")],nil)
            case "skills":
                guard key==store.key else{throw MarginError.message("文稿已切换。")}
                DispatchQueue.global(qos:.userInitiated).async{
                    let list=SkillLibrary.current.catalog().map{$0.row}
                    DispatchQueue.main.async{reply(list,nil)}
                }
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
            case "noteIndex":
                guard key==store.key,let path=store.path,NoteLink.isNote(path) else{reply(nil,"请打开 Markdown 笔记。");return}
                let open=owner?.windows.compactMap{$0.store.path} ?? []
                NoteIndex.shared.load(file:path,raw:content,open:open){ info in reply(info,nil) }
            case "noteOpen","noteCopy":
                guard key==store.key,let path=store.path,let owner,
                      let target=NoteLink(content,from:path) else{reply(nil,"只能打开本机的 Markdown 笔记。");return}
                guard FileManager.default.fileExists(atPath:target.url.path) else{
                    reply(nil,"找不到笔记「"+target.url.lastPathComponent+"」，请检查文件名和路径。");return
                }
                if op=="noteCopy" {
                    let reference=target.reference(b["title"] as? String ?? "",from:path)
                    let pasteboard=NSPasteboard.general
                    pasteboard.clearContents()
                    reply(pasteboard.setString(reference,forType:.string),nil)
                }else{
                    try owner.openReader(target.url,in:group,fragment:target.fragment)
                    reply(true,nil)
                }
            case "open","sample":
                reply(true,nil)
                DispatchQueue.main.async { [weak self] in if op=="open" {self?.group?.chooseFile()}else{self?.owner?.open(nil,in:self?.group)} }
            case "beginRename":
                guard key==store.key,group?.selected===self else{throw MarginError.message("文档已切换。")}
                group?.strip.beginRename(self)
                reply(true,nil)
            case "rename":
                guard key==store.key,let state=b["state"] as? String,!closing else{
                    throw MarginError.message("文档已切换或正在关闭。")
                }
                guard jobs.isEmpty,!exporting else{throw MarginError.message("请等当前任务结束后再重命名。")}
                Task { @MainActor in
                    do{reply(try await renameWithLinks(content,token:key,state:state),nil)}
                    catch{reply(nil,error.localizedDescription)}
                }
            case "history":
                reply(owner?.history() ?? [],nil)
            case "recent","reveal":
                guard let url=owner?.recentURLs.first(where:{$0.path==content}) else {reply(nil,"该路径已从历史记录移除。");return}
                reply(true,nil)
                if op=="recent"{owner?.open(url,in:group)}
                else{NSWorkspace.shared.activateFileViewerSelecting([url])}
            case "recoveryList","recoveryReveal","recoveryRead","recoveryDone":
                guard key==store.key,let path=store.path else{throw MarginError.message("文档已切换。")}
                let root=store.root.deletingLastPathComponent()
                if op=="recoveryList" {
                    let outstanding=PendingRevision.list(path,root).filter { item in
                        // The process may have exited after publishing the review,
                        // but before acknowledging the original request.
                        guard jobs.isEmpty,let batch=item.selection.batchID,item.resultHash != nil else{return true}
                        do{try store.verifyReviewSaved(batchID:batch);try item.acknowledge(root);return false}
                        catch{return true}
                    }
                    reply(outstanding.map{$0.info},nil);return
                }
                let item=try PendingRevision.find(content,file:path,root:root)
                if op=="recoveryReveal"{NSWorkspace.shared.activateFileViewerSelecting([item.url]);reply(true,nil);return}
                guard !jobs.values.contains(where:{$0.batch}) else{throw MarginError.message("请等待当前批注任务结束。")}
                if op=="recoveryDone"{
                    try store.verifyReviewSaved(batchID:item.selection.batchID)
                    try item.acknowledge(root)
                    reply(true,nil);return
                }
                guard item.thread==b["thread"] as? String,item.binding==b["workspace"] as? String,
                      item.selection.version==b["version"] as? String,let markdown=b["markdown"] as? String else{
                    throw MarginError.message("会话、项目或文稿版本已变化，请打开工作稿对照。")
                }
                DispatchQueue.global(qos:.userInitiated).async {
                    let result=Result{try AssistantJob().recover(item,file:path,root:root,markdown:markdown)}
                    DispatchQueue.main.async{
                        switch result{
                        case .success(let value):reply(value,nil)
                        case .failure(let e):reply(nil,e.localizedDescription)
                        }
                    }
                }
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
            case "chatBox":
                guard key==store.key,let reader=web as? ReaderView else{reply(false,nil);return}
                reader.chatToken=content
                reader.chatBox=CGRect(x:b["x"] as? Double ?? 0,y:b["y"] as? Double ?? 0,width:b["w"] as? Double ?? 0,height:b["h"] as? Double ?? 0)
                reply(true,nil)
            case "chatPick","chatDrop","chatPaste","chatImport":
                guard key==store.key,let reader=web as? ReaderView else{throw MarginError.message("文稿已切换。")}
                let files=store.chatFiles,images=store.commentImages
                let name=b["name"] as? String ?? ""
                let receive:([URL])->Void={ list in
                    DispatchQueue.global(qos:.userInitiated).async{
                        let result=Result{ ()throws->[Object] in
                            guard list.count<=16 else{throw MarginError.message("一次最多添加 8 个文件和 8 张图片。")}
                            if op=="chatImport"{
                                guard let bytes=Data(base64Encoded:content) else{throw MarginError.message("无法读取附件。")}
                                return [try files.put(bytes,name:name)]
                            }
                            if list.isEmpty && op=="chatPaste"{return []}
                            return try list.map{ url -> Object in
                                if UTType(filenameExtension:url.pathExtension)?.conforms(to:.image)==true,url.pathExtension.lowercased() != "svg"{
                                    let size=try url.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? Int.max
                                    guard size<=32*1024*1024 else{throw MarginError.message("图片超过 32 MB。")}
                                    return ["image":try images.add(Data(contentsOf:url))]
                                }
                                return try files.add(url)
                            }
                        }
                        DispatchQueue.main.async{
                            switch result{
                            case .success(let items):reply(items,nil)
                            case .failure(let e):reply(nil,e.localizedDescription)
                            }
                        }
                    }
                }
                if op=="chatPick"{
                    let picker=NSOpenPanel()
                    picker.prompt="添加到聊天";picker.allowsMultipleSelection=true
                    picker.allowedContentTypes=ChatFiles.supported.compactMap{UTType(filenameExtension:$0)}+[.image]
                    picker.beginSheetModal(for:window){result in if result == .OK{receive(picker.urls)}else{reply([],nil)}}
                }else if op=="chatDrop"{
                    guard let files=droppedDocuments.removeValue(forKey:content) else{throw MarginError.message("请重新拖入文件。")}
                    receive(files)
                }else if op=="chatPaste"{receive(ReaderView.fileURLs(reader.commentBoard))}
                else{receive([])}
            case "commentTarget":
                guard key==store.key else{reply(nil,"文档已切换。");return}
                (web as? ReaderView)?.commentToken=content
                reply(true,nil)
            case "commentImage","commentPaste","commentFile","commentPreview":
                guard key==store.key else{reply(nil,"文档已切换。");return}
                let photos=store.commentImages
                let small=b["small"] as? Bool==true
                let load:(Data?,URL?)->Void={ bytes,url in
                    DispatchQueue.global(qos:.userInitiated).async {
                        let result=Result { ()throws->String in
                            if op=="commentPreview"{return try photos.display(content,small:small)}
                            if let url{
                                let attr=try url.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey])
                                guard attr.isRegularFile==true,(attr.fileSize ?? Int.max)<=32*1024*1024 else{
                                    throw MarginError.message("请选择 32 MB 以内的图片。")
                                }
                                return try photos.add(Data(contentsOf:url))
                            }
                            if let bytes{return try photos.add(bytes)}
                            guard op=="commentImage",content.utf8.count<45*1024*1024,
                                  let data=Data(base64Encoded:content) else{throw MarginError.message("剪贴板中没有可用的图片。")}
                            return try photos.add(data)
                        }
                        DispatchQueue.main.async{
                            switch result{
                            case .success(let value):reply(value,nil)
                            case .failure(let error):reply(nil,error.localizedDescription)
                            }
                        }
                    }
                }
                if op=="commentFile" {
                    let picker=NSOpenPanel()
                    picker.allowedContentTypes=[.png,.jpeg,.heic,.tiff,.webP,.gif]
                    picker.prompt="附上参考图"
                    picker.beginSheetModal(for:window){ response in
                        guard response == .OK,let url=picker.url else{reply("",nil);return}
                        load(nil,url)
                    }
                }else if op=="commentPaste",let reader=web as? ReaderView {
                    load(ReaderView.picture(reader.commentBoard),nil)
                }else{load(nil,nil)}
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
                if let backups=b["backupPaths"] as? [String] {store.backupImages(backups)}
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
                var submitted:ReviewSelection?
                if op=="commit",let id=b["recovery"] as? String,!id.isEmpty,let file=store.path {
                    let root=store.root.deletingLastPathComponent()
                    let item=try PendingRevision.find(id,file:file,root:root)
                    try item.verifyResult()
                    submitted=item.selection
                }
                if op=="commit",let state=b["state"] as? String {
                    if let expected=b["hashes"] as? [String:String],!expected.isEmpty,
                       store.imageHashes(Array(expected.keys)) != expected{
                        throw MarginError.message("核对后图片又有变化，已暂停写回。")
                    }
                    try store.commitReview(content,state:state,token:key,selection:submitted)
                }else{
                    guard submitted?.batchID==nil else{throw MarginError.message("本轮批注结果缺失，未写入。")}
                    try store.replace(content,token:key,backup:op=="commit")
                }
                reply(true,nil)
            case "pdf":
                reply(true,nil)
                DispatchQueue.main.async{[weak self] in self?.exportPDF()}
            case "export":
                let payload = b["review"] as? Bool == true ? try store.chatFiles.export(store.commentImages.portable(content)):content
                let picker=NSSavePanel()
                picker.nameFieldStringValue=URL(fileURLWithPath:b["name"] as? String ?? "Margin.md").lastPathComponent
                picker.canCreateDirectories=true
                picker.beginSheetModal(for:window){ [self] code in
                    guard code == .OK,let url=picker.url else {reply(false,nil);return}
                    guard url.resolvingSymlinksInPath() != store.path,owner?.windows.contains(where:{$0.store.path==url.resolvingSymlinksInPath()}) != true else {reply(nil,"请用另一个文件名导出副本。");return}
                    do {try Data(payload.utf8).write(to:url,options:.atomic);reply(true,nil)}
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
                let photos=store.commentImages
                let refs=b["references"] as? [Object] ?? []
                let chat=b["chatImages"] as? [String] ?? []
                guard (batch ? chat.isEmpty:refs.isEmpty) else{throw MarginError.message("图片与当前操作不符，请重新确认。")}
                let documents=store.chatFiles
                let files=b["files"] as? [Object] ?? []
                let skills=b["skills"] as? [String] ?? []
                guard !batch || files.isEmpty else{throw MarginError.message("聊天文件不能作为批注发送。")}
                let editChat = !batch && store.writable && store.path.map(NoteLink.isNote)==true && b["editChat"] as? Bool==true
                let workspace=b["workspace"] as? String ?? ""
                let selection=(batch || editChat) ? ReviewSelection(version:b["version"] as? String ?? "",targets:b["targets"] as? [Int] ?? [],
                    instructions:b["question"] as? String ?? "",hashes:b["beforeHashes"] as? [String:String] ?? [:],chat:editChat,
                    batchID:batch && !workspace.isEmpty ? nonce:nil,manual:b["manual"] as? [Int]):nil
                let termQuery=b["termQuery"] as? Bool==true && !batch && selection==nil && refs.isEmpty && chat.isEmpty && files.isEmpty && skills.isEmpty
                let job=AssistantJob(sessionIdentity:store.sessionIdentity,termQuery:termQuery,inlineTerm:b["inlineTerm"] as? Bool==true)
                jobs[nonce]=(thread,batch,job)
                job.progress = { [weak self] label in
                    DispatchQueue.main.async { [weak self] in
                        self?.js("reportProgress(nonce,label)",["nonce":nonce,"label":label])
                    }
                }
                let path=store.path, links=store.root.deletingLastPathComponent().appendingPathComponent("Sessions")
                let agent=b["agent"] as? String ?? "antigravity"
                let effort=b["effort"] as? String ?? ""
                DispatchQueue.global(qos:.userInitiated).async {
                    let result=Result { ()throws->Object in
                        let images=try CommentReferences(refs,library:photos,beside:workspace.isEmpty ? nil:path,chat:chat)
                        defer{images.clear()}
                        let material=try FileReferences(files,library:documents,beside:workspace.isEmpty ? nil:path,inline:workspace.isEmpty && agent != "codex")
                        defer{material.clear()}
                        let guide=try SkillLibrary.current.guide(ids:skills,inline:workspace.isEmpty && agent != "codex")
                        return try job.run(content+guide+images.guide+material.guide,agent:agent,model:model,batch:batch,file:path,selector:workspace,thread:thread,links:links,markdown:markdown,effort:effort,images:images.files,selection:selection){
                            DispatchQueue.main.async { [self] in
                                notice("连接检查中断，尚未生成。正在重试一次…")
                                #if MARGIN_TEST
                                print("retry eligibility EOF before generation")
                                #endif
                            }
                        }
                    }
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
