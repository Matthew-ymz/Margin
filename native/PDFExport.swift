import Cocoa
import WebKit
import PDFKit
import UniformTypeIdentifiers

@MainActor final class PDFLayout:NSObject,WKNavigationDelegate {
    let canvas=WKWebView(frame:NSRect(x:0,y:0,width:595,height:842))
    var loaded:CheckedContinuation<Void,Error>?
    func load(_ html:String)async throws {
        canvas.navigationDelegate=self
        try await withCheckedThrowingContinuation { result in
            loaded=result
            canvas.loadHTMLString(html,baseURL:nil)
        }
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){loaded?.resume();loaded=nil}
    func webView(_ webView:WKWebView,didFail navigation:WKNavigation!,withError error:Error){loaded?.resume(throwing:error);loaded=nil}
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){loaded?.resume(throwing:error);loaded=nil}
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        loaded?.resume(throwing:MarginError.message("PDF 排版进程已停止。"));loaded=nil
    }
    func evaluate(_ script:String,_ args:Object=[:])async throws->Any{
        try await withCheckedThrowingContinuation { c in
            canvas.callAsyncJavaScript(script,arguments:args,in:nil,in:.page){r in c.resume(with:r)}
        }
    }
    func export(to output:URL)async throws {
        let count=try await evaluate("""
            await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))
            const a=document.querySelector('article')
            a.getBoundingClientRect()
            await document.fonts.ready
            return Math.max(1,Math.round((a.scrollWidth+92)/595))
        """) as? Int ?? 0
        guard count>0,count<5000 else{throw MarginError.message("无法确定 PDF 页数。")}
        let result=PDFDocument()
        for n in 0..<count {
            _=try await evaluate("""
                const root=document.getElementById('printRoot')
                root.style.left=(46-index*595)+'px'
                document.getElementById('pageNumber').textContent=(index+1)+' / '+total
                return root.getBoundingClientRect().left
            """,["index":n,"total":count])
            let config=WKPDFConfiguration();config.rect=canvas.bounds
            let data=try await canvas.pdf(configuration:config)
            guard let doc=PDFDocument(data:data),let page=doc.page(at:0) else{throw MarginError.message("无法生成第 \(n+1) 页。")}
            result.insert(page,at:n)
        }
        guard let bytes=result.dataRepresentation(),let verify=PDFDocument(data:bytes),verify.pageCount==count else{
            throw MarginError.message("PDF 完整性检查失败。")
        }
        try bytes.write(to:output,options:.atomic)
    }
}
@MainActor extension WindowController {
    func renderPDF(to output:URL)async throws -> (images:Int, formulas:Int) {
        defer{js("document.getElementById('printRoot')?.remove()")}
        let prepared:Any=try await withCheckedThrowingContinuation { c in
            web.callAsyncJavaScript("return await preparePDF()",arguments:[:],in:nil,in:.page){r in c.resume(with:r)}
        }
        guard let object=prepared as? Object,let html=object["html"] as? String else{
            throw MarginError.message("无法准备 PDF 正文。")
        }
        let layout=PDFLayout()
        try await layout.load(html)
        try await layout.export(to:output)
        return (object["omitted"] as? Int ?? 0,object["mathIssues"] as? Int ?? 0)
    }
    func exportPDF(){
        if exporting{return}
        let picker=NSSavePanel()
        picker.allowedContentTypes=[.pdf]
        picker.nameFieldStringValue=(store.label as NSString).deletingPathExtension+".pdf"
        picker.canCreateDirectories=true
        picker.beginSheetModal(for:window){ [self] code in
            guard code == .OK,let url=picker.url else{return}
            exporting=true
            Task { @MainActor in
                defer{exporting=false}
                do{
                    let missing=try await renderPDF(to:url)
                    var problems=[String]()
                    if missing.images>0 {problems.append("\(missing.images) 张图片无法读取")}
                    if missing.formulas>0 {problems.append("\(missing.formulas) 处公式未能排版，请检查源码")}
                    notice(problems.isEmpty ? "已导出 \(url.lastPathComponent)":"已导出，"+problems.joined(separator:"，"))
                }catch{notice(error.localizedDescription)}
            }
        }
    }
}
