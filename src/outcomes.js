// Project batches carry a nonce-bound sheet. No code in this file parses
// the assistant's prose, infers intent from the comment or scores proximity.
function readResultSheet(req,text){
 const ids=req.target
 const fail=detail=>new Map([...ids].map(id=>[id,{id,status:'check',detail}]))
 let sheet
 try{sheet=JSON.parse(text)}catch{return fail('没有收到完整的结果单。')}
 if(!req.batchID||sheet?.schema!==1||sheet.batch!==req.batchID||sheet.version!==req.version||!Array.isArray(sheet.items))
  return fail('结果单与本轮批次或文稿版本不符。')
 const rows=new Map()
 for(const row of sheet.items){
  if(!row||!ids.has(row.id))continue
  if(rows.has(row.id)){rows.set(row.id,{id:row.id,status:'check',detail:'同一编号有多条结果。'});continue}
  const evidence=typeof row.evidence==='string'?row.evidence:''
  const detail=clip(evidence.trim(),400)
  if(row.status==='open')rows.set(row.id,{id:row.id,status:'open',detail:detail||'助手未完成这条批注。'})
  else if(row.status==='done'&&detail)rows.set(row.id,{id:row.id,status:'done',evidence})
  else rows.set(row.id,{id:row.id,status:'check',detail:row.status==='check'&&detail?detail:'本条结果缺少明确的状态或改动依据。'})
 }
 for(const id of ids)if(!rows.has(id))rows.set(id,{id,status:'check',detail:'结果单缺少这个编号。'})
 return rows
}

// Use original Markdown coordinates, not rendered text, line estimates or
// terms from the annotation. A witness can span the trimmed edge of a diff.
// A repeated passage that merely stayed in place is not a change.
function witnessIndex(change,changedImages,req){
 const {base,revised,spans,after,images}=change
 const aliases=imageAliases(after,req)
 const cache=new Map()
 function find(text){
  const file=aliases(text)
  if(file&&changedImages.has(file))return {file}
  if(file&&images.has(file)){
   const pic=after.find(p=>p.path===file)
   return {file,edit:spans.find(s=>s.a<pic.b&&s.b>pic.a)?.edit}
  }
  if(!spans.length)return
  const piece=base.raw.includes('\r\n')?normalLF(text).replace(/\n/g,'\r\n'):normalLF(text)
  function hits(raw,old){
   let at=0,count=0,i=0,first=null
   while((at=raw.indexOf(piece,at))>=0){
    const end=at+piece.length
    count++
    while(i<spans.length&&(old?spans[i].edit.b:spans[i].b)<=at)i++
    for(let j=i;!first&&j<spans.length;j++){
     const s=spans[j],{a,b}=old?s.edit:s
     if(a>=end)break
     if(b>a)first=s.edit
    }
    at=end
   }
   return {count,first}
  }
  const now=hits(revised,false),prior=hits(base.raw,true)
  if(now.count>prior.count&&now.first)return {edit:now.first}
  if(now.count<prior.count&&prior.first)return {edit:prior.first}
  if(now.first&&prior.first&&now.first!==prior.first)return {edit:now.first}
 }
 return evidence=>{
  if(!cache.has(evidence))cache.set(evidence,find(evidence))
  return cache.get(evidence)
 }
}
async function projectReview(req,res,changedImages){
 const change=revisionDelta(res.revised,req)
 const rows=readResultSheet(req,res.resultSheet)
 // Handwritten proposals stay local. Verify the assistant's evidence against
 // its own working copy, never against edits we subsequently add ourselves.
 const manual=new Set(req.base.notes.filter(n=>req.selected.has(n.id)&&!req.target.has(n.id)&&ready(n)).map(n=>n.id))
 let published=change
 if(manual.size){
  const local=computeBatch(new Map(),req.version,req.base,manual)
  const merged=combineVersions(req.base.raw,local.next.raw,change.revised)
  if(merged===null)throw Error('手写改文和助手修改了同一处，已保留文稿和批注。')
  published=revisionDelta(merged,req)
  for(const id of manual){
   const n=req.base.notes.find(n=>n.id===id)
   const applied=!local.next.notes.some(x=>x.id===id)
   const edit=published.edits.find(e=>e.a<boundEnd(n)&&e.b>n.start||e.a===e.b&&e.a>=n.start&&e.a<=boundEnd(n))
   if(applied&&edit)edit.source=n.source||'手写'
   rows.set(id,applied?{id,status:'done',detail:'已应用手写改文。',edit}:{id,status:'open',detail:'手写改文范围重叠。'})
  }
 }
 // This check concerns the deliverable only. It never closes a note.
 const needDrawing=figureIntent(req.question||'')||change.base.notes.some(n=>rows.get(n.id)?.status==='done'&&figureIntent(n.body))
 const hashes=await verifyRevisionImages(published,changedImages,needDrawing)
 for(const path of changedImages)if(hashes[path]===req.beforeHashes?.[path])changedImages.delete(path)
 const witness=witnessIndex(change,changedImages,req)
 for(const row of rows.values()){
  if(!req.target.has(row.id)||row.status!=='done')continue
  const proof=witness(row.evidence)
  if(proof){
   row.edit=proof.edit&&published!==change?published.edits.find(e=>e.old===proof.edit.old&&e.value===proof.edit.value):proof.edit
   row.detail=clip(row.evidence,160)
  }else{
   row.status='check'
   row.detail='助手标为完成，未在本轮改动中核实「'+clip(row.evidence,100)+'」。'
  }
 }
 return {next:{raw:published.revised},edits:published.edits,rows,hashes,assetChanged:changedImages.size>0}
}

