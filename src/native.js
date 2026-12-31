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
 if(dialog.open||mac.jobs.size||termJob||mac.committing||mac.recovering||chatImports.size)return false
 return checkpoint()
}
async function nativeBeforeQuit(){
 await Promise.allSettled([...chatImports.values()])
 const ok=await checkpoint()
 return ok&&!dialog.open&&!mac.recovering&&!mac.jobs.size&&!termJob&&!mac.committing&&!mac.syncing
}
function nativeReceive(info){
 clearTimeout(mac.timer);commentThumbs.clear()
 mac.loading=true;mac.committing=false;mac.jobs.clear();resetWrites()
 mac.key=info.key;mac.directory=info.directory||'';mac.writable=info.writable;mac.error='';mac.images.clear()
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
 setDocument(base,saved,true)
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
 mac.recoveries=[];mac.recovering=false;$('#recoveryBar').hidden=true
 if(!info.sample){lookupProject();refreshRecoveries()}
}
function serialize(overrides={}){
 return JSON.stringify({doc,ref,draft,draftImages,draftFiles,draftSkills,termBook,termTab,externalBase:mac.remote?.base??undefined,unknownBase:mac.remote?.base===null,model:mac.model,scroll:paper.scrollTop,readPos:sourceMode?null:readPosition(),editPos:sourceMode?editPosition():null,chosen:[...chosen],tab,
                        who,thread:mac.thread,topic:mac.topic,error:mac.error,threads:mac.threads,binding:mac.binding,linked:mac.linked,choices:mac.choices,isolated:mac.isolated,sourceMode,unread:mac.unread,reports:mac.reports,undo:lastAuto(),...overrides})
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
 if(!mac.writable)return
 const items=$$('[data-picture]').map(el=>({el,path:el.dataset.picture}))
  .filter(({path})=>path&&!path.includes(':')&&!path.startsWith('/')&&path.length<=2048)
 if(!items.length)return
 await Promise.all(items.map(async({el,path})=>{
  if(!el.isConnected||key!==mac.key)return
  try{
   if(!mac.images.has(path)&&mac.images.size<48)mac.images.set(path,bridge('image',{text:path}))
   const src=await mac.images.get(path)
   if(src&&el.isConnected&&mac.key===key){
    const im=document.createElement('img');im.alt=el.textContent;im.src=src;im.className='localimg'
    im.title='点击查看大图（默认可复制，按 C 框选局部批注）';im.tabIndex=0
    const zoom=()=>openImageViewer(el,im.src,path,im.alt)
    im.onload=scheduleMarkers
    im.onerror=()=>{if(im.isConnected)el.textContent=im.alt}
    im.onclick=e=>{e.stopPropagation();zoom()}
    im.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();zoom()}}
    el.replaceChildren(im)
   }
  }catch{}
 }))
 if(key===mac.key){renderInlineRegionBoxes();scheduleMarkers()}
}
async function nativeExport(name,text,review=false){
 try{if(await bridge('export',{text,name,review}))toast('已导出 '+name)}catch(e){toast(issue(e))}
}
// Never reload an open note over an uncommitted edit or a running task.
async function prepareLinkUpdate(expected){
 if(!doc||doc.raw!==expected||dialog.open||mac.remote||mac.syncing||mac.committing||mac.loading||
    mac.recovering||mac.jobs.size||termJob||mac.composing||chatImports.size)return false
 if(sourceMode)commitSource(true)
 mac.syncing=true;$('#work').inert=true
 let ready=false
 try{
  ready=await flushDocument()&&doc.raw===expected&&mac.raw===expected&&!mac.remote
  if(ready)mac.loading=true
  return ready
 }finally{if(!ready)finishLinkUpdate(null)}
}
function finishLinkUpdate(info){
 mac.loading=false;mac.syncing=false;$('#work').inert=false
 if(info){
  const skipped=mac.skipped
  nativeReceive(info)
  mac.skipped=skipped
  refreshSidebar()
 }
 checkOutside().catch(()=>{})
}

