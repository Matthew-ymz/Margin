const colorMedia=matchMedia('(prefers-color-scheme:dark)')
let theme='system',chapters=[],activeChapter=-1,searchItems=[],foundIndex=-1
const term=$('#findTerm'),findBar=$('#finder'),tocBox=$('#toc')
const themes={system:'跟随系统',light:'浅色',paper:'米色',dark:'深色'}
function storeReading(){
 if(desktop)bridge('reading',{theme,outline:!tocBox.hidden,terms:termsEnabled}).catch(()=>{})
}
function useTheme(choice){
 theme=Object.hasOwn(themes,choice)?choice:'system'
 document.documentElement.dataset.theme=theme==='system'?(colorMedia.matches?'dark':'light'):theme
}
function readingMenu(){
 const b=$('#type')
 popup(b,`<div class="readingSize"><button data-f="smaller" aria-label="缩小字号">${icon('minus')}</button><span>${size} px</span><button data-f="larger" aria-label="放大字号">${icon('plus')}</button></div>
 <div class="colors">${Object.entries(themes).map(([key,label])=>`<button data-f="color" data-choice="${key}"><i class="swatch ${key}"></i>${label}<span class="space"></span>${theme===key?icon('ok'):''}</button>`).join('')}</div>
 <button data-f="appendices" role="checkbox" aria-checked="${collapseAppendices}">${icon('list')}默认折叠附录<span class="space"></span>${collapseAppendices?icon('ok'):''}</button>
 ${menuItem('terms',termsEnabled?'关闭术语注解':'开启术语注解','note')}${menuItem('font',article.classList.contains('serif')?'切换到黑体':'切换到宋体','pen')}${menuItem('focus','收起侧栏','focus')}`,
 {appendices:toggleAppendixDefault,terms:toggleTerms,color:t=>{useTheme(t.dataset.choice);storeReading()},smaller:()=>fontSize(-1),larger:()=>fontSize(1),
  font:()=>{article.classList.toggle('serif');markers()},focus:()=>side(false)})
}
useTheme(theme);colorMedia.addEventListener('change',()=>useTheme(theme))
function toggleTOC(on=tocBox.hidden,save=true){
 if(typeof on!=='boolean')on=tocBox.hidden
 const pos=sourceMode?editPosition():readPosition()
 clearTip()
 tocBox.hidden=!on;$('#outline').setAttribute('aria-pressed',String(on))
 if(on)drawTOC()
 if(save)storeReading()
 if(pos){
  if(sourceMode)alignEditor(pos)
  else{fitMath();alignReader(pos);markers()}
 }
}
$('#tocClose').onclick=()=>toggleTOC(false)
function drawTOC(){
 $('#tocChapters').setAttribute('aria-pressed',String(!termTab))
 $('#tocTerms').setAttribute('aria-pressed',String(termTab))
 $('#contents').hidden=termTab;$('#termPane').hidden=!termTab
 if(termTab){drawTermBook();return}
 const list=$('#contents')
 chapters=[...article.querySelectorAll(headingSelector)].map(el=>{
  return {el,text:headingText(el),depth:+el.tagName[1],offset:el.querySelector('[data-src]')?._bounds?.[0]||0}
 })
 activeChapter=-1
 const min=Math.min(...chapters.map(c=>c.depth))
 list.innerHTML=chapters.map((c,i)=>`<button data-heading="${i}" style="--depth:${Math.min(4,c.depth-min)}" title="${esc(c.text)}">${esc(c.text)}</button>`).join('')||'<div class="empty">暂无标题</div>'
 for(const b of list.children)if(b.dataset.heading!=null)b.onclick=()=>{
  const c=chapters[+b.dataset.heading]
  if(sourceMode){
   if(editingSource){commitSource();return}
   alignEditor({offset:c.offset,y:sourceBox.getBoundingClientRect().top+42})
   sourcePosition()
  }else{
   readingLock=null
   if(b.getAttribute('aria-expanded')==='true')c.el.closest('.appendixFold').open=false
   else revealTarget(c.el)
   syncAppendixTOC()
   c.el.scrollIntoView({block:'start'})
  }
  trackChapter()
 }
 syncAppendixTOC()
 trackChapter()
}
function trackChapter(){
 if(tocBox.hidden||termTab||!chapters.length)return
 let index=0
 const y=paper.getBoundingClientRect().top+62
 const at=sourceMode?editPosition()?.offset:0
 const items=$('#contents').children
 for(const [i,c] of chapters.entries()){
  if(items[i].hidden)continue
  if(sourceMode?c.offset<=at:c.el.getBoundingClientRect().top<=y)index=i
  else break
 }
 if(!sourceMode&&paper.scrollTop>0&&paper.scrollTop+paper.clientHeight>=paper.scrollHeight-2){
  index=chapters.length-1
  while(index>0&&items[index].hidden)index--
 }
 if(index===activeChapter)return
 activeChapter=index
 const list=$('#contents'),b=list.children[index]
 for(const item of list.children)item.classList.toggle('current',item===b)
 if(!b)return
 const box=b.getBoundingClientRect(),view=list.getBoundingClientRect()
 if(box.top<view.top||box.bottom>view.bottom)list.scrollTop+=box.top-view.top-list.clientHeight/3
}
let chapterFrame=0
function scheduleChapter(){
 if(!tocBox.hidden&&!chapterFrame)chapterFrame=requestAnimationFrame(()=>{chapterFrame=0;trackChapter()})
}
for(const el of [paper,sourceBox])el.addEventListener('scroll',scheduleChapter)
function updateReadingTools(){
 if(!tocBox.hidden)drawTOC()
 refreshSearch()
}
function searchMatches(text,q,add){
 const compare=text.toLowerCase()
 for(let pos=0;pos<compare.length;){
  const i=compare.indexOf(q,pos)
  if(i<0)break
  add(i,i+q.length)
  pos=i+q.length
 }
}
function previewMatches(q){
 const result=[]
 const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
 let group=null,records=[],chars=''
 function flush(){
  if(!chars)return
  let idx=0
  searchMatches(chars,q,(i,j)=>{
   while(idx<records.length-1&&records[idx].end<=i)idx++
   const first=records[idx]
   while(idx<records.length-1&&records[idx].end<j)idx++
   const last=records[idx],r=new Range()
   r.setStart(first.node,i-first.start)
   r.setEnd(last.node,j-last.start)
   result.push(r)
  })
  chars='';records=[]
 }
 let n
 while(n=walker.nextNode()){
  const p=n.parentElement
  if(!n.length||p.closest('.katex-mathml,.metadataBox:not([open]) div,.editPoint'))continue
  const g=p.closest('[data-src],td,th,pre,.footLine,.formula,.metadataBox,li,p,h1,h2,h3,h4,h5,h6')
  if(group!==g){flush();group=g}
  records.push({node:n,start:chars.length,end:chars.length+n.length})
  chars+=n.data
 }
 flush()
 // LaTeX control sequences such as \gamma can be searched directly.
 if(q.includes('\\'))for(const a of $$('article .katex-mathml annotation')){
  if(!a.textContent.toLowerCase().includes(q))continue
  const r=new Range();r.selectNodeContents(a.closest('.formula').querySelector('.katex-html'));result.push(r)
 }
 return result
}
function closeSearch(){
 findBar.hidden=true
 CSS.highlights?.delete('matched');CSS.highlights?.delete('reading-hit')
 for(const old of $$('.searchFocus'))old.classList.remove('searchFocus')
 searchItems=[];foundIndex=-1
}
function openSearch(){
 if(dialog.open)return
 const s=getSelection()
 const str=sourceMode?sourceBox.value.slice(sourceBox.selectionStart,sourceBox.selectionEnd):
  (!s.isCollapsed&&article.contains(s.anchorNode)?s.toString():'')
 if(str.trim()&&str.length<=90)term.value=str.trim()
 findBar.hidden=false;tools.hidden=true
 term.focus();term.select();refreshSearch()
}
function moveToHit(scroll){
 $('#hitCount').textContent=searchItems.length?(foundIndex+1)+' / '+searchItems.length:term.value?'0 / 0':''
 for(const old of $$('.searchFocus'))old.classList.remove('searchFocus')
 const hit=searchItems[foundIndex]
 CSS.highlights?.delete('reading-hit')
 if(!hit)return
 if(sourceMode){
  if(!scroll)return
  const [a,b]=hit
  sourceBox.setSelectionRange(a,b)
  sourceBox.scrollTop=center(spanRect(sourceLine(),a))-sourceBox.clientHeight*.35
  sourcePosition()
 }else{
  if(CSS.highlights&&window.Highlight)CSS.highlights.set('reading-hit',new Highlight(hit))
  else (hit.startContainer.parentElement||article).classList.add('searchFocus')
  if(scroll){
   revealTarget(hit.startContainer.nodeType===3?hit.startContainer.parentElement:hit.startContainer)
   const pos=hit.getBoundingClientRect(),view=paper.getBoundingClientRect()
   readingLock=null
   paper.scrollTop+=pos.top-view.top-paper.clientHeight*.35
   const box=hit.startContainer.parentElement?.closest('table,.formula.display,pre')
   if(box&&box.scrollWidth>box.clientWidth)box.scrollLeft+=pos.left-box.getBoundingClientRect().left-30
  }
 }
}
function refreshSearch(scroll=false){
 if(findBar.hidden)return
 const q=term.value.toLowerCase()
 CSS.highlights?.delete('matched')
 searchItems=[]
 if(q){
  if(sourceMode)searchMatches(sourceBox.value,q,(a,b)=>searchItems.push([a,b]))
  else {
   searchItems=previewMatches(q)
   if(CSS.highlights&&window.Highlight){
    const all=new Highlight()
    for(const r of searchItems)all.add(r)
    CSS.highlights.set('matched',all)
   }
  }
 }
 foundIndex=searchItems.length?Math.max(0,Math.min(foundIndex,searchItems.length-1)):-1
 moveToHit(scroll)
}
function moveHit(dir){
 if(findBar.hidden){openSearch();return}
 if(!searchItems.length)return
 foundIndex=(foundIndex+dir+searchItems.length)%searchItems.length;moveToHit(true)
}
function updateSourceSearch(){if(!findBar.hidden)refreshSearch()}
$('#openFind').onclick=openSearch
$('#prevHit').onclick=()=>moveHit(-1)
$('#nextHit').onclick=()=>moveHit(1)
$('#endFind').onclick=closeSearch
term.oninput=()=>{foundIndex=0;refreshSearch(true)}
term.onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();moveHit(e.shiftKey?-1:1)}
}
document.addEventListener('keydown',e=>{
 if(dialog.open||e.isComposing||(!e.metaKey&&!e.ctrlKey))return
 if(e.key.toLowerCase()==='f'){e.preventDefault();openSearch()}
 if(e.key.toLowerCase()==='g'){e.preventDefault();moveHit(e.shiftKey?-1:1)}
 if(e.key.toLowerCase()==='y'){e.preventDefault();toggleTOC()}
})

