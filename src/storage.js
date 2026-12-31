// Serialize disk and review writes; the latest edit always goes last.
function resetWrites(){
 clearTimeout(mac.timer);clearTimeout(mac.deadline)
 mac.saveQueue=Promise.resolve(true);mac.needsSave=false;mac.composing=false;mac.deadline=0;mac.publishing=false
}
function schedule(){
 if(mac.loading||!mac.key)return
 clearTimeout(mac.timer)
 mac.timer=setTimeout(checkpoint,230)
}
function sourceEdited(){
 if(!mac.writable){schedule();return}
 mac.needsSave=true
 nativeStatus()
 if(mac.composing)return
 schedule()
 if(!mac.deadline)mac.deadline=setTimeout(checkpoint,950)
}
sourceBox.addEventListener('compositionstart',()=>mac.composing=true)
sourceBox.addEventListener('compositionend',()=>{mac.composing=false;sourceEdited()})
function checkpoint(){
 clearTimeout(mac.timer);clearTimeout(mac.deadline);mac.deadline=0
 if(!mac.key||!doc||mac.loading||mac.composing||mac.publishing)return Promise.resolve(true)
 const key=mac.key
 async function write(){
  if(mac.key!==key||mac.loading||mac.composing||mac.publishing)return true
  const text=doc.raw,revision=doc.rev,state=serialize()
  const saving=mac.writable&&!mac.remote&&mac.needsSave&&text!==mac.raw
  try{
   if(saving){
    await bridge('autosave',{text,state,revision})
    if(key!==mac.key)return true
    mac.raw=text
   }else if(state!==mac.last)await bridge('draft',{text:state})
   if(key===mac.key){
    mac.last=state
    if(doc.raw===text)mac.needsSave=false
    nativeStatus()
   }
   return true
  }catch(e){
   if(key===mac.key){
    if(saving)try{await bridge('draft',{text:state})}catch{}
    if(saving){
     try{await checkOutside()}catch{}
     if(mac.remote){nativeStatus();return false}
    }
    nativeStatus(true)
    if(mac.lastError!==issue(e))toast(issue(e))
    mac.lastError=issue(e)
   }
   return false
  }
 }
 mac.saveQueue=mac.saveQueue.then(write,write)
 return mac.saveQueue
}
async function flushDocument(force=true){
 if(mac.remote)return false
 if(force&&mac.writable&&doc.raw!==mac.raw)mac.needsSave=true
 if(!await checkpoint())return false
 if(mac.needsSave&&!mac.composing)return checkpoint()
 return !mac.needsSave
}
