// A job keeps its original document, conversation and model even when the
// user navigates away. Resolve the actual chat again after every async wait:
// edits, undo and external merges can replace the document object.
bottom.addEventListener('compositionstart',e=>{if(e.target.id==='prompt')mac.typing=true})
bottom.addEventListener('compositionend',()=>{mac.typing=false})
bottom.addEventListener('focusout',()=>{mac.typing=false})
function conversation(id){
 if(id!==mac.thread)return mac.threads.find(t=>t.id===id)
 return {
  chat:doc.chat,linked:mac.linked,
  get draft(){return draft},set draft(s){draft=s},
  get draftImages(){return draftImages},set draftImages(pics){draftImages=pics},
  get draftSkills(){return draftSkills},set draftSkills(skills){draftSkills=skills},
  get draftFiles(){return draftFiles},set draftFiles(files){draftFiles=files},
  get ref(){return ref},set ref(s){ref=s},
  set error(s){mac.error=s}
 }
}
function updateHistoryStatus(){
 const history=$('#archives')
 if(history){
  const running=mac.threads.filter(s=>mac.jobs.has(s.id)).length
  const recent=mac.threads.some(s=>s.fresh)
  history.classList.toggle('activity',!!running||recent)
  history.title='历史会话'+(running?' · '+running+' 个处理中':'')+(recent?' · 有新结果':'')
  history.setAttribute('aria-label',history.title)
 }
 for(const row of $$('[data-prior]')){
  const s=mac.threads[+row.dataset.prior]
  if(!s)continue
  const req=mac.jobs.get(s.id)
  row.querySelector('.threadState').textContent=req?(req.canceled?'停止中':'处理中'):s.error?'需查看':s.fresh?'新结果':''
 }
}
function sendState(){
 const button=$('#send')
 if(!button)return
 const busy=mac.inflight
 const title=busy?.next?'已经排队一条消息':(busy?'排队发送给 ':'发送给 ')+providerName()
 button.classList.toggle('enqueue',!!busy)
 button.innerHTML=busy?(busy.next?'已排队':'排队'):icon('send')
 button.title=title;button.setAttribute('aria-label',title)
 button.disabled=!!busy?.next||!!busy?.canceled||mac.lookup||chatImports.has(draftImages)||(!draft.trim()&&!draftImages.length&&!draftFiles.length&&!draftSkills.length)
 $('#prompt').placeholder=busy?(busy.next?'继续写，草稿会保留…':'写下一条，回车排队发送…'):(hasChatMaterial()?'输入问题或改稿要求，也可以直接发送附件…':'提问、改稿，输入 / 引用技能…')
}
function restoreQuestion(t,i){
 const m=t.chat[i]
 if(!m)return
 if(!t.draft&&!t.ref&&!t.draftSkills?.length&&!t.draftFiles?.length&&!chatHasImages(t.draftImages||[])){
  t.chat.splice(i,1);t.draft=m.text;t.ref=m.ref||'';t.draftImages=m.attachments?.slice()||[];t.draftFiles=m.files?.slice()||[];t.draftSkills=copiedSkills(m.skills)
 }else{
  delete m.waiting;m.failed=true
 }
}
function messageActions(){
 for(const bubble of $$('.bubble[data-message]')){
  const i=+bubble.dataset.message,m=doc.chat[i]
  if(!m?.waiting&&!m?.failed)continue
  // An interrupted queue remains recoverable, but is never resent on reopen.
  const queued=m.waiting&&m.waiting===mac.inflight?.next?.nonce
  const action=document.createElement('button')
  action.className='messageAction'
  action.textContent=queued?'等待发送 · 取消':'未发送或未收到回复 · 放回输入框'
  action.onclick=()=>{
   if(queued){
    if(mac.inflight?.next?.nonce!==m.waiting)return
    mac.inflight.next=null
   }else if(draft||ref||draftSkills.length||hasChatMaterial())return toast('请先保留当前输入框中的内容。')
   restoreQuestion(conversation(mac.thread),i)
   refreshSidebar();$('#prompt').focus()
  }
  bubble.append(action)
 }
}
function refreshSidebar(scroll=false){
 const y=panel.scrollTop
 const atEnd=panel.scrollHeight-panel.clientHeight-y<32
 renderPanel()
 panel.scrollTop=tab==='talk'&&(scroll||atEnd)?panel.scrollHeight:y
}
function batchBusy(){return !!(mac.batch||mac.inflight||mac.recovering)}
function nativeRun(mode,text){
 const batch=mode==='batch',prior=mac.inflight
 if(mac.recovering||mac.committing||mac.syncing||(batch&&batchBusy())||prior?.next||prior?.canceled)return
 const keepChat=batch&&hasChatMaterial()
 const req={mode,text,nonce:freshID(),key:mac.key,thread:mac.thread,...selectedModel(),provider:who,
            label:choiceLabel(),isolated:mac.isolated,workspace:activeProject()?.selector||'',raw:doc.raw,question:keepChat?'':draft.trim(),quote:ref}
 req.skills=keepChat?[]:draftSkills.slice()
 req.editChat=!batch&&chatCanEdit()
 if(batch||req.editChat){
  req.base=structuredClone(doc);req.version=stamp()
  req.target=new Set();req.selected=new Set()
 }
 if(batch){
  req.selected=new Set(ordered().filter(n=>!n.detached&&!mac.skipped.has(n.id)).map(n=>n.id))
  const pending=selectedPending()
  req.target=new Set(pending.map(n=>n.id));req.count=req.target.size
  req.regionNotes=pending.filter(n=>n.region)
  req.references=pending.filter(hasAttachments).map(n=>({id:n.id,attachments:[...n.attachments]}))
  if(req.workspace){
   req.batchID=req.nonce
   req.directory=mac.directory;req.projectRoot=activeProject().path
   req.pictures=imageEntries(req.base.raw)
   req.imagePaths=noteImagePaths(pending,req.pictures)
  }
  if(!mac.topic)mac.topic='批注 · '+(pending[0]?.body||doc.name)
  mac.skipped.clear()
 }else{
  const m={from:-1,text:req.question,ref}
  if(req.skills.length)m.skills=req.skills
  if(draftImages.length){
   req.chatImages=draftImages.slice()
   m.attachments=req.chatImages
  }
  if(draftFiles.length){
   req.files=draftFiles.slice()
   m.files=req.files
  }
  draftFiles=[];draftImages=[]
  if(prior){
   prior.next=req;m.waiting=req.nonce
  }
  doc.chat.push(m)
  ref=''
 }
 if(!keepChat){draft='';draftSkills=[];closeSkills()}
 if(prior){
  refreshSidebar(true);$('#prompt')?.focus();checkpoint()
  return
 }
 return runJob(req)
}
async function runJob(req){
 const batch=req.mode==='batch'
 const {key,thread,nonce,provider,workspace}=req
 Object.assign(req,{steps:['准备发送'],updated:Date.now(),start:Date.now(),canceled:false})
 mac.jobs.set(thread,req)
 conversation(thread).error=''
 if(thread===mac.thread){
  refreshSidebar(!batch)
  if(!batch)$('#prompt')?.focus()
 }else updateHistoryStatus()
 let succeeded=false
 try{
  if(!await flushDocument(batch||req.editChat))throw Error(mac.remote?'请先迁移外部修改。':'请先确认文稿可以保存。')
  if(req.canceled||mac.key!==key)throw Error('本轮已停止。')
  if(!workspace&&!req.isolated&&!doc.sample){
   // Orca may have reopened or gained a workspace while this tab stayed open.
   await lookupProject()
   if(req.canceled||mac.key!==key||mac.lookup||mac.project||mac.lookupError)throw Error('项目状态有变化，尚未发送。请确认会话与项目。')
  }
  if(!workspace&&new TextEncoder().encode(req.text).length>180000)throw Error('本轮内容过长，请缩短问题。')
  let askText=req.text
  if(req.editChat&&!workspace)askText+=localEditInstructions(nonce)
  if(req.pictures?.length){
   // A request anchored in text can change an existing file elsewhere.
   // Only take backups for the targeted pictures, as before.
   const paths=[...new Set(req.pictures.map(p=>p.path))]
   req.beforeHashes=await bridge('imageHash',{paths,backupPaths:[...req.imagePaths.values()]}).catch(()=>({}))
  }
  if(batch&&workspace&&req.regionNotes?.length){
   const refs=await createRegionRefs(req.regionNotes)
   if(refs.length){
    req.tempRegionRefs=refs.map(r=>r.refPath)
    askText+='\n图片局部红框标注参考图（红框编号对应批注编号，任务结束后自动清理）：\n'+
     refs.map(r=>'- '+r.path+' -> '+r.refPath+'（含批注 '+r.ids.map(id=>'#'+id).join('、')+'）').join('\n')
   }
  }
  if(req.canceled||mac.key!==key)throw Error('本轮已停止。')
  const selection=batch||req.editChat?{version:req.version,targets:[...req.target],manual:[...req.selected].filter(id=>!req.target.has(id)),
   question:req.question,beforeHashes:req.beforeHashes||{}}:{}
  let res=await bridge('ask',{...selection,editChat:req.editChat,skills:req.skills.map(s=>s.id),files:req.files||[],references:req.references||[],chatImages:req.chatImages||[],text:askText,markdown:workspace?req.raw:'',nonce,model:req.model,
                                effort:req.effort,batch,workspace,thread,agent:agents[provider]})
  if(req.canceled||mac.key!==key)throw Error('本轮已停止。')
  const t=conversation(thread)
  if(workspace&&res.session)t.linked[linkKey(workspace,sessionKey(provider,req))]=res.session
  if(batch){
   await applyReply(req,res)
   await acknowledgeRevision(res.recovery)
  }
  else{
   if(req.editChat&&!workspace)res=localChatResult(req,res)
   let change
   try{change=await commitChatChanges(req,res)}
   catch(e){
    if(key===mac.key&&!req.canceled){
     appendChatAnswer(req,res,null,true)
     req.answered=true
    }
    throw e
   }
   appendChatAnswer(req,res,change)
   req.answered=true
   await acknowledgeRevision(res.recovery)
  }
  mac.lastRun={model:res.model,effort:req.effort,tokens:res.tokens,tools:res.tools,streamBytes:res.streamBytes}
  succeeded=true
 }catch(e){
  if(key!==mac.key)return
  if(workspace&&!req.canceled&&!mac.lookup&&!dialog.open)await lookupProject()
  if(key!==mac.key)return
  const t=conversation(thread)
  t.error=req.canceled?(workspace?'已停止等待，Orca 中的任务可能仍在运行。':'本轮已停止。'):issue(e)
  if(!batch){
   if(!req.answered)restoreQuestion(t,t.chat.length-(req.next?2:1))
  }
  else if(req.question||req.skills.length){
   if(!t.draft&&!t.draftSkills?.length&&!t.draftFiles?.length&&!chatHasImages(t.draftImages||[])){t.draft=req.question;t.draftSkills=req.skills.slice()}
   else t.chat.push({from:-1,text:req.question,skills:req.skills,failed:true})
  }
 }finally{
  if(req.tempRegionRefs?.length)bridge('cleanRegionRef',{paths:req.tempRegionRefs}).catch(()=>{})
  if(key===mac.key&&mac.jobs.get(thread)===req){
   const t=conversation(thread)
   mac.jobs.delete(thread)
   if(thread!==mac.thread)t.fresh=true
   if((batch||req.editChat)&&workspace&&!succeeded)await refreshRecoveries()
   const next=req.next
   if(next){
    const i=t.chat.findIndex(m=>m.waiting===next.nonce)
    if(i>=0){
     if(succeeded&&!req.canceled&&!mac.remote&&next.raw===doc.raw){
      delete t.chat[i].waiting
      return runJob(next)
     }
     restoreQuestion(t,i)
     if(succeeded)t.error='文稿已变更，排队的消息已保留，尚未发送。'
    }
   }
   if(thread===mac.thread||batch)refreshSidebar()
   updateHistoryStatus()
   await checkpoint()
  }
 }
}