// A note may shift as the user types. Only consume the submitted version,
// never a changed request or a new note at the same offset.
function sameRequest(before,now){
 if(!before||!now||before.detached||now.detached||before.quote!==now.quote||
    before.body!==now.body||before.after!==now.after||needsCheck(now))return false
 const r=before.region,s=now.region
 return ['path','x','y','w','h','width','height'].every(k=>r?.[k]===s?.[k])&&
  JSON.stringify(before.attachments||[])===JSON.stringify(now.attachments||[])
}
function recordOutcomes(req,result,next,edits){
 const batchID=req.batchID||req.nonce
 if(!batchID||next.batches?.some(b=>b.id===batchID))throw Error('本批次已处理或编号无效，未重复写入。')
 const earlier=new Map(req.base.notes.map(n=>[n.id,n]))
 const latest=new Map(next.notes.map(n=>[n.id,n]))
 const items=[],closed=new Set()
 let localEdits
 for(const id of req.selected){
  const submitted=earlier.get(id),note=latest.get(id)
  if(!submitted)throw Error('批注编号不属于本轮文稿，已停止。')
  const row=result.rows.get(id)
  if(!row)throw Error('缺少批注处理记录，已停止。')
  let {status,detail}=row,changeID
  const same=sameRequest(submitted,note)&&(submitted.start===note.start||
   translatedAnchor(req.base.raw,next.raw,submitted.start,submitted.quote,localEdits??=differences(req.base.raw,next.raw))?.start===note.start)
  if(!same){
   status='open';detail='提交后批注发生变化，未处理新内容。'
  }else if(status==='done'){
   closed.add(id)
   if(row.edit){
    const matched=edits===result.edits?row.edit:edits.find(e=>e.old===row.edit.old&&e.value===row.edit.value)
    if(matched){
     matched.body=[matched.body,note.body].filter(Boolean).join(' · ')
     changeID=matched.changeID??=freshID()
    }
   }
  }else{
   note.outcome={batch:batchID,status,detail}
  }
  items.push({id,status,detail,body:clip(submitted.body||'附图批注',300),changeID})
 }
 next.notes=next.notes.filter(n=>!closed.has(n.id))
 const batch={id:batchID,rev:next.rev,source:names[req.provider],items}
 next.batches=[batch,...(next.batches||[])]
 return batch
}
function batchSummary(batch){
 return [['done','已解决'],['open','未完成'],['check','待核对']].map(([key,label])=>{
  const n=batch.items.filter(x=>x.status===key).length
  return n?label+' '+n+' 条':''
 }).filter(Boolean).join(' · ')
}
