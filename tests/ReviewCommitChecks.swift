import Foundation

// Exercise the actual commit boundary with a fresh store after each stop.
// No test-only logic is needed in Documents, and no provider is launched.
@main struct ReviewCommitChecks {
    static func main() throws {
        let fm=FileManager.default
        let temp=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let root=temp.appendingPathComponent("Drafts"),url=temp.appendingPathComponent("test.md")
        defer{try? fm.removeItem(at:temp)}
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        func state(_ raw:String,_ batch:String?=nil)throws->String {
            var doc:Object=["raw":raw,"notes":batch==nil ? [1]:[]]
            if let batch{doc["batches"]=[["id":batch]]}
            let object:Object=["doc":doc,"draft":"still typing","undo":["before":["raw":"before"]]]
            return String(decoding:try JSONSerialization.data(withJSONObject:object),as:UTF8.self)
        }
        func reopen(_ expected:String,_ batch:String?)throws->Documents{
            let store=Documents(root:root)
            let info=try store.open(url),raw=(info["state"] as! String)
            let actual=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as! Object
            precondition(info["text"] as? String==expected && (actual["doc"] as! Object)["raw"] as? String==expected)
            precondition(actual["draft"] as? String=="still typing" && actual["undo"] != nil)
            let notes=(actual["doc"] as! Object)["notes"] as! [Int]
            precondition(notes==(batch==nil ? [1]:[]))
            try store.verifyReviewSaved(batchID:batch)
            return store
        }
        func rejected(_ run:()throws->Void) {
            do{try run();fatalError("accepted invalid review")}catch{}
        }
        let bom=Data([239,187,191])
        try (bom+Data("before".utf8)).write(to:url)
        var store=Documents(root:root)
        _=try store.open(url)
        try store.checkpoint(state("before"),token:store.key)
        let after=try state("after","b1")
        let selection=ReviewSelection(version:"v1",targets:[1,2,3],instructions:"",hashes:[:],batchID:"b1")
        let rows:[Object]=[["id":1,"status":"done"],["id":2,"status":"open"],["id":3,"status":"check"]]
        let notes:[Object]=[["id":2],["id":3,"outcome":["batch":"b1","status":"check"]],["id":4]]
        func ledger(_ results:[Object],_ pending:[Object])throws{
            try selection.verifyDecisions(in:["batches":[["id":"b1","items":results]],"notes":pending])
        }
        try ledger(rows,notes)
        rejected{try ledger(rows,notes+[["id":1]])}
        rejected{try ledger(Array(rows.dropLast()),notes)}
        rejected{try ledger(rows+[rows[0]],notes)}
        rejected{try ledger(rows,Array(notes.dropFirst()))}
        rejected{try ledger(rows,[["id":2],["id":3]])}
        rejected{try store.commitReview("after",state:after,token:store.key,selection:selection)}
        rejected{try store.commitReview("other",state:after,token:store.key)}
        rejected{try store.commitReview("after",state:after,token:"previous tab")}
        // Stop 1: state prepared, the Markdown write never happened.
        try store.stageReview("after",state:after,token:store.key)
        store=try reopen("before",nil)
        rejected{try store.verifyReviewSaved(batchID:"b1")}
        // Stop 2: Markdown is already new, final review rename and ack not run.
        try store.stageReview("after",state:after,token:store.key)
        try store.replace("after",token:store.key,backup:true)
        rejected{try store.checkpoint(state("before"),token:store.key)}
        store=try reopen("after","b1")
        store=try reopen("after","b1")
        let written=try Data(contentsOf:url)
        precondition(written==bom+Data("after".utf8))
        // Note status only: no rewrite, no duplicate Markdown backup.
        let inode=try fm.attributesOfItem(atPath:url.path)[.systemFileNumber] as! NSNumber
        try store.commitReview("after",state:state("after","b2"),token:store.key)
        let sameInode=try fm.attributesOfItem(atPath:url.path)[.systemFileNumber] as! NSNumber
        precondition(sameInode==inode)
        store=try reopen("after","b2")
        try store.commitReview("before",state:state("before"),token:store.key)
        store=try reopen("before",nil)
        try Data("external".utf8).write(to:url)
        rejected{try store.commitReview("after",state:after,token:store.key)}
        let current=try String(contentsOf:url,encoding:.utf8)
        precondition(current=="external")
        print("PASS review transaction: before/after Markdown rename, idempotent reopen, BOM, undo, no-op, mismatches and external conflict")
    }
}
