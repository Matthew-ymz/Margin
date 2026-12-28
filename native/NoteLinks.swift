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
    // Both the sidebar and link maintenance use the same bounded, local scan.
    private func scan(file:URL,open:[URL],visit:(URL,Int,Date)->Bool)->Bool{
        let folder=file.deletingLastPathComponent()
        let root=WorkspaceMatch.gitRoot(folder) ?? folder
        let fm=FileManager.default
        let shallow=["Desktop","Downloads","Documents"].contains(root.lastPathComponent) &&
            root.deletingLastPathComponent().path==NSHomeDirectory()
        var included=Set<String>(),seen=Set<String>(),dirs=[folder]
        if root.path != folder.path {dirs.append(root)}
        var bytes=0,visited=0,limited=false
        func include(_ f:URL,_ attr:URLResourceValues){
            guard NoteLink.isNote(f),f.path != file.path,attr.isRegularFile==true,attr.isSymbolicLink != true,
                  !f.lastPathComponent.contains(".margin-"),
                  let size=attr.fileSize,let date=attr.contentModificationDate,
                  !included.contains(f.path) else{return}
            guard size<=4*1024*1024,included.count<800,bytes+size<=24*1024*1024 else{limited=true;return}
            bytes+=size;included.insert(f.path)
            if !visit(f,size,date){limited=true}
        }
        for f in open where NoteLink.isNote(f){
            if let attr=try? f.resourceValues(forKeys:keys){include(f,attr)}
        }
        // Prefer siblings before exploring the remainder of the checkout.
        var index=0
        while index<dirs.count{
            if visited>=50000 || index>=6000 || included.count>=800 {limited=true;break}
            let dir=dirs[index];index+=1
            guard seen.insert(dir.path).inserted else{continue}
            guard dir.path != "/",dir.path != NSHomeDirectory(),
                  let files=try? fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:Array(directoryKeys),options:.skipsHiddenFiles) else{limited=true;continue}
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
        return limited
    }
    private func collect(file:URL,raw:String,open:[URL])->Object{
        guard let current=parse(raw,at:file) else{return ["error":"无法读取笔记索引。"]}
        let folder=file.deletingLastPathComponent()
        let root=WorkspaceMatch.gitRoot(folder) ?? folder
        if cache.count>1800{cache.removeAll(keepingCapacity:true)}
        var catalog=[String:Entry]()
        let limited=scan(file:file,open:open){ f,size,date in
            if let prior=cache[f.path],prior.date==date,prior.size==size{
                catalog[f.path]=prior.entry
                return true
            }
            guard let storage=try? f.resourceValues(forKeys:[.ubiquitousItemDownloadingStatusKey]),
                  storage.ubiquitousItemDownloadingStatus != .notDownloaded,
                  let text=try? String(contentsOf:f,encoding:.utf8),!text.contains("\0"),
                  let entry=parse(text,at:f) else{return false}
            catalog[f.path]=entry
            cache[f.path]=Cached(date:date,size:size,entry:entry)
            return true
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

// Destinations are parsed on the index queue, then resolved against the
// referring document by the same code used to follow a link in the reader.
struct NoteEdit:Sendable {
    let range:NSRange
    let replacement:String
}

struct NotePatch:Sendable {
    let file:URL
    let original:String
    let edits:[NoteEdit]
    var updated:String {
        let text=NSMutableString(string:original)
        for edit in edits.reversed(){text.replaceCharacters(in:edit.range,with:edit.replacement)}
        return text as String
    }
}

struct LinkPlan:Sendable {
    let changes:[NotePatch]
    let limited:Bool
    var count:Int{changes.reduce(0){$0+$1.edits.count}}
}

extension NoteIndex {
    private func patch(_ text:String,in file:URL,from old:URL,to new:URL)throws->NotePatch{
        guard let parse=inspect?.context?.objectForKeyedSubscript("noteDestinations"),
              let rows=parse.call(withArguments:[text])?.toArray() as? [Object] else{
            throw MarginError.message("无法核对「"+file.lastPathComponent+"」中的链接。")
        }
        let source=text as NSString
        var edits=[NoteEdit]()
        for row in rows{
            guard let raw=row["raw"] as? String,let at=row["at"] as? Int,let href=row["href"] as? String,
                  NoteLink(href,from:file)?.url.path==old.path else{continue}
            let path=raw.prefix(while:{$0 != "#" && $0 != "?"})
            let prefix=path.lastIndex(of:"/").map{String(path[...$0])} ?? ""
            // Keep readable Unicode filenames, but escape Markdown delimiters
            // and URL syntax. Existing encoded paths keep that convention.
            let name=path.contains("%") ? NoteLink.encode(new.lastPathComponent):new.lastPathComponent.unicodeScalars.map{ c in
                c.isASCII || c.properties.isWhitespace ? NoteLink.encode(String(c)):String(c)
            }.joined()
            let range=NSRange(location:at+prefix.utf16.count,length:path.utf16.count-prefix.utf16.count)
            guard range.location >= (edits.last.map{NSMaxRange($0.range)} ?? 0),
                  NSMaxRange(range)<=source.length,
                  source.substring(with:range)==String(path.dropFirst(prefix.count)),
                  NoteLink(prefix+name,from:file)?.url.path==new.path else{
                throw MarginError.message("无法安全更新「"+file.lastPathComponent+"」中的链接，文件名未改动。")
            }
            edits.append(NoteEdit(range:range,replacement:name))
        }
        return NotePatch(file:file,original:text,edits:edits)
    }

    func plan(from old:URL,to new:URL,drafts:[URL:String])async throws->LinkPlan{
        try await withCheckedThrowingContinuation{ continuation in
            queue.async { [self] in
                var changes=[NotePatch](),failure:Error?
                // Do not expand the write scope through an open tab, a symlink
                // or an outbound link. Only traverse the local note tree.
                let limited=scan(file:old,open:[]){ file,_,_ in
                    guard failure==nil else{return false}
                    guard file.resolvingSymlinksInPath().path==file.path,
                          let storage=try? file.resourceValues(forKeys:[.ubiquitousItemDownloadingStatusKey]),
                          storage.ubiquitousItemDownloadingStatus != .notDownloaded,
                          let raw=drafts[file] ?? (try? Data(contentsOf:file)).flatMap(Documents.decoded),!raw.contains("\0") else{return false}
                    do{
                        let item=try patch(raw,in:file,from:old,to:new)
                        if !item.edits.isEmpty{changes.append(item)}
                    }catch{failure=error}
                    return true
                }
                if let failure{continuation.resume(throwing:failure)}
                else{continuation.resume(returning:LinkPlan(changes:changes,limited:limited))}
            }
        }
    }
    func invalidate(_ urls:[URL]){
        queue.async { [self] in
            for url in urls{cache.removeValue(forKey:url.path)}
        }
    }

    // Keep the last undo snapshot usable without reintroducing the old link.
    func priorPatch(_ raw:String,for change:NotePatch,from old:URL,to new:URL)throws->NotePatch{
        if raw.utf8.elementsEqual(change.original.utf8){return change}
        return try queue.sync{try patch(raw,in:change.file,from:old,to:new)}
    }
}
