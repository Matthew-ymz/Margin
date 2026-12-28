import Cocoa
import UniformTypeIdentifiers

@MainActor
final class ReaderApp:NSObject,NSApplicationDelegate,NSMenuDelegate {
    var windows:[WindowController]=[] // live document tabs across all windows
    var groups:[DocumentWindow]=[]
    private var started=false
    private var pending:[URL]=[]
    private var quitting=false
    var renaming=false
    #if WINDOW_CHECK
    private let defaults=UserDefaults(suiteName:"local.margin.test.windows")!
    #else
    private let defaults=UserDefaults.standard
    #endif
    private let listKey="recentDocumentPaths.v1"
    var currentGroup:DocumentWindow? {
        groups.first{$0.window===NSApp.keyWindow} ?? groups.first{$0.window===NSApp.mainWindow} ?? groups.last
    }
    var current:WindowController? {currentGroup?.selected}
    func makeGroup()->DocumentWindow{
        let g=DocumentWindow(app:self);groups.append(g);return g
    }
    var recentURLs:[URL] {
        let paths=defaults.stringArray(forKey:listKey) ?? NSDocumentController.shared.recentDocumentURLs.map{$0.path}
        return paths.map{URL(fileURLWithPath:$0)}
    }
    func remember(_ url:URL?){
        guard let url else{return}
        let paths=recentURLs.map{$0.path}.filter{$0 != url.path}
        defaults.set([url.path]+Array(paths.prefix(29)),forKey:listKey)
        #if !WINDOW_CHECK
        NSDocumentController.shared.noteNewRecentDocumentURL(url)
        #endif
    }
    func renamed(_ tab:WindowController,from old:URL){
        defaults.set(recentURLs.map{$0.path}.filter{$0 != old.path},forKey:listKey)
        remember(tab.store.path)
        tab.group?.renamed(tab)
        for other in windows where other !== tab && other.ready {
            other.js("invalidateNoteLinks()")
        }
    }
    @objc func renameDocument(){
        if let tab=current{tab.group?.strip.beginRename(tab)}
    }
    func history()->[Object]{
        recentURLs.map{ url in
            ["path":url.path,"name":url.lastPathComponent,"opened":windows.contains{$0.store.path==url},
             "available":FileManager.default.fileExists(atPath:url.path)]
        }
    }
    func applicationDidFinishLaunching(_ n:Notification) {
        started=true
        #if WINDOW_CHECK
        setupMenus()
        runWindowChecks(self)
        #elseif MARGIN_TEST
        let w=WindowController();w.owner=self;windows.append(w);w.start()
        #else
        setupMenus()
        if pending.isEmpty {restoreLast()}else{openAll(pending);pending.removeAll()}
        #endif
    }
    func restoreLast(){
        let recent=recentURLs.first{FileManager.default.fileExists(atPath:$0.path)}
        open(recent)
        if windows.isEmpty && recent != nil{open(nil)}
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{
        if windows.isEmpty{restoreLast()}else if !flag{focus(current)}
        return true
    }
    func application(_ sender:NSApplication,openFiles filenames:[String]){
        let urls=filenames.map{URL(fileURLWithPath:$0)}
        if started{openAll(urls)}else{pending+=urls}
        sender.reply(toOpenOrPrint:.success)
    }
    func openAll(_ urls:[URL],in destination:DocumentWindow?=nil,separate:Bool=false){
        var g=destination ?? (separate ? nil:currentGroup)
        for url in urls {
            let n=windows.count
            open(url,in:g,separate:separate && g==nil)
            if windows.count>n{g=windows.last?.group}
        }
    }
    func focus(_ w:WindowController?){
        if let w{w.group?.select(w)}
    }
    func open(_ source:URL?,in destination:DocumentWindow?=nil,separate:Bool=false){
        do {try openReader(source,in:destination,separate:separate)}
        catch {NSAlert(error:error).runModal()}
    }
    func openReader(_ source:URL?,in destination:DocumentWindow?,separate:Bool=false,fragment:String="") throws {
        let url=source?.standardizedFileURL.resolvingSymlinksInPath()
        if let w=windows.first(where:{$0.store.path==url}){
            focus(w)
            if !fragment.isEmpty {
                if w.ready {w.js("goToNoteFragment(fragment)",["fragment":fragment])}
                else {w.pendingFragment=fragment}
            }
            return
        }
        let w=WindowController();w.owner=self
        w.pending=try w.store.open(url)
        w.pendingFragment=fragment
        let container=destination ?? (separate ? nil:currentGroup) ?? makeGroup()
        windows.append(w)
        w.start()
        container.add(w)
    }
    func js(_ code:String){current?.js(code)}
    @objc func choose(){chooseFiles(in:currentGroup)}
    @objc func separate(){chooseFiles(in:nil,separate:true)}
    func chooseFiles(in group:DocumentWindow?,separate:Bool=false){
        let p=NSOpenPanel()
        p.canChooseDirectories=false;p.allowsMultipleSelection=true
        p.prompt=separate ? "在新窗口打开":"打开"
        p.allowedContentTypes=["md","markdown","mdown","txt","json"].compactMap{UTType(filenameExtension:$0)}
        if let url=group?.selected?.store.path ?? current?.store.path ?? recentURLs.first{p.directoryURL=url.deletingLastPathComponent()}
        let done:(NSApplication.ModalResponse)->Void={ [weak self,weak group] response in
            if response == .OK{self?.openAll(p.urls,in:group,separate:separate)}
        }
        if let parent=group?.window ?? current?.window{p.beginSheetModal(for:parent,completionHandler:done)}
        else{p.begin(completionHandler:done)}
    }
    @objc func closeTab(){if let tab=current{tab.group?.close(tab)}}
    func cycle(_ step:Int){
        guard let c=current,let g=c.group,let i=g.tabs.firstIndex(where:{$0===c}) else{return}
        g.select(g.tabs[(i+step+g.tabs.count)%g.tabs.count])
    }
    @objc func nextWindow(){cycle(1)}
    @objc func prevWindow(){cycle(-1)}
    @objc func clearRecent(){
        NSDocumentController.shared.clearRecentDocuments(nil)
        defaults.set([String](),forKey:listKey)
    }
    func menuNeedsUpdate(_ sub:NSMenu){
        sub.removeAllItems()
        for url in recentURLs {
            let full=(url.path as NSString).abbreviatingWithTildeInPath
            let item=sub.addItem(withTitle:full,action:#selector(recent(_:)),keyEquivalent:"")
            item.target=self;item.representedObject=url;item.toolTip=url.path
            if windows.contains(where:{$0.store.path==url}){item.state = .on}
        }
        if sub.items.isEmpty{sub.addItem(withTitle:"暂无文稿",action:nil,keyEquivalent:"")}
        else{
            sub.addItem(.separator())
            sub.addItem(withTitle:"清除最近记录",action:#selector(clearRecent),keyEquivalent:"").target=self
        }
    }
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply {
        if windows.isEmpty{return .terminateNow}
        if quitting{return .terminateLater}
        quitting=true
        Task { @MainActor in
            var ok=true
            for reader in windows {if !(await reader.canClose()){ok=false;break}}
            if ok {
                for reader in windows{reader.stopAll();reader.store.cleanCommentImages()}
                current?.window?.saveFrame(usingName:"Margin.Reader")
                remember(current?.store.path)
            }
            quitting=false;sender.reply(toApplicationShouldTerminate:ok)
        }
        return .terminateLater
    }
    func setupMenus(){
        let bar=NSMenu()
        func section(_ name:String)->NSMenu {
            let menu=NSMenu(title:name);bar.addItem(withTitle:name,action:nil,keyEquivalent:"").submenu=menu
            return menu
        }
        func item(_ menu:NSMenu,_ name:String,_ action:Selector,_ key:String,_ target:AnyObject?=nil){
            let b=menu.addItem(withTitle:name,action:action,keyEquivalent:key);b.target=target
        }
        let app=section("Margin")
        item(app,"关于 Margin",#selector(NSApplication.orderFrontStandardAboutPanel(_:)),"")
        item(app,"助手与项目设置…",#selector(settings),",",self)
        app.addItem(.separator())
        item(app,"隐藏 Margin",#selector(NSApplication.hide(_:)),"h")
        item(app,"退出 Margin",#selector(NSApplication.terminate(_:)),"q")
        let file=section("文件")
        item(file,"打开…",#selector(choose),"o",self)
        let recent=NSMenu(title:"最近打开")
        file.addItem(withTitle:"最近打开",action:nil,keyEquivalent:"").submenu=recent
        recent.delegate=self
        item(file,"新建标签页…",#selector(choose),"t",self)
        item(file,"在新窗口中打开…",#selector(separate),"N",self)
        item(file,"新会话",#selector(newConversation),"n",self)
        item(file,"打开示例",#selector(sample),"",self)
        file.addItem(.separator())
        item(file,"重命名…",#selector(renameDocument),"R",self)
        item(file,"保存文档",#selector(save),"s",self)
        item(file,"导出 Markdown 副本…",#selector(copyFile),"S",self)
        item(file,"导出 PDF…",#selector(exportPDF),"p",self)
        item(file,"导出审阅记录…",#selector(exportSession),"",self)
        file.addItem(.separator())
        item(file,"关闭标签页",#selector(closeTab),"w",self)
        item(file,"关闭窗口",#selector(NSWindow.performClose(_:)),"W")
        let edit=section("编辑")
        for (name,sel,key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            item(edit,name,NSSelectorFromString(sel),key)
        }
        edit.addItem(.separator())
        item(edit,"查找…",#selector(findText),"f",self)
        item(edit,"查找下一个",#selector(nextHit),"g",self)
        item(edit,"查找上一个",#selector(previousHit),"G",self)
        edit.addItem(.separator())
        item(edit,"撤销上次应用的修订",#selector(back),"",self)
        let view=section("显示")
        item(view,"显示或隐藏目录",#selector(toggleTOC),"y",self)
        item(view,"切换预览和源码",#selector(toggleSource),"e",self)
        item(view,"显示或隐藏侧栏",#selector(toggle),"\\",self)
        item(view,"进入全屏幕",#selector(NSWindow.toggleFullScreen(_:)),"")
        let win=section("窗口")
        item(win,"最小化",#selector(NSWindow.performMiniaturize(_:)),"m")
        item(win,"缩放",#selector(NSWindow.performZoom(_:)),"")
        item(win,"下一个标签页",#selector(nextWindow),"]",self)
        item(win,"上一个标签页",#selector(prevWindow),"[",self)
        win.addItem(.separator())
        NSApp.windowsMenu=win
        NSApp.mainMenu=bar
    }
    @objc func sample(){open(nil)}
    @objc func newConversation(){js("nativeCommand('new')")}
    @objc func toggleSource(){js("nativeCommand('source')")}
    @objc func save(){js("nativeCommand('save')")}
    @objc func back(){js("nativeCommand('undo')")}
    @objc func settings(){js("nativeCommand('settings')")}
    @objc func findText(){js("nativeCommand('find')")}
    @objc func nextHit(){js("nativeCommand('nextHit')")}
    @objc func previousHit(){js("nativeCommand('priorHit')")}
    @objc func toggleTOC(){js("nativeCommand('toc')")}
    @objc func toggle(){js("nativeCommand('side')")}
    @objc func exportPDF(){js("nativeCommand('pdf')")}
    @objc func exportSession(){js("nativeCommand('session')")}
    @objc func copyFile(){js("nativeCommand('copy')")}
    @objc func recent(_ item:NSMenuItem){if let url=item.representedObject as? URL{open(url)}}
}
