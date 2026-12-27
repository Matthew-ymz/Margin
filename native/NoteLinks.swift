import Foundation
import JavaScriptCore

struct NoteLink {
    let url:URL
    let fragment:String

    static func isNote(_ url:URL)->Bool {
        ["md","markdown","mdown"].contains(url.pathExtension.lowercased())
    }

    // Decode after splitting so an encoded # or ? remains part of the filename.
    // Never send document-supplied paths to a shell or the system URL handler.
    init?(_ href:String,from source:URL) {
        let parts=href.split(separator:"#",maxSplits:1,omittingEmptySubsequences:false)
        guard let first=parts.first,
              var path=first.prefix(while:{$0 != "?"}).removingPercentEncoding,
              !path.isEmpty,!path.hasPrefix("//"),!path.contains("\\"),!path.contains("\0") else{return nil}
        if path.lowercased().hasPrefix("file:///"){path=String(path.dropFirst(7))}
        guard !path.hasPrefix("//"),!path.contains(":") else{return nil}
        if path.hasPrefix("~/"){path=NSHomeDirectory()+String(path.dropFirst())}
        let base=source.deletingLastPathComponent()
        let file=URL(fileURLWithPath:path,isDirectory:false,relativeTo:base).absoluteURL
        guard Self.isNote(file) else{return nil}
        let target=file.standardizedFileURL.resolvingSymlinksInPath()
        guard Self.isNote(target) else{return nil}
        url=target
        fragment=parts.count==2 ? (parts[1].removingPercentEncoding ?? String(parts[1])):""
    }

    func reference(_ title:String,from source:URL)->String {
        let name=title.isEmpty ? url.deletingPathExtension().lastPathComponent:title
        let label=name.replacingOccurrences(of:"\\",with:"\\\\")
            .replacingOccurrences(of:"[",with:"\\[")
            .replacingOccurrences(of:"]",with:"\\]")
            .replacingOccurrences(of:"\\s+",with:" ",options:.regularExpression)
        let dest=Self.encode(Self.relative(url,from:source))
        return "["+label+"]("+dest+(fragment.isEmpty ? "":"#"+Self.encode(fragment))+")"
    }

    static func relative(_ file:URL,from source:URL)->String {
        let a=source.deletingLastPathComponent().pathComponents,b=file.pathComponents
        let n=zip(a,b).prefix(while:{$0.0==$0.1}).count
        return String(repeating:"../",count:a.count-n)+b.dropFirst(n).joined(separator:"/")
    }
    static func encode(_ relative:String)->String{
        relative.addingPercentEncoding(withAllowedCharacters:CharacterSet.alphanumerics.union(CharacterSet(charactersIn:"/._~-"))) ?? ""
    }
}

// The catalog is lazy and local to Margin. Use a single serial queue to keep
// JSContext and its cache off the UI thread even with multiple tabs open.
final class NoteIndex: @unchecked Sendable {
    static let shared=NoteIndex()
    private let queue=DispatchQueue(label:"local.margin.note-index",qos:.userInitiated)
    private struct Entry {
        let title:String
        let links:[(NoteLink,String)]
    }
    private struct Cached {
        let date:Date, size:Int, entry:Entry
    }
    private var cache=[String:Cached]()
    private lazy var inspect:JSValue?={
        #if MARGIN_TEST || WINDOW_CHECK
        let folder=URL(fileURLWithPath:CommandLine.arguments[1]).deletingLastPathComponent()
        #else
        guard let folder=Bundle.main.resourceURL else{return nil}
        #endif
        guard let context=JSContext(),
              let js=try? String(contentsOf:folder.appendingPathComponent("NoteIndex.js"),encoding:.utf8) else{return nil}
        context.evaluateScript(js)
        return context.objectForKeyedSubscript("inspectNote")
    }()

