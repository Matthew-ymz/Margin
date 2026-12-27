import Cocoa
import WebKit

@MainActor final class TabStrip:NSView {
    let scroller=NSScrollView()
    let row=NSView()
    let add=NSButton()
    weak var parentGroup:DocumentWindow?
    private var selectedFrame=NSRect.zero
    override init(frame:NSRect){
        super.init(frame:frame)
        wantsLayer=true
        scroller.drawsBackground=false
        scroller.hasHorizontalScroller=false
        scroller.hasVerticalScroller=false
        scroller.horizontalScrollElasticity = .automatic
        scroller.verticalScrollElasticity = .none
        scroller.documentView=row
        addSubview(scroller)
        add.isBordered=false;add.bezelStyle = .toolbar
        add.image=NSImage(systemSymbolName:"plus",accessibilityDescription:"打开新标签页")
        add.setAccessibilityLabel("打开新标签页")
        add.toolTip="在新标签页中打开文档  ⌘T"
        add.target=self;add.action=#selector(newTab)
        addSubview(add)
    }
    required init?(coder:NSCoder){fatalError()}
    @objc func newTab(){parentGroup?.chooseFile()}
    @objc func activateTab(_ b:NSButton){
        guard let group=parentGroup,group.tabs.indices.contains(b.tag) else{return}
        group.select(group.tabs[b.tag])
    }
    @objc func closeTab(_ b:NSButton){
        guard let group=parentGroup,group.tabs.indices.contains(b.tag) else{return}
        group.close(group.tabs[b.tag])
    }
    override func layout(){
        super.layout()
        let w=max(0,min(row.frame.width,bounds.width-52))
        scroller.frame=NSRect(x:8,y:0,width:w,height:bounds.height)
        add.frame=NSRect(x:w+10,y:4,width:32,height:32)
        row.scrollToVisible(selectedFrame)
    }
    func update(){
        guard let group=parentGroup else{return}
        row.subviews.forEach{$0.removeFromSuperview()}
        let names=group.tabs.map{$0.store.label}
        var x:CGFloat=0
        for (i,tab) in group.tabs.enumerated(){
            let current=tab===group.selected
            let view=NSView();view.wantsLayer=true
            let same=names.filter{$0==tab.store.label}.count>1
            let title=tab.store.label+(same ? " · "+(tab.store.path?.deletingLastPathComponent().lastPathComponent ?? ""):"")
            let pick=NSButton(title:" "+title,target:self,action:#selector(activateTab(_:)))
            pick.font = .systemFont(ofSize:13,weight:current ? .medium:.regular)
            pick.isBordered=false;pick.bezelStyle = .toolbar
            pick.cell?.lineBreakMode = .byTruncatingMiddle
            pick.alignment = .left;pick.imagePosition = .imageLeft
            pick.image=NSImage(systemSymbolName:"doc.text.fill",accessibilityDescription:nil)
            pick.contentTintColor=current ? .controlAccentColor:.secondaryLabelColor
            pick.tag=i;pick.toolTip=tab.store.path?.path ?? title
            pick.setAccessibilityLabel(title+(current ? "，当前标签页":""))
            let width=min(268,max(112,pick.intrinsicContentSize.width+48))
            view.frame=NSRect(x:x,y:5,width:width,height:30)
            view.layer?.cornerRadius=8
            let fill=NSBox(frame:view.bounds)
            fill.boxType = .custom;fill.borderWidth=0;fill.cornerRadius=8
            fill.fillColor=current ? .controlBackgroundColor:.clear
            view.addSubview(fill)
            pick.frame=NSRect(x:10,y:1,width:width-40,height:28)
            view.addSubview(pick)
            let close=NSButton()
            close.target=self;close.action=#selector(closeTab(_:));close.tag=i
            close.isBordered=false
            close.image=NSImage(systemSymbolName:"xmark",accessibilityDescription:"关闭标签页")
            close.symbolConfiguration = NSImage.SymbolConfiguration(pointSize:10,weight:.medium)
            close.contentTintColor = .secondaryLabelColor
            close.frame=NSRect(x:width-29,y:3,width:24,height:24)
            close.toolTip="关闭 "+title;close.setAccessibilityLabel("关闭 "+title)
            view.addSubview(close);row.addSubview(view)
            if current{selectedFrame=view.frame}
            x+=width+3
        }
        row.frame=NSRect(x:0,y:0,width:x,height:40)
        needsLayout=true
    }
}

@MainActor final class DocumentWindow:NSObject,NSWindowDelegate {
    let window:NSWindow
    let strip:TabStrip
    let page=NSView()
    weak var owner:ReaderApp?
    var tabs:[WindowController]=[]
    weak var selected:WindowController?
    private var confirming=false
    init(app:ReaderApp){
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:1290,height:862),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        strip=TabStrip(frame:NSRect(x:0,y:0,width:1290,height:40))
        super.init()
        owner=app;strip.parentGroup=self
        window.delegate=self;window.isReleasedWhenClosed=false
        window.contentMinSize=NSSize(width:840,height:570)
        window.tabbingMode = .disallowed
        let host=window.contentView!
        strip.frame.origin.y=host.bounds.height-40
        strip.autoresizingMask=[.width,.minYMargin]
        page.frame=NSRect(x:0,y:0,width:host.bounds.width,height:host.bounds.height-40)
        page.autoresizingMask=[.width,.height]
        host.addSubview(strip);host.addSubview(page)
        window.center()
        if let last=app.groups.last?.window {
            window.setFrame(last.frame,display:false)
            _=window.cascadeTopLeft(from:NSPoint(x:last.frame.minX+20,y:last.frame.maxY-20))
        }else{_=window.setFrameUsingName("Margin.Reader")}
    }
    func add(_ tab:WindowController){
        tabs.append(tab);tab.group=self;tab.window=window
        tab.web.frame=page.bounds;tab.web.autoresizingMask=[.width,.height]
        page.addSubview(tab.web)
        select(tab)
    }
    func select(_ tab:WindowController){
        guard tabs.contains(where:{$0===tab}),!tab.closing else{return}
        if let old=selected,old !== tab{
            old.js("clearTip();pop.hidden=tools.hidden=true;checkpoint()")
        }
        selected=tab
        for other in tabs{other.web.isHidden = other !== tab}
        strip.update()
        window.representedURL=tab.store.path
        window.title=tab.store.label+" — Margin"
        if window.isMiniaturized{window.deminiaturize(nil)}
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(tab.web)
        NSApp.activate(ignoringOtherApps:true)
        owner?.remember(tab.store.path);tab.checkFile()
        tab.js("fitMath();markers();trackChapter();refreshNoteFooter()")
    }
    func chooseFile(){owner?.chooseFiles(in:self)}
    func close(_ tab:WindowController){
        guard !tab.closing,!confirming else{return}
        if tabs.count==1{window.performClose(nil);return}
        tab.closing=true
        Task { @MainActor in
            guard await tab.canClose(),let index=tabs.firstIndex(where:{$0===tab}) else{tab.closing=false;return}
            tabs.remove(at:index);tab.dispose()
            if tabs.isEmpty{window.close()}
            else if selected===tab{select(tabs[min(index,tabs.count-1)])}
            else{strip.update()}
        }
    }
    func windowDidBecomeKey(_ notification:Notification){
        if let tab=selected{owner?.remember(tab.store.path);tab.checkFile()}
    }
    func windowShouldClose(_ sender:NSWindow)->Bool{
        guard !confirming else{return false}
        confirming=true
        Task { @MainActor in
            for tab in tabs where !(await tab.canClose()){confirming=false;return}
            sender.close()
        }
        return false
    }
    func windowWillClose(_ notification:Notification){
        window.saveFrame(usingName:"Margin.Reader")
        for tab in tabs{tab.dispose()}
        tabs.removeAll();selected=nil
        owner?.groups.removeAll{$0===self}
        window.delegate=nil
    }
}
