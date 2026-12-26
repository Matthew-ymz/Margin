import Cocoa
import WebKit

final class ReaderView:WKWebView {
    var onFiles:(([URL])->Void)?
    private func selectedFile(_ sender:NSDraggingInfo)->[URL]?{
        guard let list=sender.draggingPasteboard.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL],!list.isEmpty else{return nil}
        return list
    }
    override func draggingEntered(_ sender:NSDraggingInfo)->NSDragOperation {
        selectedFile(sender) != nil ? .copy:super.draggingEntered(sender)
    }
    override func draggingUpdated(_ sender:NSDraggingInfo)->NSDragOperation {
        selectedFile(sender) != nil ? .copy:super.draggingUpdated(sender)
    }
    override func prepareForDragOperation(_ sender:NSDraggingInfo)->Bool {
        selectedFile(sender) != nil || super.prepareForDragOperation(sender)
    }
    override func performDragOperation(_ sender:NSDraggingInfo)->Bool {
        if let file=selectedFile(sender){onFiles?(file);return true}
        return super.performDragOperation(sender)
    }
}
