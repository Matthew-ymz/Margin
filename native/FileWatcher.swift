import Foundation
import Darwin

/// Watch both file writes and replacement of its inode by an atomic save.
@MainActor final class FileWatcher {
    private var fileSource:DispatchSourceFileSystemObject?
    private var parentSource:DispatchSourceFileSystemObject?
    private var later:DispatchWorkItem?
    private var identity:UInt64?
    private var stopped=false
    private let url:URL
    private let handler:()->Void
    init(url:URL,handler:@escaping ()->Void){
        self.url=url;self.handler=handler
        rebind()
        // Opening a parent folder can wait on a macOS privacy prompt.
        // Keep the already-open document and its window responsive.
        let directory=url.deletingLastPathComponent().path
        DispatchQueue.global(qos:.utility).async { [weak self] in
            let fd=Darwin.open(directory,O_EVTONLY|O_CLOEXEC)
            guard fd>=0 else{return}
            DispatchQueue.main.async { [weak self] in
                guard let self,!self.stopped else{Darwin.close(fd);return}
                self.parentSource=self.observe(fd)
                self.rebind()
                self.handler()
            }
        }
    }
    func stop(){
        stopped=true
        later?.cancel();fileSource?.cancel();parentSource?.cancel()
        fileSource=nil;parentSource=nil
    }
    deinit{fileSource?.cancel();parentSource?.cancel();later?.cancel()}
    private func observe(_ fd:Int32)->DispatchSourceFileSystemObject?{
        guard fd>=0 else{return nil}
        let source=DispatchSource.makeFileSystemObjectSource(fileDescriptor:fd,eventMask:[.write,.extend,.rename,.delete,.attrib,.revoke],queue:.main)
        source.setCancelHandler{ Darwin.close(fd) }
        source.setEventHandler { [weak self] in
            guard let self else{return}
            self.later?.cancel()
            let job=DispatchWorkItem{[weak self] in
                guard let self,!self.stopped else{return}
                self.rebind()
                self.handler()
            }
            self.later=job
            DispatchQueue.main.asyncAfter(deadline:.now()+0.32,execute:job)
        }
        source.resume()
        return source
    }
    private func rebind(){
        let ino=((try? FileManager.default.attributesOfItem(atPath:url.path))?[.systemFileNumber] as? NSNumber)?.uint64Value
        if ino != identity || fileSource==nil {
            fileSource?.cancel();identity=ino;fileSource=observe(Darwin.open(url.path,O_EVTONLY|O_CLOEXEC))
        }
    }
}
