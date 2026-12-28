// Generated lists live outside the article, so they never become Markdown,
// annotation offsets, exported pages, or part of the assistant's input.
const noteButton=$('#noteLinks'),noteFoot=$('#noteFoot')
let noteRequest=null,footVisible=false
async function openNoteLink(href){
 if(!isNoteLink(href)||mac.committing||mac.syncing)return toast('请等文稿同步完成再打开笔记。')
 const key=mac.key
 pop.hidden=tools.hidden=true;clearTip()
 try{
  if(!await checkpoint())return toast('当前草稿尚未保存，请先检查文稿。')
  if(key===mac.key)await bridge('noteOpen',{text:href})
 }catch(e){toast(issue(e))}
}

function goToNoteFragment(fragment){
 if(!fragment||!doc)return
 const line=fragment.match(/^L(\d+)(?:-L?(\d+))?$/i)
 let offset,end,el
 if(line){
  const rows=[0]
  for(const m of doc.raw.matchAll(/\r\n?|\n/g))rows.push(m.index+m[0].length)
  offset=rows[+line[1]-1]
  end=rows[Math.max(+line[1],+(line[2]||0))]??doc.raw.length
  el=mappedBlocks.find(x=>x.hi>=offset&&x.lo<end)?.el
 }else{
  const slug=s=>s.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').replace(/\s+/g,'-')
  const used=new Set()
  for(const h of $$('article :is(h1,h2,h3,h4,h5,h6)')){
   const copy=h.cloneNode(true)
   for(const t of copy.querySelectorAll('.katex-mathml,.footJump'))t.remove()
   const name=copy.textContent.trim(),base=slug(name)
   let id=base,n=1
   while(used.has(id))id=base+'-'+n++
   used.add(id)
   if(name===fragment||id&&id===slug(fragment)){
    el=h;offset=h.querySelector('[data-src]')?._bounds?.[0];break
   }
  }
 }
 if(offset==null&&!el)return toast(line?'笔记中没有这一行。':'未找到标题「'+clip(fragment,45)+'」。')
 readingLock=null
 if(sourceMode){
  alignEditor({offset:offset||0,y:sourceBox.getBoundingClientRect().top+48})
  if(end!=null)sourceBox.setSelectionRange(rawToText(offset),rawToText(end))
  sourcePosition()
 }else{
  if(el)openGlossaryAt(el)
  if(offset!=null)alignReader({offset,y:paper.getBoundingClientRect().top+54})
  else el.scrollIntoView({block:'start'})
  el?.animate?.([{backgroundColor:'var(--select)'},{backgroundColor:'transparent'}],{duration:1600})
 }
 trackChapter()
}

