import Cocoa
import WebKit

@MainActor
class Check: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    var web: WKWebView!
    let args = CommandLine.arguments
    var dest:URL { URL(fileURLWithPath:args[2]) }
    func run() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name:"test")
        config.userContentController.addUserScript(WKUserScript(source:"window.addEventListener('error',e=>window.webkit.messageHandlers.test.postMessage('error: '+e.message+' @'+e.lineno));",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let rect = NSRect(x:0,y:0,width:Double(args[3])!, height:Double(args[4])!)
        web = WKWebView(frame:rect,configuration:config)
        web.navigationDelegate = self
        let url = URL(fileURLWithPath:args[1])
        web.loadFileURL(url,allowingReadAccessTo:url)
        DispatchQueue.main.asyncAfter(deadline:.now()+15) {print("Timeout");exit(2)}
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage){ print(message.body);exit(3) }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let js = args.count>5 ? try! String(contentsOfFile:args[5],encoding:.utf8) : "return document.title"
        DispatchQueue.main.asyncAfter(deadline:.now()+0.35) {
            webView.callAsyncJavaScript(js, arguments:[:],in:nil,in:.page) {result in
                switch result {
                case .failure(let e): print((e as NSError).userInfo);exit(4)
                case .success(let val): print(val)
                }
                DispatchQueue.main.asyncAfter(deadline:.now()+0.4) {
                    let config = WKSnapshotConfiguration()
                    config.snapshotWidth = NSNumber(value:Int(webView.frame.width))
                    webView.takeSnapshot(with:config) { image,error in
                        guard let tiff = image?.tiffRepresentation,let bmp=NSBitmapImageRep(data:tiff), let png=bmp.representation(using:.png,properties:[:]) else {print(error as Any);exit(1)}
                        try! png.write(to:self.dest)
                        exit(0)
                    }
                }
            }
        }
    }
}

MainActor.assumeIsolated {
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let test = Check()
test.run()
app.run()
}