    func load(file:URL,raw:String,open:[URL],reply:@escaping (Object)->Void){
        queue.async { [self] in
            let result=collect(file:file,raw:raw,open:open)
            DispatchQueue.main.async {reply(result)}
        }
    }
    private func parse(_ text:String,at file:URL)->Entry?{
        guard let obj=inspect?.call(withArguments:[text])?.toDictionary(),
              let rows=obj["links"] as? [[String:String]] else{return nil}
        let name=obj["title"] as? String ?? ""
        let links=rows.compactMap{ row -> (NoteLink,String)? in
            guard let href=row["href"],let link=NoteLink(href,from:file),link.url.path != file.path else{return nil}
            return (link,row["label"] ?? "")
        }
        return Entry(title:name.isEmpty ? file.deletingPathExtension().lastPathComponent:name,links:links)
    }
    private let ignored:Set<String>=["node_modules","vendor","__pycache__","site-packages","build","dist","DerivedData"]
    // Checking cloud provider status on every data file blocks large worktrees.
    private let directoryKeys:Set<URLResourceKey>=[.isDirectoryKey,.isSymbolicLinkKey]
    private let keys:Set<URLResourceKey>=[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey,.contentModificationDateKey]
    private func collect(file:URL,raw:String,open:[URL])->Object{
        guard let current=parse(raw,at:file) else{return ["error":"无法读取笔记索引。"]}
        let folder=file.deletingLastPathComponent()
        let root=WorkspaceMatch.gitRoot(folder) ?? folder
        let fm=FileManager.default
        let shallow=["Desktop","Downloads","Documents"].contains(root.lastPathComponent) &&
            root.deletingLastPathComponent().path==NSHomeDirectory()
        var catalog=[String:Entry](),seen=Set<String>(),dirs=[folder]
        if root.path != folder.path {dirs.append(root)}
        var bytes=0,visited=0,limited=false
        if cache.count>1800{cache.removeAll(keepingCapacity:true)}
        func include(_ f:URL,_ attr:URLResourceValues){
            guard NoteLink.isNote(f),f.path != file.path,attr.isRegularFile==true,attr.isSymbolicLink != true,
                  !f.lastPathComponent.contains(".margin-"),
                  let size=attr.fileSize,size<=4*1024*1024,let date=attr.contentModificationDate,
                  catalog[f.path]==nil else{return}
            guard catalog.count<800,bytes+size<=24*1024*1024 else{limited=true;return}
            bytes+=size
            if let prior=cache[f.path],prior.date==date,prior.size==size{
                catalog[f.path]=prior.entry
                return
            }
            guard let storage=try? f.resourceValues(forKeys:[.ubiquitousItemDownloadingStatusKey]),
                  storage.ubiquitousItemDownloadingStatus != .notDownloaded,
                  let text=try? String(contentsOf:f,encoding:.utf8),!text.contains("\0"),
                  let entry=parse(text,at:f) else{return}
            catalog[f.path]=entry
            cache[f.path]=Cached(date:date,size:size,entry:entry)
        }
        for f in open where NoteLink.isNote(f){
            if let attr=try? f.resourceValues(forKeys:keys){include(f,attr)}
        }
        // Prefer siblings before exploring the remainder of the checkout.
        var index=0
        while index<dirs.count{
            if visited>=50000 || index>=6000 || catalog.count>=800 {limited=true;break}
            let dir=dirs[index];index+=1
            guard seen.insert(dir.path).inserted,dir.path != "/",dir.path != NSHomeDirectory(),
                  let files=try? fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:Array(directoryKeys),options:.skipsHiddenFiles) else{continue}
            for f in files {
                if visited>=50000{limited=true;break}
                visited+=1
                guard let attr=try? f.resourceValues(forKeys:directoryKeys),attr.isSymbolicLink != true else{continue}
                if attr.isDirectory==true{
                    guard !shallow,!ignored.contains(f.lastPathComponent),
                          (try? f.resourceValues(forKeys:[.isPackageKey]).isPackage) != true,
                          !fm.fileExists(atPath:f.appendingPathComponent(".git").path) else{continue}
                    dirs.append(f)
                }else if NoteLink.isNote(f),let metadata=try? f.resourceValues(forKeys:keys){include(f,metadata)}
            }
        }
        var outgoing=[String:(NoteLink,String)](),order=[String]()
        for (link,label) in current.links where outgoing[link.url.path]==nil {
            outgoing[link.url.path]=(link,label);order.append(link.url.path)
        }
        let outgoingKeys=Set(order)
        for path in catalog.keys.sorted() where !outgoingKeys.contains(path){
            if WorkspaceMatch.contains(URL(fileURLWithPath:path),root) || catalog[path]!.links.contains(where:{$0.0.url.path==file.path}){
                order.append(path)
            }
        }
        let secondHop=Set(order.filter{outgoingKeys.contains($0)}.flatMap{catalog[$0]?.links.map{$0.0.url.path} ?? []})
        let rows:[Object]=order.map{path in
            let f=URL(fileURLWithPath:path,isDirectory:false),entry=catalog[path],out=outgoing[path]
            let relative=NoteLink.relative(f,from:file)
            let incoming=entry?.links.contains(where:{$0.0.url.path==file.path}) ?? false
            let common=Set(entry?.links.map{$0.0.url.path} ?? []).intersection(outgoingKeys).count
            return ["title":entry?.title ?? f.deletingPathExtension().lastPathComponent,
                    "label":out?.1 ?? "","relative":relative,"href":NoteLink.encode(relative),
                    "fragment":out?.0.fragment ?? "","outgoing":out != nil,"incoming":incoming,"shared":common,"secondHop":secondHop.contains(path)]
        }
        return ["rows":rows,"limited":limited,"title":current.title,"scope":root.lastPathComponent]
    }
}
