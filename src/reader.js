const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const clip=(s,n=50)=>s.length>n?s.slice(0,n)+'…':s
let doc, historyStack=[], tab='talk', who=0, focusId=0, chosen=new Set(), selection=null, draft='', ref='', size=18, savedState=''
const article=$('#article'), paper=$('#paper'), panel=$('#panel'), bottom=$('#bottom'), dialog=$('#dialog'), pop=$('#pop'), tools=$('#tools')
const needsCheck=n=>desktop&&n?.outcome?.status==='check'
const ordered=(base=doc)=>base.notes.filter(n=>!needsCheck(n)).sort((a,b)=>a.start-b.start)
const checks=(base=doc)=>base.notes.filter(needsCheck).sort((a,b)=>a.start-b.start)
const noteBy=id=>doc.notes.find(n=>n.id===+id)
const ready=n=>!needsCheck(n)&&!n.detached&&typeof n.after==='string'&&n.after!==n.quote
function startDocument(name,raw,sample=false){
 const notes=sample?seeds.map(([quote,body,after],i)=>({id:i+1,start:raw.indexOf(quote),quote,body,after,source:'示例建议'})):[]
 return {format:'margin/1',name,raw,sample,notes,rev:1,next:notes.length+1,
  pins:sample?['保留小钟的比喻，先讲直觉，再给公式。']:[],
  chat:sample?[{from:-1,text:'先帮我看一下思路，等我批完再一起改。'},{from:0,text:'开头已经认定有一只萤火虫领头，后面讲的却是它们怎样相互调整。可以把开头留成一个问题，让读者带着它往下读。'}]:[],
  log:[]}
}
function validate(d){
 const int=Number.isSafeInteger,str=s=>typeof s==='string',array=Array.isArray
 const validPictures=ids=>ids==null||array(ids)&&ids.length<=commentLimit&&ids.every(validImageId)
 const validMessage=m=>m&&str(m.text)&&validChatFiles(m.files)&&validSkills(m.skills)&&[-2,-1,0,1,2].includes(m.from)&&(!m.ref||str(m.ref))&&
  (m.attachments==null||m.from===-1&&validPictures(m.attachments))
 const validRegion=r=>{
  if(r==null)return true
  if(typeof r!=='object')return false
  const num=v=>typeof v==='number'&&Number.isFinite(v)
  return num(r.x)&&num(r.y)&&num(r.w)&&num(r.h)&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=1.001&&r.y+r.h<=1.001&&
   str(r.path)&&(r.width==null||int(r.width))&&(r.height==null||int(r.height))
 }
 if(!d||d.format!=='margin/1'||!str(d.raw)||!str(d.name)||typeof d.sample!=='boolean'||!int(d.rev)||d.rev<1||!int(d.next)||d.next<1||
  !array(d.notes)||!array(d.pins)||!d.pins.every(str)||!array(d.chat)||!d.chat.every(validMessage)||
  !array(d.log)||!d.log.every(l=>l&&str(l.before)&&str(l.after)&&int(l.rev)))return false
 if(d.batches!=null&&(!array(d.batches)||!d.batches.every(b=>b&&str(b.id)&&int(b.rev)&&str(b.source)&&array(b.items)&&
  b.items.every(i=>i&&int(i.id)&&str(i.body)&&str(i.detail)&&['open','check','done'].includes(i.status)))))return false
 let end=0,ids=new Set()
 for(const n of [...d.notes].sort((a,b)=>a.start-b.start)){
  if(!n||!int(n.id)||n.id<1||n.id>=d.next||ids.has(n.id)||!int(n.start)||n.start<0||!str(n.quote)||!n.quote||!str(n.body)||
   (!n.detached&&!d.raw.startsWith(n.quote,n.start))||(n.after!=null&&!str(n.after))||(n.source!=null&&!str(n.source))||!validRegion(n.region))return false
  if(!validPictures(n.attachments)||n.outcome!=null&&(!str(n.outcome.batch)||!str(n.outcome.detail)||!['open','check'].includes(n.outcome.status)))return false
  ids.add(n.id);end=n.start+n.quote.length
 }
 return true
}
const md=window.markdownit({html:false,linkify:false,typographer:false})
// Keep literal pipes inside math from becoming Markdown table separators.
// Use a single code unit so source locations and user edits stay unchanged.
md.core.ruler.before('block','table-math-hide',state=>{
 if(!state.src.includes('|'))return
 let k=0xe000
 while(k<0xf8ff&&state.src.includes(String.fromCharCode(k)))k++
 if(k>=0xf8ff)return
 state.env.mathPipe=String.fromCharCode(k)
 state.src=state.src.replace(/^[ \t]*\|.*$/gm,line=>line.replace(/\\\((?:[^\n]*?)\\\)|\\\[(?:[^\n]*?)\\\]|\$(?:\\.|[^$\\\n])+\$/g,tex=>tex.replaceAll('|',state.env.mathPipe)))
})
md.core.ruler.after('block','table-math-restore',state=>{
 if(!state.env.mathPipe)return
 for(const t of state.tokens)if(t.content)t.content=t.content.replaceAll(state.env.mathPipe,'|')
 delete state.env.mathPipe
})
const mathCache=new Map()
const math=(s,block)=>{
 const key=(block?'D:':'I:')+s
 let html=mathCache.get(key)
 if(html!==undefined)return html
 html=katex.renderToString(s,{output:'htmlAndMathml',displayMode:block,trust:false,throwOnError:false,strict:'ignore',maxSize:20,maxExpand:300})
 if(mathCache.size>=4000)mathCache.clear()
 mathCache.set(key,html)
 return html
}
md.renderer.rules.image=(ts,i)=>{
 const t=ts[i],alt=esc(t.content||'插图')
 if(doc.sample&&t.attrGet('src')==='phase.svg')return `<span class="figure" contenteditable="false">${figure}<span>${alt}</span></span>`
 if(desktop)return `<span class="imgAlt" data-picture="${esc(t.attrGet('src')||'')}">〔图片 · ${alt}〕</span>`
 return `<span class="imgAlt">〔图片 · ${alt}〕</span>`
}
md.inline.ruler.before('escape','formula',(state,silent)=>{
 const {src,pos}=state
 let open,close
 if(src[pos]==='$'){
  open=src[pos+1]==='$'?'$$':'$';close=open
  if(open==='$'&&/\s/.test(src[pos+1]||' '))return false
 }else if(src.startsWith('\\(',pos)){open='\\(';close='\\)'}
 else if(src.startsWith('\\[',pos)){open='\\[';close='\\]'}
 else return false
 let j=src.indexOf(close,pos+open.length)
 while(j>pos&&src[j-1]==='\\'&&src[j-2]!=='\\')j=src.indexOf(close,j+close.length)
 if(j<=pos+open.length||j>=state.posMax||(open==='$'&&/\s/.test(src[j-1])))return false
 if(!silent){
  const t=state.push('formula','',0);t.content=src.slice(pos+open.length,j)
  t.block=open==='$$'||open==='\\['
 }
 state.pos=j+close.length
 return true
})
md.renderer.rules.formula=(ts,i)=>`<span class="formula${ts[i].block?' display':''}">${math(ts[i].content,ts[i].block)}</span>`
md.block.ruler.before('fence','equation',(s,b,end,silent)=>{
 if(s.sCount[b]-s.blkIndent>=4)return false
 const at=i=>s.src.slice(s.bMarks[i]+s.tShift[i],s.eMarks[i]).trim()
 const start=at(b),env=start.match(/^\\begin\{((?:align|equation|gather)\*?)\}/)
 const open=env?env[0]:start.startsWith('$$')?'$$':start.startsWith('\\[')?'\\[':null
 if(!open)return false
 const close=env?'\\end{'+env[1]+'}':open==='$$'?'$$':'\\]'
 let j=b
 if(!start.slice(open.length).endsWith(close)){
  if(start.slice(open.length).includes(close))return false
  j++
  while(j<end&&!at(j).endsWith(close))j++
 }
 if(j===end)return false
 if(!silent){
  const t=s.push('equation','',0);t.block=true;t.map=[b,j+1]
  const content=s.getLines(b,j+1,s.blkIndent,false).trim()
  t.content=env?content:content.slice(open.length,-close.length).trim()
  s.line=j+1
 }
 return true
},{alt:['paragraph']})

