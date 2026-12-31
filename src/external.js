// A review belongs to a canonical path. The disk revision is only a merge base.
// Source positions remain UTF-16 offsets even for emoji and CRLF documents.
function differences(base,next){
 if(base===next)return []
 let groups
 try{groups=diffSpans(base,next)}catch{return [{a:0,b:base.length,value:next}]}
 return groups.flatMap(h=>{
  if(!h.old||!h.value||h.old.length+h.value.length>12000)return [h]
  const parts=Diff.diffChars(h.old,h.value,{timeout:60,maxEditLength:900})
  if(!parts)return [h]
  let at=h.a,piece=null
  const edits=[]
  for(const p of parts){
   if(!p.removed&&!p.added){piece=null;at+=p.value.length;continue}
   if(!piece){piece={a:at,b:at,value:''};edits.push(piece)}
   if(p.removed){at+=p.value.length;piece.b=at}
   else piece.value+=p.value
  }
  return edits
 })
}
function combineVersions(base,local,disk){
 if(local===disk||local===base)return disk
 if(disk===base)return local
 if(typeof base!=='string')return null
 const ours=differences(base,local),extra=[]
 for(const remote of differences(base,disk)){
  let same=false
  for(const l of ours){
   if(remote.a===l.a&&remote.b===l.b&&remote.value===l.value){same=true;break}
   const conflict=l.a===l.b||remote.a===remote.b?
     l.a<=remote.b&&remote.a<=l.b:l.a<remote.b&&remote.a<l.b
   if(conflict)return null
  }
  if(!same)extra.push(remote)
 }
 let result=base
 for(const edit of [...ours,...extra].sort((a,b)=>b.a-a.a))
  result=result.slice(0,edit.a)+edit.value+result.slice(edit.b)
 return result
}
function remapOffset(offset,edits){
 let delta=0
 for(const e of edits){
  if(offset<e.a)break
  if(offset<e.b)return e.a+delta+Math.min(offset-e.a,e.value.length)
  delta+=e.value.length-(e.b-e.a)
 }
 return Math.max(0,offset+delta)
}
function translatedAnchor(old,next,start,quote,edits){
 if(!quote)return {start:Math.min(next.length,remapOffset(start,edits)),quote}
 const end=start+quote.length
 let delta=0,internal=0,lost=0,cut=false
 for(const e of edits){
  if(e.b<=start){delta+=e.value.length-e.b+e.a;continue}
  if(e.a>=end)break
  if(e.a<start||e.b>end)cut=true
  internal+=e.value.length-e.b+e.a
  lost+=Math.min(e.b,end)-Math.max(e.a,start)
 }
 const at=start+delta
 const first=next.indexOf(quote),unique=first>=0&&next.lastIndexOf(quote)===first
 const wasUnique=old.indexOf(quote)===old.lastIndexOf(quote)
 if(unique&&wasUnique)return {start:first,quote}
 if(first>=0){
  // Repeated quotes need an unchanged neighbourhood or an unambiguous position.
  const before=old.slice(Math.max(0,start-32),start),after=old.slice(end,end+32)
  let best=-1,score=-1,tie=false,k=first,positions=0
  while(k>=0&&positions++<1500){
   let l=0,r=0
   while(l<before.length&&next[k-l-1]===before[before.length-l-1])l++
   while(r<after.length&&next[k+quote.length+r]===after[r])r++
   const points=l+r
   if(points===score)tie=true
   if(points>score){best=k;score=points;tie=false}
   k=next.indexOf(quote,k+quote.length)
  }
  if(!tie&&score>=Math.min(8,before.length+after.length)&&!unique)return {start:best,quote}
  if(!cut&&!lost&&next.startsWith(quote,at)&&!wasUnique&&
    (before.trim()&&next.slice(0,at).endsWith(before)||after.trim()&&next.startsWith(after,at+quote.length)))return {start:at,quote}
  return null
 }
 if(!cut&&lost*2<quote.length){
  const newQuote=next.slice(at,end+delta+internal)
  if(newQuote.trim())return {start:at,quote:newQuote}
 }
 return null
}
function moveReview(base,newRaw,green){
 const old=base.raw
 if(old===newRaw)return {doc:base,green,edits:[]}
 const next=structuredClone(base),edits=differences(old,newRaw)
 next.rev++;next.raw=newRaw
 for(const n of next.notes){
  if(n.detached)continue
  const anchor=translatedAnchor(old,newRaw,n.start,n.quote,edits)
  if(!anchor||anchor.quote!==n.quote){n.after=null;n.source='';delete n.why}
  if(anchor&&(anchor.quote===n.quote||canReplaceAnchor(n,anchor.quote)))Object.assign(n,anchor)
  else n.detached=true
 }
 const moved=green.map(m=>{
  if(m.detached)return m
  const a=translatedAnchor(old,newRaw,m.start,m.after,edits)
  if(!a||a.quote!==m.after)return {...m,detached:true}
  return {...m,start:a.start}
 })
 if(!validate(next))throw Error('有批注无法迁移，本地记录已保留。')
 return {doc:next,green:moved,edits}
}
function loadChangedFile(saved,info){
 mac.remote=null;mac.syncing=false;mac.externalStatus=''
 if(!saved||!info.writable||!validate(saved.doc))return false
 const prev=saved.doc
 const disk=info.text
 if(prev.raw===disk)return false
 if(!saved.externalBase&&saved.externalBase!==''&&!saved.unknownBase&&(!saved.diskHash||saved.diskHash===info.diskHash))return false
 const original=saved.unknownBase?null:saved.externalBase??saved.diskBase??prev.raw
 const result=combineVersions(original,prev.raw,disk)
 if(result===null||(!disk.trim()&&prev.raw.trim())){
  mac.remote={status:'new',hash:info.diskHash,text:disk,base:original,reopened:true}
  return false
 }
 const moved=moveReview(prev,result,saved.unread||[])
 saved.doc=moved.doc;saved.unread=moved.green;saved.undo=null;saved.chosen=[]
 for(const k of ['readPos','editPos'])if(saved[k]){
  saved[k]={offset:remapOffset(saved[k].offset,moved.edits),y:saved[k].y}
 }
 mac.needsSave=result!==disk
 mac.externalStatus='外部修改已载入'
 return true
}
function externalBanner(){
 const bar=$('#externalBar')
 if(!bar)return
 bar.replaceChildren()
 const r=mac.remote
 const detached=ordered().filter(n=>n.detached).length
 bar.hidden=!r&&!mac.externalStatus
 if(bar.hidden)return
 const msg=document.createElement('span')
 msg.textContent=r?(r.status==='missing'?r.message:'文件已在外部更新'):mac.externalStatus+(detached?' · '+detached+' 条批注待定位':'')
 bar.append(msg)
 const action=(title,fn)=>{const b=document.createElement('button');b.textContent=title;b.onclick=fn;bar.append(b)}
 if(r?.status==='new')action('重新加载并迁移批注',()=>syncExternal())
 if(r?.status==='missing')action('重新检查',checkOutside)
 if(!r){
  if(detached)action('查看批注',()=>showTab('notes'))
  action('关闭',()=>{mac.externalStatus='';externalBanner()})
 }
}
function externalSignal(info){
 if(!mac.key||info.key!==mac.key||!mac.writable||mac.syncing)return
 if(info.status==='same'){
  if(!mac.remote?.reopened)mac.remote=null
 }else{
  mac.remote={...info,base:mac.remote?mac.remote.base:mac.raw}
  mac.externalStatus=''
 }
 externalBanner()
}
async function checkOutside(){
 if(!mac.writable)return
 const info=await bridge('disk')
 externalSignal(info)
}
function chooseConflict(r){
 const local=doc.raw
 const [e]=differences(local,r.text)
 const start=Math.max(0,(e?.a||0)-70)
 modal('两边改了同一处',
  `<p>选择要保留的正文。另一份会先备份，批注与会话都会保留。</p>
   <div class="conflictText"><strong>Margin 中的稿件</strong><p>${esc(local.slice(start,start+240))}</p></div>
   <div class="conflictText"><strong>外部文件</strong><p>${esc(r.text.slice(start,start+240))}</p></div>`,
  '<button id="notNow">稍后决定</button><span class="space"></span><button id="ourCopy">保留本地稿</button><button class="primary" id="theirCopy">采用外部稿</button>')
 $('#notNow').onclick=()=>dialog.close()
 for(const [id,choice] of [['ourCopy','local'],['theirCopy','external']]){
  $('#'+id).onclick=()=>{dialog.close();if(r===mac.remote)syncExternal(choice);else externalBanner()}
 }
}
async function syncExternal(choice){
 if(mac.syncing||mac.committing||dialog.open||mac.composing)return false
 if(!mac.remote)return true
 const r=mac.remote
 if(r.status!=='new')return false
 if(sourceMode)commitSource()
 const local=doc.raw
 let merged=combineVersions(r.base,local,r.text)
 if(!choice&&(merged===null||(!r.text.trim()&&local.trim()))){chooseConflict(r);return false}
 if(choice)merged=choice==='local'?local:r.text
 const pos=sourceMode?editPosition():readPosition()
 mac.syncing=true;$('#work').inert=true
 try{
  await checkpoint()
  const moved=moveReview(doc,merged,mac.unread)
  await bridge('adopt',{text:r.hash,preserve:local!==r.base?local:null})
  mac.raw=r.text;mac.remote=null;mac.images.clear();mac.last='';mac.needsSave=merged!==mac.raw
  moved.doc.chat=doc.chat
  doc=moved.doc;mac.unread=moved.green;mac.currentMark=null;historyStack=[];chosen.clear()
  mac.externalStatus=merged===r.text?'外部修改已载入':'已合并本地和外部修改'
  editingSource=false;beforeEdit=null
  if(pos){pos.offset=remapOffset(pos.offset,moved.edits);delete pos.readerTop}
  if(sourceMode)sourceBox.value=doc.raw
  renderDoc();renderPanel()
  if(sourceMode){alignEditor(pos);sourcePosition()}else alignReader(pos)
  return await checkpoint()
 }catch(e){toast(issue(e));return false}
 finally{
  $('#work').inert=false;mac.syncing=false;externalBanner()
  checkOutside().catch(()=>{})
 }
}
