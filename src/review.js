// Selection is per submission. The green overlay is separate from doc.raw,
// the review log and the document passed to Orca.
function validMarks(list,value){
 if(!value||!Array.isArray(list))return []
 return list.filter(m=>m&&Number.isInteger(m.start)&&m.start>=0&&(m.detached||m.start<=value.raw.length)&&
  typeof m.before==='string'&&typeof m.after==='string'&&(m.detached||value.raw.startsWith(m.after,m.start)))
}
function resetReview(saved,value){
 mac.skipped=new Set();mac.reports=Array.isArray(saved?.reports)?saved.reports:[]
 mac.unread=validMarks(saved?.unread,value);mac.currentMark=null
}
function selectionControls(){
 const all=ordered().filter(n=>!n.detached&&!mac.batch?.selected.has(n.id))
 const holder=$('#batch')
 if(!holder)return
 const update=()=>{
  const n=all.filter(x=>!mac.skipped.has(x.id)).length
  const total=all.length
  holder.disabled=batchBusy()||!n||!!mac.lookup
  holder.title=mac.batch?'正在写改文，可继续添加批注':mac.inflight?'当前会话正在处理消息，可在新会话里提交批注':'处理本次勾选的批注'
  holder.innerHTML=mac.batch?'正在处理 '+mac.batch.count+' 条批注':(n===total?'统一处理 '+n+' 条批注':'处理选中的 '+n+' 条批注')+' '+icon('arrow')
  const title=$('#pickedCount')
  if(title)title.textContent='已选 '+n+' / '+total
  const pick=$('#pickAll')
  if(pick){pick.checked=!!n&&n===total;pick.indeterminate=n>0&&n!==total}
 }
 if(tab==='notes'&&all.length){
  const top=panel.querySelector('.subhead')
  top.innerHTML='<label class="line"><input type="checkbox" id="pickAll">全选</label><span id="pickedCount"></span>'
  $('#pickAll').onchange=e=>{
   for(const n of all)e.target.checked?mac.skipped.delete(n.id):mac.skipped.add(n.id)
   for(const c of $$('[data-pick]:enabled'))c.checked=e.target.checked
   update()
  }
 }
 const rows=tab==='talk'?$$('.queueitem'):$$('.card[data-id]')
 for(const row of rows){
  const n=noteBy(row.dataset.id)
  if(!n||n.detached)continue
  const box=document.createElement('input');box.type='checkbox';box.dataset.pick=n.id
  box.checked=!mac.skipped.has(n.id);box.disabled=!!mac.batch?.selected.has(n.id)
  box.setAttribute('aria-label','本次处理批注 '+n.id)
  box.onchange=()=>{box.checked?mac.skipped.delete(n.id):mac.skipped.add(n.id);update()}
  const item=tab==='talk'?row:row.querySelector('.excerpt')
  const div=document.createElement('div');div.className='pickRow'
  item.before(div);div.append(box,item)
  if(tab==='talk'){
   const done=document.createElement('button');done.className='resolveMini';done.dataset.resolve=n.id
   done.innerHTML=icon('ok');done.title='标记为已解决';done.setAttribute('aria-label','标记批注 '+n.id+' 为已解决')
   done.disabled=!!mac.batch?.selected.has(n.id)
   done.onclick=()=>resolveNote(n.id)
   div.append(done)
  }
 }
 if(tab==='talk'&&$('#allNotes'))$('#allNotes').querySelector('.mini').innerHTML='勾选批注 '+icon('jump')
 update()
}
function shiftMarks(list,a,b,len){
 return list.flatMap(m=>{
  if(m.detached)return [m]
  if(m.start+m.after.length<=a&&m.start<a)return [m]
  if(m.start>=b)return [{...m,start:m.start+len-(b-a)}]
  // A hand edit replaces the affected machine suggestion. Never roll it back blindly.
  return []
 })
}
function moveUnread(a,b,len){mac.unread=shiftMarks(mac.unread,a,b,len)}
function registerChanges(before,next,known){
 const edits=[...(known||diffSpans(before.raw,next.raw))].sort((a,b)=>b.a-a.a)
 let list=mac.unread.slice()
 for(const e of edits){
  list=shiftMarks(list,e.a,e.b,e.value.length)
  const log=next.log.find(m=>m.rev===next.rev&&m.after===e.value&&m.before===e.old)
  list.push({id:freshID(),start:e.a,before:e.old,after:e.value,rev:next.rev,
   source:e.source||log?.source||'',body:e.body||log?.body||''})
 }
 mac.unread=validMarks(list,next).sort((a,b)=>a.start-b.start)
 mac.currentMark=null
}
function paintUnread(atoms){
 const ranges=(mac.unread||[]).filter(m=>!m.detached)
 if(!ranges.length)return
 const walk=document.createTreeWalker(article,NodeFilter.SHOW_TEXT),nodes=[]
 let node
 while(node=walk.nextNode())if(node._source!=null)nodes.push(node)
 const found=new Set()
 function decorate(child,m,extra=''){
  const el=document.createElement('span');el.className='editedText '+extra
  el.dataset.changeId=m.id;found.add(m.id)
  if(child)el.append(child)
  return el
 }
 for(const t of nodes){
  const start=t._source,end=start+t.length
  const hits=ranges.filter(m=>m.start<end&&m.start+m.after.length>start&&m.after)
  if(!hits.length)continue
  const frag=document.createDocumentFragment()
  let pos=start
  function piece(to,m){
   if(to<=pos)return
   const v=document.createTextNode(doc.raw.slice(pos,to));v._source=pos
   frag.append(m?decorate(v,m):v);pos=to
  }
  for(const m of hits){
   piece(Math.max(start,m.start))
   piece(Math.min(end,m.start+m.after.length),m)
  }
  piece(end);t.replaceWith(frag)
 }
 for(const {el,a,b} of atoms){
  const hit=ranges.find(m=>m.after&&m.start<b&&m.start+m.after.length>a)
  if(!hit)continue
  const wrapper=decorate(null,hit,el.matches('.imgAlt,.figure,div.formula,pre')?'editedBlock':'')
  el.replaceWith(wrapper);wrapper.append(el)
 }
 for(const m of ranges)if(!found.has(m.id)){
  // No remaining glyph (deletion or Markdown-only change): a green caret at the boundary.
  const w=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
  let t,inserted=false
  const marker=decorate(null,m,'editPoint')
  marker.title=m.after?'格式已更新':'已删除：'+clip(m.before,80)
  while(t=w.nextNode()){
   if(t._source==null||t._source>m.start||t._source+t.length<m.start)continue
   const rest=t.splitText(m.start-t._source);rest._source=m.start
   rest.before(marker);inserted=true;break
  }
  if(!inserted){
   const block=mappedBlocks.find(g=>g.hi>=m.start)
   if(block)block.el.prepend(marker);else article.append(marker)
  }
 }
}
function markElement(mark){return article.querySelector('[data-change-id="'+CSS.escape(String(mark.id))+'"]')}
function clearUnreadMarks(id){
 const sel=id?'[data-change-id="'+CSS.escape(String(id))+'"]':'[data-change-id]'
 const els=[...article.querySelectorAll(sel)].reverse()
 for(const el of els){
  if(el.classList.contains('editPoint'))el.remove()
  else unwrapElement(el)
 }
 if(els.length)mergeAdjacentText(article)
}
function placeChecks(){
 if(!mac.unread?.length||sourceMode)return
 const host=$('#markers'),top=$('.measure').getBoundingClientRect().top
 const taken=[...host.children].map(b=>parseFloat(b.style.top))
 const rects=mac.unread.map(m=>({m,r:markElement(m)?.getClientRects()[0]}))
 const frag=document.createDocumentFragment()
 for(const {m,r} of rects){
  if(!r)continue
  let y=r.top-top-2
  while(taken.some(t=>Math.abs(t-y)<26))y+=27
  taken.push(y)
  const b=document.createElement('button')
  b.className='marker confirmEdit';b.innerHTML=icon('ok')
  b.style.top=y+'px';b.title='确认此处，清除绿标'
  b.setAttribute('aria-label',b.title);b.onclick=()=>confirmEdits(m.id)
  frag.append(b)
 }
 host.append(frag)
}
function jumpChange(m){
 if(sourceMode)changeView(false)
 const el=markElement(m)
 if(!el){if(m.detached)showTab('review');return}
 openGlossaryAt(el)
 readingLock=null
 mac.currentMark=m.id
 const y=el.getBoundingClientRect().top-paper.getBoundingClientRect().top
 paper.scrollTop+=y-paper.clientHeight*.32
 el.animate?.([{backgroundColor:'#89dfae'},{backgroundColor:'#ccf2d9'}],{duration:650})
 reviewStrip()
}
function moveChange(delta){
 const list=mac.unread
 if(!list.length)return
 const i=list.findIndex(m=>m.id===mac.currentMark)
 jumpChange(list[i<0?(delta>0?0:list.length-1):(i+delta+list.length)%list.length])
}
function reviewStrip(){
 $('#editStrip')?.remove()
 if(!mac.unread?.length||!$('#status'))return
 const i=mac.unread.findIndex(m=>m.id===mac.currentMark)
 $('#status').insertAdjacentHTML('afterbegin',`<div id="editStrip">
 <button id="prevEdit" title="上一处改动" aria-label="上一处改动">‹</button>
 <button id="locEdit">${i<0?mac.unread.length+' 处改动':(i+1)+' / '+mac.unread.length}</button>
 <button id="nextEdit" title="下一处改动" aria-label="下一处改动">›</button>
 <button id="confirmAll">${icon('ok')}全部确认</button></div>`)
 $('#prevEdit').onclick=()=>moveChange(-1)
 $('#nextEdit').onclick=$('#locEdit').onclick=()=>moveChange(1)
 $('#confirmAll').onclick=()=>confirmEdits()
}
function confirmEdits(id){
 mac.unread=id?mac.unread.filter(m=>m.id!==id):[]
 mac.currentMark=null
 clearUnreadMarks(id)
 markers()
 reviewStrip()
 if(tab==='review')renderPanel()
 checkpoint()
}
async function revertOne(id){
 if(mac.batch||mac.committing)return
 if(sourceMode)changeView(false)
 const m=mac.unread.find(x=>x.id===id)
 if(!m||m.detached||!doc.raw.startsWith(m.after,m.start))return
 const end=m.start+m.after.length,next=structuredClone(doc)
 reanchor(next,m.start,end,m.before)
 next.rev++
 next.log.unshift({rev:next.rev,before:m.after,after:m.before,source:'单处撤回'})
 if(!validate(next))return
 await finishBatch(new Map(),stamp(),{next,count:1,overlap:0,revert:m})
}
function reviewControls(){
 reviewStrip()
 if(tab!=='review')return
 const changes=mac.unread||[]
 if(changes.length){
  const wrap=document.createElement('div')
  wrap.innerHTML='<div class="subhead">本轮改动</div>'
  changes.forEach((m,i)=>{
   const card=document.createElement('div');card.className='card newCard'
   card.innerHTML=`<div class="row"><b>${i+1}</b><span>${esc(m.source)}</span><span class="space"></span><button class="locate">定位 ${icon('jump')}</button></div>${m.body?'<div class="why">'+esc(m.body)+'</div>':''}
   <div class="after">${esc(clip(m.after||'〔删除〕'+m.before,150))}</div>
   <div class="row"><button class="revertOne" ${mac.batch?'disabled':''}>撤回此处</button><span class="space"></span><button class="confirmOne">${icon('ok')}确认</button></div>`
   if(m.detached){
    card.querySelector('.locate').textContent='外部已改写'
    card.querySelector('.locate').disabled=true;card.querySelector('.revertOne').disabled=true
   }
   card.querySelector('.locate').onclick=()=>jumpChange(m)
   card.querySelector('.revertOne').onclick=()=>revertOne(m.id)
   card.querySelector('.confirmOne').onclick=()=>confirmEdits(m.id)
   wrap.append(card)
  })
  panel.prepend(wrap)
 }
 if(mac.reports?.length){
  const reports=document.createElement('div')
  reports.innerHTML=mac.reports.slice(0,5).map(r=>`<details class="replyReport"><summary>${esc(r.source)} · 第 ${r.rev} 版处理说明</summary><div class="rich">${md.render(r.text)}</div></details>`).join('')
  panel.prepend(reports);queueMath()
 }
}