md.renderer.rules.equation=(ts,i)=>`<div class="formula display">${math(ts[i].content,true)}</div>`
// Work from source lines. Keep Markdown punctuation out of literal text replacements.
function renderSource(){
 const previous=appendixState()
 const atoms=prepareArticle()
 paintNotes(atoms)
 if(desktop)paintUnread(atoms)
 annotateTerms()
 foldAppendices(previous)
 updateReadingTools()
 queueMath()
 markers()
 if(desktop){nativeImages();mountNoteLinks()}
}
function refreshNotes(){
 clearNoteMarks()
 paintNotes(articleAtoms)
 renderInlineRegionBoxes()
 markers()
 refreshSearch()
}
let markerFrame=0
function scheduleMarkers(){
 if(markerFrame)return
 markerFrame=requestAnimationFrame(()=>{markerFrame=0;markers()})
}
function markers(){
 placeAdds()
 const wrap=$('#markers'), rect=$('.measure').getBoundingClientRect()
 const list=ordered()
 const items=[]
 for(const n of list){
  const el=$(`mark[data-id="${n.id}"]`)
  if(!el)continue
  const y=el.getClientRects()[0]?.top-rect.top
  if(!Number.isFinite(y))continue
  items.push({n,y})
 }
 const frag=document.createDocumentFragment()
 let prev=-60
 for(const {n,y:rawY} of items){
  const y=Math.max(rawY,prev+30);prev=y
  const b=document.createElement('button');b.className='marker';b.dataset.id=n.id
  b.style.top=(y-3)+'px';b.textContent=n.id;b.title=n.body
  b.setAttribute('aria-label','批注 '+n.id+'，'+n.body);frag.append(b)
 }
 wrap.replaceChildren(frag)
 if(desktop)placeChecks(prev)
 highlight()
}
function highlight(){
 for(const el of $$('[data-id]'))el.classList.toggle('active',+el.dataset.id===focusId)
}
function jump(id){
 if(sourceMode)changeView(false)
 if(noteBy(id)?.detached)return toast('原文已变化。请编辑批注后重新选段，或删除此条。')
 focusId=+id;highlight()
 if(needsCheck(noteBy(id)))return alignReader({offset:noteBy(id).start,y:tfocus()},true)
 const m=$(`mark[data-id="${focusId}"]`)
 if(m){
  revealTarget(m)
  const r=m.getBoundingClientRect(),q=paper.getBoundingClientRect()
  if(r.top<q.top+35||r.bottom>q.bottom-30)paper.scrollTop+=r.top-q.top-q.height*.3
 }else toast('这段原文无法在阅读视图里准确定位。')
}
function offsetAt(node,n,first){
 if(node.nodeType===3)return node._source==null?null:node._source+n
 const el=node.childNodes[first?n:n-1]
 if(!el)return null
 if(el._bounds)return el._bounds[first?0:1]
 return offsetAt(el,first?0:el.nodeType===3?el.length:el.childNodes.length,first)
}
function seeSelection(){
 const sel=getSelection()
 if(!sel.rangeCount||sel.isCollapsed||!sel.toString().trim()){tools.hidden=true;return}
 const r=sel.getRangeAt(0)
 if(!article.contains(r.commonAncestorContainer)){tools.hidden=true;return}
 const raw=r.toString().trim()
 const hit=captureSelection(r)
 const start=hit?.start??-1,quote=hit?.quote??raw,valid=!!hit
 const intersects=valid&&ordered().find(n=>!n.detached&&n.start===start&&n.quote===quote)
 selection={start,quote,valid,intersects,box:r.getBoundingClientRect()}
 $('#lookupWord').hidden=quote.length>120||/[\r\n]/.test(quote)
 for(const x of [$('#mark'),$('#replace')]){
  x.disabled=false;x.title=valid?(intersects?'编辑已标注的段落':''):'请在源码模式下定位，或引用到对话'
 }
 tools.hidden=false
 const box=r.getBoundingClientRect()
 place(tools,box.left+(box.width-tools.offsetWidth)/2,box.top>108?box.top-tools.offsetHeight-9:box.bottom+6)
}
function renderDoc(){
 $('#file').textContent=doc.name
 document.title=doc.name+' · Margin'
 $('#undo').hidden=!historyStack.length
 $('#meta').innerHTML=`<span class="eyebrow">${doc.sample?'示例草稿':'本地文档'}</span><span class="dot"></span>第 ${doc.rev} 版<span class="dot"></span>${doc.raw.replace(/\s/g,'').length.toLocaleString()} 字符`
 renderSource()
 $('#status').innerHTML=`<span>${icon('pen')}划选文字后按 C 批注</span><button id="ctx">${icon('stack')}共享上下文${icon('jump')}</button>`
 $('#ctx').onclick=context
 if(desktop)reviewStrip()
}
function setDocument(value,saved,restore=false){
 resetTerms(saved)
 closeSearch();clearMove()
 editingSource=false;beforeEdit=null
 if(sourceMode)changeView(false)
 article.replaceChildren()
 doc=value;tab='talk';historyStack=[];draft='';draftImages=[];draftFiles=[];draftSkills=[];ref='';focusId=0;chosen.clear()
 const restored=restore&&saved&&value===saved.doc
 if(restored){
  ref=saved.ref||'';draft=saved.draft||'';draftImages=saved.draftImages||[];draftFiles=saved.draftFiles||[];draftSkills=copiedSkills(saved.draftSkills)
  chosen=new Set((saved.chosen||[]).filter(i=>noteBy(i)&&ready(noteBy(i))))
  if(['talk','notes','review'].includes(saved.tab))tab=saved.tab
 }
 savedState=desktop?'':JSON.stringify(doc)
 renderDoc();renderPanel();paper.scrollTop=restored?(saved.scroll||0):0
}
function newReview(){
 chosen=new Set(ordered().filter(ready).map(n=>n.id))
 showTab('review')
}
function accept(){
 if(sourceMode)changeView(false)
 let list=ordered().filter(n=>ready(n)&&chosen.has(n.id))
 if(!list.length)return
 if(list.some((n,i)=>list.slice(0,i).some(m=>overlap(m,n))))return toast('改文范围重叠，请先勾选其中一条。')
 if(!validate(doc))return toast('原文位置已变化，未应用。')
 const next=structuredClone(doc)
 next.rev++
 for(const n of list.slice().reverse()){
  reanchor(next,n.start,boundEnd(n),n.after,n.id)
  next.notes=next.notes.filter(k=>k.id!==n.id)

  next.log.unshift({rev:next.rev,before:n.quote,after:n.after})
 }
 if(!validate(next))return toast('批注位置需要复核，未应用。')
 historyStack.push({before:doc,after:JSON.stringify(next)})
 if(desktop)registerChanges(doc,next)
 doc=next;chosen.clear();focusId=0
 tab=doc.notes.length?'notes':'review';renderDoc();renderPanel()
 if(desktop){sourceEdited();checkpoint();return}
 toast('已应用 '+list.length+' 处修改，可撤销。原文件保持不变。')
}
function undo(){
 if(sourceMode)changeView(false)
 const last=historyStack.at(-1)
 if(!last)return
 if(desktop&&last.auto){
  const changed=last.after!==JSON.stringify(doc)&&JSON.stringify(JSON.parse(last.after).notes)!==JSON.stringify(doc.notes)
  if(changed)return confirmBox('撤销上次修改？','上次更新后新加的批注也会回退，聊天记录保留。','撤销',()=>undoBatch(last))
  return undoBatch(last)
 }
 const restore=()=>{
  historyStack.pop();const chat=doc.chat;doc=last.before;doc.chat=chat;if(desktop){mac.unread=validMarks(mac.unread,doc);sourceEdited()}focusId=0;renderDoc();newReview();toast('已回到第 '+doc.rev+' 版')
 }
 if(last.after!==JSON.stringify(doc))confirmBox('回到修改前的版本？','后续批注和文档约定也会回退。对话保留。','回退',restore)
 else restore()
}
