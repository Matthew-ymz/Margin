#if MARGIN_TEST
import Cocoa
import PDFKit
import WebKit
@MainActor func runChecks(_ host:WindowController){
    Task { @MainActor in
        do {
            let dir=URL(fileURLWithPath:CommandLine.arguments[2])
            try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
            let path=URL(fileURLWithPath:CommandLine.arguments[3])
            let info=try host.store.open(path)
            let dest=dir.appendingPathComponent("proof.pdf")
            let _:Any = try await withCheckedThrowingContinuation{ c in
                host.web.callAsyncJavaScript("""
                 nativeReceive(info)
                 while(mac.lookup)await new Promise(r=>setTimeout(r,40))
                 useTheme('dark')
                 toggleTOC(true,false)
                 doc.chat.push({from:-1,text:'NOT_IN_PDF'})
                 renderPanel()
                 if(!document.querySelector('article h1'))throw Error("no document")
                 return true
                """,arguments:["info":info],in:nil,in:.page){r in c.resume(with:r)}
            }
            let omitted=try await host.renderPDF(to:dest)
            guard let pdf=PDFDocument(url:dest),let str=pdf.string,let page=pdf.page(at:0)else{exit(2)}
            print(pdf.pageCount,page.bounds(for:.mediaBox),str.count,omitted,"missing")
            guard !str.contains("NOT_IN_PDF"),!str.contains("统一处理"),!str.contains("展开术语表") else{exit(3)}
            exit(0)
        }catch {print(error);exit(1)}
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+60){exit(5)}
}
#endif
