// One click = one model task and one atomic write. Orca edits a temporary sibling. The original is committed by Margin.
function batchButton(allowDuplicate=false){
 if(batchBusy()||mac.committing||mac.syncing)return
 if(mac.remote)return syncExternal().then(ok=>{if(ok)return batchButton()})
 if(mac.lookup)return toast('正在定位项目，请稍后重试。')
 if(sourceMode)changeView(false)
 const pending=selectedPending()
 if(allowDuplicate!==true&&mac.recoveries?.some(r=>matchesRecovery(r)&&r.targets.some(id=>pending.some(n=>n.id===id))))return reviewRecovery(true)
 if(!pending.length){
  if(ordered().some(n=>ready(n)&&!mac.skipped.has(n.id)))return finishBatch(new Map(),stamp())
  showTab('notes');toast('请先为已移动的原文重新定位。');return
 }
 if(!connected())return nativeSettings()
 const request=prepare('batch',hasChatMaterial()?'':draft)
 if(request.blocked)return toast('本轮涉及的原句过长，请拆分批注。')
 if(request.region&&!activeProject())return toast('图片局部修改需要本地文件工具。请在 Orca 项目中打开文稿。')
 if(request.drawing&&!activeProject())return toast('绘图需要本地文件工具。请在 Orca 项目中打开文稿。')
 return nativeRun('batch',request.text)
}
function nativeContext(){contextOptions()}
function parseBatch(text,req,target,open=new Map()){
 const base=req.base||doc
 if(stamp(base)!==req.version)throw Error('等待期间文稿或批注发生了变化。未写入，请重新提交。')
 let packet
 try{packet=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}catch{throw Error('助手未返回有效的修改，保留了原文和批注。')}
 if(packet.version!==req.version||!Array.isArray(packet.changes))throw Error('返回版本不一致或格式错误，未改动原文。')
 const proposed=new Map(),seen=new Set()
 for(const c of packet.changes){
  if(!c||!target.has(c.id))continue
  if(seen.has(c.id)){proposed.delete(c.id);open.delete(c.id);continue}
  seen.add(c.id)
  const n=base.notes.find(x=>x.id===c.id)
  if(!n||n.detached||ready(n)||!base.raw.startsWith(n.quote,n.start)||(c.before!=null&&c.before!==n.quote))continue
  if(c.status==='open'){
   open.set(c.id,typeof c.why==='string'&&c.why.trim()?clip(c.why,400):'助手未完成这条批注。')
   continue
  }
  if(c.status!=null&&c.status!=='done')continue
  if(typeof c.after!=='string'||c.after===n.quote||c.after.includes('\0'))continue
  if(!c.after.trim()&&!/删除|删掉|删去|移除|去掉|delete|remove/i.test(n.body))continue
  const after=base.raw.includes('\r\n')?c.after.replace(/\r?\n/g,'\r\n'):c.after
  proposed.set(c.id,{after,source:names[req.provider],why:typeof c.why==='string'?c.why:''})
 }
 return proposed
}
function computeBatch(proposals,version,base=doc,selected=null){
 if(version!==stamp(base)||!validate(base))throw Error('原文或批注位置已变化，未修改。')
 const next=structuredClone(base)
 for(const n of next.notes)if(proposals.has(n.id))Object.assign(n,proposals.get(n.id))
 const pool=next.notes.filter(n=>ready(n)&&(selected?selected.has(n.id):!mac.skipped.has(n.id)))
 const apply=pool.filter(n=>!pool.some(other=>n!==other&&overlap(other,n))).sort((a,b)=>b.start-a.start)
 if(!apply.length){
  if(pool.length)throw Error('改动范围重叠。合并或调整相应批注后再处理。')
  throw Error('没有可应用的改文。已保留原文和批注。')
 }
 next.rev++
 for(const n of apply){
  if(!next.raw.startsWith(n.quote,n.start))throw Error('改动范围不一致，已停止。')
  reanchor(next,n.start,boundEnd(n),n.after,n.id)
  next.notes=next.notes.filter(k=>k.id!==n.id)
  next.log.unshift({rev:next.rev,before:n.quote,after:n.after,body:n.body,source:n.source||'手写'})
 }
 if(!validate(next))throw Error('原文位置校验失败，已停止。')
 return {next,edits:apply.map(n=>({a:n.start,b:boundEnd(n),old:n.quote,value:n.after,source:n.source,body:n.body}))}
}
async function applyReply(req,res){
 req.recovery=res.recovery
 reportProgress(req.nonce,'正在核对 '+req.count+' 条批注和原句')
 const report=req.workspace&&res.text?{rev:doc.rev,source:names[req.provider],text:res.text}:null
 const changedImages=new Set()
 if(req.workspace&&req.beforeHashes){
  try{
   const paths=Object.keys(req.beforeHashes).filter(p=>req.beforeHashes[p])
   const afterHashes=await bridge('imageHash',{paths})
   for(const p of paths)if(afterHashes?.[p]&&afterHashes[p]!==req.beforeHashes[p])changedImages.add(p)
  }catch{}
 }
 if(req.legacy&&res.revised===req.raw)return applyLegacyNoText(req,res,changedImages,report)
 const open=new Map()
 const proposals=req.workspace?new Map():parseBatch(res.text,req,req.target,open)
 let edits
 if(req.legacy)edits=await fileChanges(res.revised,req,req.target,changedImages,res.text)
 else if(req.workspace)edits=await projectReview(req,res,changedImages)
 else{
  const any=proposals.size||req.base.notes.some(n=>ready(n)&&req.selected.has(n.id))
  edits=any?computeBatch(proposals,req.version,req.base,req.selected):{next:req.base,edits:[]}
  // Standalone proposals already have versioned IDs and exact replacements.
  // Only the replacements actually applied qualify, not all proposed changes.
  edits.rows=new Map()
  for(const id of req.selected){
   const applied=!edits.next.notes.some(n=>n.id===id)
   const reason=open.get(id)||(proposals.has(id)||!req.target.has(id)?'改动范围重叠。':'')
   const row=applied?{id,status:'done',detail:'已应用对应改文。'}:
    reason?{id,status:'open',detail:reason}:{id,status:'check',detail:'没有收到本条可核对的改文。'}
   edits.rows.set(id,row)
  }
 }
 // Don't replace an annotation being typed or interrupt an input method.
 while(dialog.open||mac.composing||mac.typing||mac.syncing||mac.committing){
  if(req.canceled||req.key!==mac.key)throw Error('已停止。')
  reportProgress(req.nonce,dialog.open?'关闭弹窗后更新正文':'正在等待输入完成')
  await new Promise(done=>setTimeout(done,100))
 }
 if(req.canceled||req.key!==mac.key)throw Error('已停止。')
 if(mac.remote)throw Error('文件已在外部更新。请先迁移批注，再处理本轮。')
 if(sourceMode)commitSource(true)
 const computed=mergeReply(req,edits)
 if(report)computed.report={...report,rev:computed.next.rev,batchID:computed.batch?.id}
 await finishBatch(proposals,stamp(),computed,req)
 if(req.thread===mac.thread&&computed.batch)toast(batchSummary(computed.batch))
}
// Apply just the assistant's edits to the latest document. The version in
// the response describes the submitted snapshot, never the current sidebar.
function mergeReply(req,result){
 const {base,selected}=req
 const raw=combineVersions(base.raw,doc.raw,result.next.raw)
 if(raw===null)throw Error('你和助手改到了同一处。已保留你的编辑和批注，请重新提交。')
 const next=structuredClone(doc)
 if(raw!==doc.raw||result.assetChanged)next.rev++
 const edits=doc.raw===base.raw?result.edits:diffSpans(doc.raw,raw)
 let batch
 if(result.rows)batch=recordOutcomes(req,result,next,edits)
 // Legacy recovery tickets predate the per-ID decision ledger.
 if(!result.rows&&result.next.notes){
  const applied=new Set(base.notes.filter(n=>selected.has(n.id)&&!result.rows?.has(n.id)&&
    !result.next.notes.some(r=>r.id===n.id)).map(n=>n.id))
  next.notes=next.notes.filter(n=>!applied.has(n.id)||!sameRequest(base.notes.find(b=>b.id===n.id),n))
 }
 for(const e of [...edits].sort((a,b)=>b.a-a.a)){
  e.source ||= names[req.provider]
  e.body ??= result.edits.find(old=>old.value===e.value&&old.old===e.old)?.body||''
  reanchor(next,e.a,e.b,e.value)
  next.log.unshift({rev:next.rev,before:e.old,after:e.value,source:e.source,body:e.body})
 }
 if(next.raw!==raw||!validate(next))throw Error('合并未完成，原稿和批注已保留。')
 return {next,edits,batch,hashes:result.hashes}
}
async function finishBatch(proposals,version,computed=null,req=null){
 if(mac.committing){if(req)throw Error('正在保存上一轮，工作稿已保留。');return}
 let writing=false
 try{
  const {next,edits}=computed||computeBatch(proposals,version)
  if(version!==stamp()||req?.canceled)throw Error('本轮已取消或原文发生变化。')
  const before=doc, priorDisk=mac.raw, wrote=mac.writable
  const unreadBefore=structuredClone(mac.unread)
  const undoRecord={unreadBefore,before,after:JSON.stringify(next),diskBefore:wrote?priorDisk:null,auto:true}
  const focus=document.activeElement
  const view=sourceMode?editPosition():readPosition()
  const selection=sourceMode?[sourceBox.selectionStart,sourceBox.selectionEnd].map(i=>rawIndex(doc.raw,i)):null
  const moves=[...(edits||diffSpans(before.raw,next.raw))].sort((a,b)=>a.a-b.a)
  if(view){view.offset=remapOffset(view.offset,moves);delete view.readerTop}
  const m=computed?.revert
  const unread=m?shiftMarks(mac.unread.filter(x=>x.id!==m.id),m.start,m.start+m.after.length,m.before.length):nextMarks(before,next,edits)
  const reports=computed?.report?[computed.report,...mac.reports]:mac.reports
  mac.committing=true;$('#work').inert=true
  if(wrote){
   if(!await flushDocument())throw Error("保存未完成。")
   if(version!==stamp()||req?.canceled||mac.remote)throw Error('文稿或批注已变化，本轮未写入。')
   undoRecord.diskBefore=mac.raw
   writing=true
   if(req)reportProgress(req.nonce,'正在备份并写入文稿')
   next.chat=doc.chat
   const state=serialize({doc:next,unread,reports,undo:lastAuto(undoRecord),readPos:sourceMode?null:view,editPos:sourceMode?view:null})
   mac.publishing=true
   await bridge('commit',{text:next.raw,recovery:req?.recovery||'',state,hashes:computed?.hashes||{}})
   mac.raw=next.raw
   mac.publishing=false
  }
  historyStack.push(undoRecord)
  mac.unread=unread;mac.currentMark=null;mac.reports=reports
  next.chat=doc.chat
  doc=next;focusId=0;chosen=new Set([...chosen].filter(id=>noteBy(id)&&ready(noteBy(id))));mac.images.clear()
  if(!req){mac.skipped.clear();tab='talk';mac.error=''}
  mac.publishing=false;mac.committing=false;$('#work').inert=false
  if(sourceMode)sourceBox.value=doc.raw
  renderDoc();refreshSidebar()
  if(sourceMode){
   alignEditor(view)
   const [a,b]=selection.map(i=>rawToText(remapOffset(i,moves)))
   sourceBox.setSelectionRange(a,b);sourcePosition()
  }else alignReader(view)
  if(focus?.isConnected&&focus!==document.body)focus.focus({preventScroll:true})
  else if(sourceMode&&focus!==sourceBox)sourceBox.blur()
  await checkpoint()
 }catch(e){
  mac.publishing=false;mac.committing=false;$('#work').inert=false
  if(req)throw e
  if(writing){
   // Keep proposals recoverable even when the disk file has changed.
   for(const n of doc.notes)if(proposals.has(n.id))Object.assign(n,proposals.get(n.id))
   mac.error=issue(e)+' 建议已留在本地，请检查文件。'
   renderPanel();await checkpoint()
  }else {mac.error=issue(e);renderPanel()}
 }
}
async function undoBatch(last){
 if(mac.batch||mac.committing)return
 mac.committing=true;$('#work').inert=true
 try{
  const previous=new Set((last.before.batches||[]).map(b=>b.id))
  const reports=mac.reports.filter(r=>!r.batchID||previous.has(r.batchID))
  if(last.diskBefore!==null){
   if(!mac.writable||mac.raw!==doc.raw)throw Error('当前稿件已改变，请先保留改动再恢复。')
   if(!await checkpoint())throw Error('保存未完成，已暂停撤销。')
   const restored={...last.before,chat:doc.chat}
   const state=serialize({doc:restored,reports,unread:last.unreadBefore||[],undo:lastAuto(historyStack.at(-2)||null),chosen:[],tab:'notes'})
   mac.publishing=true
   await bridge('commit',{text:last.diskBefore,state})
   mac.raw=last.diskBefore
   mac.publishing=false
  }
  const chat=doc.chat
  mac.reports=reports
  historyStack.pop();doc=last.before;doc.chat=chat
  mac.unread=last.unreadBefore||[];mac.error='';chosen.clear();mac.skipped.clear();tab='notes';focusId=0
  renderDoc();renderPanel();await checkpoint()
  toast('已撤销，恢复原文和批注。')
 }catch(e){mac.error=issue(e);renderPanel()}
 finally{mac.publishing=false;mac.committing=false;$('#work').inert=false}
}
function lastAuto(x=historyStack.at(-1)){
 return x?.auto?{before:x.before,diskBefore:x.diskBefore,unreadBefore:x.unreadBefore}:null
}