// Only infer suggestions from shared references and overlapping title/filename
// terms. They are never counted as citations.
function noteTerms(s){
 const ignore=new Set(['readme','notes','note','untitled','md','the','and','for','with','笔记','报告','分析','研究','实验','方法','说明','数据','结果'])
 const words=s.toLowerCase().match(/[a-z][a-z0-9]+|[\p{Script=Han}]{2,}/gu)||[]
 const keys=new Set()
 for(const word of words){
  if(/^[a-z]/.test(word)){if(!ignore.has(word))keys.add(word);continue}
  for(let i=0;i+1<word.length;i++){
   const pair=word.slice(i,i+2)
   if(!ignore.has(pair)&&!/[的与和及在对]/.test(pair))keys.add(pair)
  }
 }
 return keys
}
function noteGroups(data,query=''){
 const rows=data.rows
 const q=query.trim().toLowerCase()
 if(q)return [['搜索结果',rows.filter(r=>(r.title+' '+r.label+' '+r.relative).toLowerCase().includes(q))]]
 const terms=noteTerms(data.title+' '+doc.name.replace(/\.[^.]+$/,''))
 const cited=[],back=[],mutual=[],similar=[],siblings=[]
 for(const r of rows){
  if(r.incoming&&r.outgoing){mutual.push(r);continue}
  if(r.outgoing){cited.push(r);continue}
  if(r.incoming){back.push(r);continue}
  const name=r.relative.split('/').pop().replace(/\.[^.]+$/,'')
  const matches=[...noteTerms(name+' '+r.title)].filter(w=>terms.has(w))
  const sameFolder=!r.relative.includes('/')
  const score=2*r.shared+(r.secondHop?2:0)+matches.reduce((sum,w)=>sum+(/^[a-z]/.test(w)?3:1),0)
  if(score>=2)similar.push({...r,score:score+(sameFolder?4:0)})
  else if(sameFolder)siblings.push(r)
 }
 similar.sort((a,b)=>b.score-a.score)
 const groups=[['互相引用',mutual],['本文引用',cited],['引用本文',back],['可能相关',similar.slice(0,3)]]
 if(!groups.some(([,items])=>items.length))groups.push(['同一文件夹',siblings.slice(0,5)])
 return groups.filter(([,items])=>items.length)
}
function noteRow(r,compact){
 const title=r.label||r.title
 const href=r.href+(r.fragment?'#'+encodeURIComponent(r.fragment):'')
 return '<div class="noteRow"><a class="link noteLink" href="'+esc(href)+'" data-note-href="'+esc(href)+'" title="'+esc(r.title+' · '+r.relative)+'">'+
  icon('file')+'<span><strong>'+esc(title)+'</strong><small>'+esc(r.relative)+'</small></span></a>'+
  (compact?'':'<button data-copy-note="'+esc(r.href)+'" title="复制 Markdown 引用" aria-label="复制引用 · '+esc(title)+'">'+icon('copy')+'</button>')+'</div>'
}
function fillNoteList(holder,data,query='',compact=false){
 const groups=noteGroups(data,query)
 holder.innerHTML=groups.map(([name,rows])=>rows.length?
  '<section><h4>'+name+'<span>'+rows.length+'</span></h4>'+rows.slice(0,compact?3:100).map(r=>noteRow(r,compact)).join('')+
  (!compact&&rows.length>100?'<div class="noteEmpty">仅展示前 100 项，可继续输入缩小范围。</div>':'')+'</section>':'').join('')
 if(!holder.children.length)holder.innerHTML='<div class="noteEmpty">'+(query?'没有找到匹配的 Markdown 笔记。':'暂无关联笔记。可搜索标题或文件名，复制引用到文稿中。')+'</div>'
 for(const b of holder.querySelectorAll('[data-copy-note]'))b.onclick=async()=>{
  const row=data.rows.find(r=>r.href===b.dataset.copyNote)
  if(!row)return
  try{
   if(!await bridge('noteCopy',{text:row.href+(row.fragment?'#'+encodeURIComponent(row.fragment):''),title:row.label||row.title}))throw Error('复制失败。')
   b.innerHTML=icon('ok')
   setTimeout(()=>b.innerHTML=icon('copy'),1500)
   toast('已复制 Markdown 链接，可粘贴到源码中。')
  }catch(e){toast(issue(e))}
 }
}
function invalidateNoteLinks(){
 noteRequest=null
 if($('#noteMenu'))pop.hidden=true
 refreshNoteFooter()
}
async function getNotes(){
 const key=mac.key,raw=doc.raw
 if(noteRequest?.raw===raw&&noteRequest.key===key)return noteRequest.job
 const job=bridge('noteIndex',{text:raw}).then(data=>{
  if(key!==mac.key||doc.raw!==raw||noteRequest?.job!==job)return null
  if(data.error)throw Error(data.error)
  return data
 })
 noteRequest={job,key,raw}
 try{
  const data=await job
  if(!data)return null
  const list=noteFoot.querySelector('.noteList')
  if(list)fillNoteList(list,data,'',true)
  return data
 }finally{if(noteRequest?.job===job)noteRequest=null}
}
function refreshNoteFooter(){
 if(!footVisible||noteFoot.hidden)return
 getNotes().catch(e=>{
  const list=noteFoot.querySelector('.noteList')
  if(list)list.textContent=issue(e)
 })
}
function mountNoteLinks(){
 const visible=mac.writable&&/\.(md|markdown|mdown)$/i.test(doc.name)
 noteButton.hidden=noteFoot.hidden=!visible
 if(!visible){noteFoot.replaceChildren();return}
 noteFoot.innerHTML='<div class="noteHeading">'+icon('chain')+'关联笔记<span class="space"></span><button>查看全部 '+icon('arrow')+'</button></div><div class="noteList"><div class="noteEmpty">正在查找笔记…</div></div>'
 noteFoot.querySelector('button').onclick=showNoteLinks
 refreshNoteFooter()
}
new IntersectionObserver(([e])=>{
 footVisible=e.isIntersecting
 refreshNoteFooter()
},{root:paper,rootMargin:'0px 0px 250px 0px'}).observe(noteFoot)
async function showNoteLinks(){
 if(noteButton.hidden||dialog.open)return
 if(sourceMode)commitSource(true)
 clearTip();tools.hidden=true
 pop.innerHTML='<section id="noteMenu"><div class="noteHeading">'+icon('chain')+'关联笔记<span class="space"></span><button aria-label="关闭">'+icon('x')+'</button></div>'+
 '<label>'+icon('search')+'<input type="search" placeholder="搜索笔记标题或文件名" aria-label="搜索笔记" spellcheck="false"></label>'+
 '<div class="noteList"><div class="noteEmpty">正在查找笔记…</div></div><div class="noteScope"></div></section>'
 pop.hidden=false
 const menu=$('#noteMenu'),field=menu.querySelector('input'),list=menu.querySelector('.noteList')
 const position=()=>{const r=noteButton.getBoundingClientRect();place(pop,r.left-50,r.bottom+9)}
 menu.querySelector('button').onclick=()=>{pop.hidden=true;noteButton.focus()}
 position();field.focus()
 try{
  const data=await getNotes()
  if(!menu.isConnected)return
  if(!data){list.textContent='文稿有变化，请重新打开关联笔记。';return}
  const render=()=>{fillNoteList(list,data,field.value);list.scrollTop=0;position()}
  field.oninput=render
  field.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){
    const first=list.querySelector('[data-note-href]')
    if(first)openNoteLink(first.dataset.noteHref)
   }
  }
  menu.querySelector('.noteScope').textContent=data.scope+' · '+data.rows.length+' 份笔记'+(data.limited?'（部分索引）':'')+'　点击右侧图标复制引用'
  render()
 }catch(e){list.textContent=issue(e)}
}
noteButton.onclick=showNoteLinks
