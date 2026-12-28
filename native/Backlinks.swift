import Foundation

extension NotePatch {
    // The renderer measures locations in UTF-16, including CRLF and emoji.
    private func offset(_ p:Int,end:Bool=false)->Int{
        var shift=0
        for e in edits{
            if p<=e.range.location{break}
            if p<NSMaxRange(e.range){return e.range.location+shift+(end ? e.replacement.utf16.count:0)}
            shift += e.replacement.utf16.count-e.range.length
        }
        return p+shift
    }
    func rebase(_ record:inout Object,docKey:String,marksKey:String)throws{
        guard var doc=record[docKey] as? Object,let raw=doc["raw"] as? String,
              raw.utf8.elementsEqual(original.utf8) else{throw MarginError.message("审阅记录与磁盘不一致。")}
        let text=updated as NSString
        func moved(_ list:[Object],field:String)->[Object]{
            list.map{ row in
                guard row["detached"] as? Bool != true,let a=row["start"] as? Int,
                      let value=row[field] as? String else{return row}
                var next=row
                let start=offset(a),end=value.isEmpty ? start:offset(a+value.utf16.count,end:true)
                guard start>=0,end>=start,end<=text.length else{return row}
                next["start"]=start
                let quote=text.substring(with:NSRange(location:start,length:end-start))
                if quote != value{next[field]=quote}
                return next
            }
        }
        doc["raw"]=text as String
        if let notes=doc["notes"] as? [Object]{doc["notes"]=moved(notes,field:"quote")}
        record[docKey]=doc
        if let marks=record[marksKey] as? [Object]{record[marksKey]=moved(marks,field:"after")}
        for key in ["readPos","editPos"]{
            if var pos=record[key] as? Object,let at=pos["offset"] as? Int{
                pos["offset"]=offset(at);record[key]=pos
            }
        }
    }
}

// Prepare every referring file before changing any of them. Documents.replace
// checks the exact disk bytes again under NSFileCoordinator and saves a backup.
struct LinkedDocument {
    let store:Documents
    let change:NotePatch
    let previous:String
    let next:String?

    init(_ change:NotePatch,root:URL,from old:URL,to new:URL)throws{
        let file=change.file
        guard PendingRevision.list(file,root.deletingLastPathComponent()).isEmpty else{
            throw MarginError.message("有工作稿尚未写回。")
        }
        guard file.resolvingSymlinksInPath().path==file.path,FileManager.default.isWritableFile(atPath:file.path) else{
            throw MarginError.message("文件路径已改变或不可写。")
        }
        store=Documents(root:root)
        self.change=change
        let info=try store.open(file)
        guard let raw=info["text"] as? String,raw.utf8.elementsEqual(change.original.utf8) else{
            throw MarginError.message("扫描后文件又有变化，请保存后重试。")
        }
        previous=info["state"] as? String ?? ""
        guard !previous.isEmpty else{next=nil;return}
        guard var state=try JSONSerialization.jsonObject(with:Data(previous.utf8)) as? Object,
              state["diskBase"]==nil,state["externalBase"]==nil,state["unknownBase"] as? Bool != true else{
            throw MarginError.message("有未同步的本地编辑，请先处理。")
        }
        try change.rebase(&state,docKey:"doc",marksKey:"unread")
        if var undo=state["undo"] as? Object,let before=undo["before"] as? Object,let prior=before["raw"] as? String{
            let patch=try NoteIndex.shared.priorPatch(prior,for:change,from:old,to:new)
            try patch.rebase(&undo,docKey:"before",marksKey:"unreadBefore")
            if let disk=undo["diskBefore"] as? String{
                undo["diskBefore"]=try disk==prior ? patch.updated:NoteIndex.shared.priorPatch(disk,for:change,from:old,to:new).updated
            }
            state["undo"]=undo
        }
        next=String(decoding:try JSONSerialization.data(withJSONObject:state),as:UTF8.self)
    }

    func rollback()throws{
        try store.replace(change.original,token:store.key)
        if next != nil{try store.checkpoint(previous,token:store.key)}
    }

    static func apply<T>(_ changes:[NotePatch],root:URL,from old:URL,to new:URL,finish:() throws->T)throws->T{
        let prepared=try changes.map{ change in
            do{return try LinkedDocument(change,root:root,from:old,to:new)}
            catch{throw MarginError.message("无法更新「"+change.file.lastPathComponent+"」中的引用。"+error.localizedDescription)}
        }
        var written=[LinkedDocument]()
        do{
            for item in prepared{
                try item.store.replace(item.change.updated,token:item.store.key,backup:true)
                written.append(item)
                if let next=item.next{try item.store.checkpoint(next,token:item.store.key)}
            }
            return try finish()
        }catch{
            var failed=[String]()
            for item in written.reversed(){
                do{try item.rollback()}catch{failed.append(item.change.file.lastPathComponent)}
            }
            if !failed.isEmpty{throw MarginError.message("以下引用文件又有变化，未能还原，请核对 Margin 备份。"+failed.joined(separator:"、"))}
            throw error
        }
    }
}
