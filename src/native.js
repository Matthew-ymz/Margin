// Native bridge is injected only in the packaged reader.
const mac={key:'',writable:false,available:false,models:[],model:0,dirty:false,raw:'',last:'',jobs:new Map(),
           get inflight(){return this.jobs.get(this.thread)},
           get batch(){return [...this.jobs.values()].find(r=>r.mode==='batch')},
           project:null,lookup:false,providers:[],threads:[],linked:{},images:new Map(),timer:0,error:'',tick:0,loading:false}
const modelNames=['Hydrogen · Low','Helium · Medium','Neon · High']
const bridge=(op,info={})=>window.webkit.messageHandlers.margin.postMessage({op,key:mac.key,...info})
const issue=e=>String(e?.message||e).replace(/^Error:\s*/,'')
const pendingNotes=()=>ordered().filter(n=>!ready(n)&&!n.detached)
const selectedPending=()=>pendingNotes().filter(n=>!mac.skipped.has(n.id))
function sampleDoc(){
 const d=startDocument('同步现象.md',demoText,true)
 d.chat=[]
 d.notes.forEach(n=>{n.after=null;n.source=''})
 return d
}
async function nativeBeforeOpen(){
 if(dialog.open||mac.jobs.size||termJob||mac.committing)return false
 return checkpoint()
}
async function nativeBeforeQuit(){
 const ok=await checkpoint()
 return ok&&!dialog.open&&!mac.jobs.size&&!termJob&&!mac.committing&&!mac.syncing
}
function nativeReceive(info){
 clearTimeout(mac.timer)
 mac.loading=true;mac.committing=false;mac.jobs.clear();resetWrites()
 mac.key=info.key;mac.writable=info.writable;mac.error='';mac.images.clear()
 mac.last=''
 let base=info.sample?sampleDoc():info.writable?startDocument(info.name,info.text):JSON.parse(info.text)
 if(!validate(base)){base=sampleDoc();mac.writable=false;toast('记录内容不完整，请重新打开正确的审阅记录。')}
 mac.raw=base.raw
 let saved
 try{if(info.state)saved=JSON.parse(info.state)}catch{}
 const migrated=loadChangedFile(saved,info)
 if(saved&&validate(saved.doc)){
  base=saved.doc

 }
 resetSession(saved)
 resetReview(saved,base)
 setDocument(base,saved)
 if(saved&&base===saved.doc){
  ref=saved.ref||'';draft=saved.draft||''
  chosen=new Set((saved.chosen||[]).filter(i=>noteBy(i)&&ready(noteBy(i))))
  if(['talk','notes','review'].includes(saved.tab))tab=saved.tab
  renderDoc();renderPanel()
  paper.scrollTop=saved.scroll||0
 }
 if(saved?.undo?.before&&validate(saved.undo.before)&&
    (saved.undo.diskBefore===null||typeof saved.undo.diskBefore==='string')){
  historyStack.push({...saved.undo,auto:true,after:JSON.stringify(doc)})
  $('#undo').hidden=false
 }
 if(saved?.sourceMode){
  changeView(true)
  if(saved.editPos)alignEditor(saved.editPos)
 }else if(saved?.readPos)alignReader(saved.readPos)
 mac.loading=false
 mac.last=migrated||info.migrated?'':serialize()
 externalBanner()
 if(migrated||info.migrated)checkpoint()
 nativeStatus()
 if(!info.sample)lookupProject()
}
function serialize(){
 return JSON.stringify({doc,ref,draft,termBook,termTab,externalBase:mac.remote?.base??undefined,unknownBase:mac.remote?.base===null,model:mac.model,scroll:paper.scrollTop,readPos:sourceMode?null:readPosition(),editPos:sourceMode?editPosition():null,chosen:[...chosen],tab,
                        who,thread:mac.thread,topic:mac.topic,error:mac.error,threads:mac.threads,binding:mac.binding,linked:mac.linked,choices:mac.choices,isolated:mac.isolated,sourceMode,unread:mac.unread,reports:mac.reports,undo:lastAuto()})
}
function nativeStatus(failed=false){
 const s=$('#status')
 if(!s||!doc)return
 if(!$('#state'))s.insertAdjacentHTML('beforeend','<span id="state"></span>')
 const changed=mac.raw!==doc.raw
 $('#state').textContent=failed?'保存失败，请导出':changed?(mac.writable?'待保存':'本地草稿'):''
 $('#state').classList.toggle('danger',failed)
 $('#state').classList.toggle('passive',!failed&&!changed)
 $('#save').classList.toggle('dirty',changed||failed)
 $('#save').title='保存文稿或导出副本'
}
paper.addEventListener('scroll',schedule)
sourceBox.addEventListener('scroll',schedule)
async function nativeImages(){
 const key=mac.key
 for(const el of $$('[data-picture]')){
  if(!el.isConnected||key!==mac.key)return
  const path=el.dataset.picture
  if(!mac.writable||!path||path.includes(':')||path.startsWith('/')||path.length>2048)continue
  try{
   if(!mac.images.has(path)&&mac.images.size<48)mac.images.set(path,bridge('image',{text:path}))
   const src=await mac.images.get(path)
   if(src&&el.isConnected&&mac.key===key){
    const im=document.createElement('img');im.alt=el.textContent;im.src=src;im.className='localimg'
    im.title='点击放大';im.tabIndex=0
    const zoom=()=>{
     if(dialog.open)return
     modal('查看图片','<div id="imageViewer"></div>','')
     dialog.classList.add('imageZoom')
     const big=new Image();big.alt=im.alt;big.src=im.src;$('#imageViewer').append(big)
     big.onclick=()=>$('#imageViewer').classList.toggle('fullSize')
     const enlarge=dialog.querySelector('h3')
     enlarge.textContent='查看图片'
     const button=document.createElement('button')
     button.textContent='原图尺寸'
     button.onclick=()=>{const on=$('#imageViewer').classList.toggle('fullSize');button.textContent=on?'适应窗口':'原图尺寸'}
     enlarge.after(button)
    }
    im.onerror=()=>{if(im.isConnected)el.textContent=im.alt}
    im.onclick=e=>{e.stopPropagation();zoom()}
    im.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();zoom()}}
    el.replaceChildren(im)
   }
  }catch{}
 }
}
async function nativeExport(name,text){
 try{if(await bridge('export',{text,name}))toast('已导出 '+name)}catch(e){toast(issue(e))}
}
async function nativeCommand(op){
 if(!doc||dialog.open||mac.committing||mac.syncing)return
 if(op==='source')return changeView(!sourceMode)
 if(sourceMode)commitSource()
 if(op==='find')return openSearch()
 if(op==='nextHit'||op==='priorHit')return moveHit(op==='nextHit'?1:-1)
 if(op==='toc')return toggleTOC()
 if(op==='new')return activateThread()
 if(op==='settings')return nativeSettings()
 if(op==='copy')return exportMD()
 if(op==='pdf')return bridge('pdf')
 if(op==='side')return $('#collapse').click()
 if(op==='session')return nativeExport(doc.name+'.margin.json',JSON.stringify(doc,null,2))
 if(op==='undo'&&!mac.batch)return undo()
 if(op==='save'){
  if(mac.remote)return syncExternal()
  if(!mac.writable)return exportMD()
  return flushDocument()

 }
}
function nativePanel(){
 const busy=mac.inflight, n=pendingNotes().length
 clearInterval(mac.tick)
 $('#save .desktop').textContent='保存'
 $('[data-tab="review"]').textContent='改动'
 $('#undo').disabled=!!mac.batch
 if($('#batch')){
  $('#batch').onclick=batchButton
  $('#batch').disabled=batchBusy()||!doc.notes.length
  $('#batch').title=mac.writable?'统一处理后自动写入原文件，可撤销':'直接更新当前稿件，可撤销'
  $('#batch').innerHTML=(n?'统一处理 '+doc.notes.filter(t=>!t.detached).length+' 条批注':doc.notes.some(ready)?'应用已有改文':'重新定位批注')+' '+icon('arrow')
 }
 if(tab==='talk'){
  {
   const ms=doc.chat.filter(m=>m.from!==-1)
   $$('.answer .message').forEach((el,i)=>{
    const m=ms[i]
    if(m?.from>=0&&m.model){
      el.innerHTML=md.render(m.text);el.classList.add('rich');queueMath()
      const name=modelNames[mac.models.indexOf(m.model)]||esc(m.model)
      if(name)el.previousElementSibling.insertAdjacentHTML('beforeend',`<span class="hint">${name}</span>`)
    }
   })
  }
 }else if(tab==='review'){
  const warn=$('.warning')
  if(warn)warn.textContent=n?'有 '+n+' 条批注待处理。':'有批注需要重新定位。'
  for(const card of $$('.card[data-id]')){
   const note=noteBy(card.dataset.id)
   if(ready(note)&&names.includes(note.source)&&typeof note.why==='string'){
    card.querySelector('.after').insertAdjacentHTML('afterend',`<div class="hint reason">${esc(note.why)}</div>`)
   }
  }
  const row=bottom.querySelector('.row')
  row.innerHTML=`<button id="manual">${icon('copy')}手动导入</button><span class="space"></span>${n?`<button class="actionlink" id="more">${avatar(who)}生成 ${n} 条改文</button>`:''}`
  $('#manual').onclick=()=>{
   importPatch()
   $('#dialog .hint').textContent='先复制包含原句和批注的任务，再粘贴符合格式的 JSON。导入后只预览。'
   $('#request').textContent='复制任务'
   $('#request').onclick=async()=>{
    const prev=$('#outTask')
    const box=prev||document.createElement('textarea')
    if(!prev){box.id='outTask';box.className='mono';box.readOnly=true;box.rows=5;$('#patch').before(box)}
    box.value=taskText(false,false,true)
    box.select()
    if(!document.execCommand('copy'))$('#request').textContent='按 ⌘C 复制'
    else $('#request').textContent='已复制'
   }
  }
  if($('#more'))$('#more').onclick=batchButton
  if(!doc.notes.length){
   row.remove()
   const first=$('.subhead')
   if(first)first.remove()
  }
 }
 sessionControls();selectionControls();reviewControls()
 if($('#more'))$('#more').disabled=batchBusy()
 if(mac.batch){
  for(const b of $$('#manual,#apply,#undoB'))b.disabled=true
  for(const b of $$('[data-edit],[data-skip],[data-choose]')){
   const id=+(b.dataset.edit||b.dataset.skip||b.dataset.choose)
   if(!mac.batch.selected.has(id))continue
   b.disabled=true
   if(b.dataset.edit)b.textContent='处理中'
  }
 }
 if(busy)progressBox(busy)
 else if(mac.error){
  bottom.insertAdjacentHTML('afterbegin',`<div class="warning">${esc(mac.error)}<button id="dismiss">知道了</button></div>`)
  $('#dismiss').onclick=()=>{mac.error='';renderPanel()}
 }
 nativeStatus();schedule()
}
async function detect(){
 const result=await bridge('info')
 mac.available=result.available;mac.models=result.models;mac.providers=result.providers
 if(doc)renderPanel()
}
$('#save').onclick=()=>popup($('#save'),menuItem('save',mac.writable?'保存到原文件':'保存为 Markdown…','save')+(mac.writable?menuItem('copy','导出 Markdown 副本…','file'):'')+menuItem('pdf','导出 PDF…','file')+menuItem('session','导出审阅记录…','note'),{save:()=>nativeCommand('save'),copy:exportMD,pdf:()=>nativeCommand('pdf'),session:()=>nativeCommand('session')})
$('#open').onclick=async()=>{
 const rows=await bridge('history')
 const recent=rows.slice(0,30).map((r,i)=>`<div class="recentRow"><button data-f="recent" data-i="${i}" title="${esc(r.path)}" ${r.available||r.opened?'':'disabled'}><span><strong>${esc(r.name)}</strong><small>${esc(r.path)}</small></span>${r.opened?icon('ok'):''}</button><button title="在访达中显示" data-i="${i}" data-f="reveal" ${r.available?'':'disabled'}>${icon('folder')}</button></div>`).join('')
 popup($('#open'),menuItem('open','在新标签页中打开…','folder')+menuItem('sample','打开示例','file')+(doc.sample?menuItem('reset','重置示例批注','restore'):'')+(recent?'<div class="recentHead">最近打开</div>'+recent:''),{recent:b=>bridge('recent',{text:rows[+b.dataset.i].path}),reveal:b=>bridge('reveal',{text:rows[+b.dataset.i].path}),open:()=>bridge('open'),sample:()=>bridge('sample'),reset:()=>{
 if(mac.jobs.size||termJob)return toast('请先结束示例中的任务。')
 confirmBox('重置内置示例？','清除该示例的本地批注、改动和聊天记录。','重置示例',()=>{if(!mac.writable&&mac.project)return bridge('sample');resetSession();resetReview();setDocument(sampleDoc());mac.error='';checkpoint()})
}})
}
$('#offline').onclick=()=>activateThread()
detect().catch(()=>toast('无法检查 agy。'))


bridge('reading').then(p=>{useTheme(p.theme);if(p.terms===false){termsEnabled=false;if(doc)renderSource()}if(p.outline)toggleTOC(true,false)}).catch(()=>{})