// AppKit owns the inline tab field. Flush pending text before moving the file,
// and keep the live reader and its undo history on the new name.
async function renameDocument(stem){
 if(!chatCanEdit())return '只能重命名本地 Markdown 文稿。'
 if(dialog.open||mac.committing||mac.syncing||mac.recovering||mac.composing||chatImports.size)return '请先完成当前操作，再重命名。'
 if(mac.jobs.size||termJob)return '助手正在处理这份文稿，请等任务结束后再重命名。'
 if(mac.remote)return '文件在外部有变化，请先重新加载。'
 if(sourceMode)commitSource(true)
 mac.committing=true;$('#work').inert=true
 let result
 try{
  if(!await flushDocument())return '未能保存当前编辑，文件名未改变。'
  mac.loading=true
  result=await bridge('rename',{text:stem,state:serialize()})
  mac.key=result.key
  doc.name=result.name
  for(const entry of historyStack){
   entry.before.name=result.name
   const after=JSON.parse(entry.after)
   after.name=result.name;entry.after=JSON.stringify(after)
  }
  $('#file').textContent=result.name
  document.title=result.name+' · Margin'
  mac.last=serialize()
 }catch(e){return issue(e)}
 finally{
  mac.loading=false;mac.committing=false;$('#work').inert=false
 }
 commentThumbs.clear()
 refreshSidebar()
 invalidateNoteLinks()
 if(mac.lookup)lookupProject()
 checkOutside().catch(()=>{})
 const count=result.links?'，已更新 '+result.files+' 份文稿中的 '+result.links+' 处链接':''
 toast('已重命名为「'+result.name+'」'+count+(result.limited?'。仅检查了部分文稿。':''))
 return ''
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
 if(op==='session')return nativeExport(doc.name+'.margin.json',JSON.stringify(doc,null,2),true)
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
  $('#batch').disabled=batchBusy()||!ordered().length
  $('#batch').title=mac.writable?'统一处理后自动写入原文件，可撤销':'直接更新当前稿件，可撤销'
  $('#batch').innerHTML=(n?'统一处理 '+ordered().filter(t=>!t.detached).length+' 条批注':doc.notes.some(ready)?'应用已有改文':'重新定位批注')+' '+icon('arrow')
 }
 if(tab==='talk'){
  {
   const ms=doc.chat.filter(m=>m.from!==-1)
   let rich=false
   $$('.answer .message').forEach((el,i)=>{
    const m=ms[i]
    if(m?.from>=0&&m.model){
      el.innerHTML=md.render(m.text);el.classList.add('rich');rich=true
      const name=modelNames[mac.models.indexOf(m.model)]||esc(m.model)
      if(name)el.previousElementSibling.insertAdjacentHTML('beforeend',`<span class="hint">${name}</span>`)
    }
   })
   showChatChanges()
   if(rich)queueMath()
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
  if(!ordered().length){
   row.remove()
   const first=$('.subhead')
   if(first)first.remove()
  }
 }
 sessionControls();selectionControls();reviewControls();outcomeControls()
 if($('#more'))$('#more').disabled=batchBusy()
 if(mac.batch){
  for(const b of $$('#manual,#apply,#undoB'))b.disabled=true
  for(const b of $$('[data-edit],[data-skip],[data-choose],[data-resolve]')){
   const id=+(b.dataset.edit||b.dataset.skip||b.dataset.choose||b.dataset.resolve)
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
 const rename=chatCanEdit()?menuItem('rename','重命名…','pen'):''
 popup($('#open'),rename+menuItem('open','在新标签页中打开…','folder')+menuItem('sample','打开示例','file')+(doc.sample?menuItem('reset','重置示例批注','restore'):'')+(recent?'<div class="recentHead">最近打开</div>'+recent:''),{rename:()=>bridge('beginRename').catch(e=>toast(issue(e))),recent:b=>bridge('recent',{text:rows[+b.dataset.i].path}),reveal:b=>bridge('reveal',{text:rows[+b.dataset.i].path}),open:()=>bridge('open'),sample:()=>bridge('sample'),reset:()=>{
 if(mac.jobs.size||termJob)return toast('请先结束示例中的任务。')
 confirmBox('重置内置示例？','清除该示例的本地批注、改动和聊天记录。','重置示例',()=>{if(!mac.writable&&mac.project)return bridge('sample');resetSession();resetReview();setDocument(sampleDoc());mac.error='';checkpoint()})
}})
}
$('#offline').onclick=()=>activateThread()
detect().catch(()=>toast('无法检查 agy。'))


bridge('reading').then(p=>{
 useTheme(p.theme)
 if(p.collapseAppendices===false)applyAppendixDefault(false)
 if(p.terms===false){termsEnabled=false;if(doc)renderSource()}
 if(p.outline)toggleTOC(true,false)
}).catch(()=>{})

new ResizeObserver(reportChatBox).observe(bottom)
window.addEventListener('resize',reportChatBox)
dialog.addEventListener('close',reportChatBox)
bridge('sidebarWidth').then(width=>{
 if(!sidebarDrag&&!preferredWidth)applySidebarWidth(width)
}).catch(()=>{})
