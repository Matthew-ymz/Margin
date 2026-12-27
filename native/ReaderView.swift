import Cocoa
import WebKit
import UniformTypeIdentifiers

final class ReaderView:WKWebView {
    var onFiles:(([URL])->Void)?
    var commentToken=""
    var chatToken=""
    var chatBox=CGRect.zero
    var onChatDrop:(([URL],String)->Void)?
    static func fileURLs(_ board:NSPasteboard)->[URL]{
        (board.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL]) ?? []
    }
    private func targetsChat(_ sender:NSDraggingInfo)->Bool{
        var pt=convert(sender.draggingLocation,from:nil)
        if !isFlipped{pt.y=bounds.height-pt.y}
        return !chatToken.isEmpty && chatBox.contains(pt)
    }
    #if MARGIN_TEST
    let commentBoard=NSPasteboard.withUniqueName()
    #else
    var commentBoard:NSPasteboard { .general }
    #endif
    var pasteScreenshot:((String)->Void)?
    static let pictureTypes:[NSPasteboard.PasteboardType]=[.png,.tiff,NSPasteboard.PasteboardType("public.jpeg")]
    static func picture(_ board:NSPasteboard)->Data? {
        guard let type=board.availableType(from:pictureTypes) else{return nil}
        return board.data(forType:type)
    }
    override func performKeyEquivalent(with event:NSEvent)->Bool {
        if event.type == .keyDown,event.modifierFlags.intersection([.command,.control,.shift,.option]) == .command,
           event.charactersIgnoringModifiers?.lowercased()=="v",!commentToken.isEmpty,let pasteScreenshot,
           (commentBoard.availableType(from:Self.pictureTypes) != nil || (commentToken==chatToken && commentBoard.types?.contains(.fileURL)==true)) {
            pasteScreenshot(commentToken)
            return true
        }
        return super.performKeyEquivalent(with:event)
    }
    private func selectedFile(_ sender:NSDraggingInfo)->[URL]?{
        guard let list=sender.draggingPasteboard.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL],!list.isEmpty else{return nil}
        if targetsChat(sender){return list}
        if list.allSatisfy({UTType(filenameExtension:$0.pathExtension)?.conforms(to:.image)==true}){return nil}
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
        if let file=selectedFile(sender){
            if targetsChat(sender){onChatDrop?(file,chatToken)}else{onFiles?(file)}
            return true
        }
        return super.performDragOperation(sender)
    }
}
