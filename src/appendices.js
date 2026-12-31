// Keep the original headings and their source offsets. Only the reader gets
// disclosures. The Markdown parser, exports and assistant see the full text.
const headingSelector='h1,h2,h3,h4,h5,h6'
let collapseAppendices=true
function headingText(el){
 const copy=el.cloneNode(true)
 for(const node of copy.querySelectorAll('.katex-mathml,.footJump,.editPoint,ins'))node.remove()
 return copy.textContent.trim()
}
function isAppendixTitle(text){
 const title=text.normalize('NFKC').replace(/^(?:\d+(?:\.\d+)*|[一二三四五六七八九十]+)[.、)\s]+/,'')
 return /^(?:附[录錄](?:[A-Z]|\d+|[一二三四五六七八九十甲乙丙丁]+)?|appendix|appendices)(?=$|[\s.:、,;\-–—(【\[])/i.test(title)
}
function foldAppendices(previous){
 const stack=[],counts=new Map()
 for(const el of [...article.children]){
  if(el.classList.contains('footnotes'))break
  const level=el.matches(headingSelector)?+el.tagName[1]:0
  if(level)while(stack.length&&stack.at(-1).level>=level)stack.pop()
  const parent=stack.at(-1)?.fold
  const title=level?headingText(el):''
  const next=el.nextElementSibling
  if(!level||!isAppendixTitle(title)||!next||next.matches('.footnotes')||
     (next.matches(headingSelector)&&+next.tagName[1]<=level)){
   if(parent)parent.append(el)
   continue
  }
  const fold=document.createElement('details'),summary=document.createElement('summary')
  fold.className='appendixFold'
  const count=(counts.get(title)||0)+1
  counts.set(title,count)
  fold.dataset.section=count+'|'+title
  fold.open=previous.get(fold.dataset.section)??!collapseAppendices
  if(parent)parent.append(fold)
  else el.before(fold)
  fold.append(summary);summary.append(el)
  // Selecting a heading, following a link or inspecting a comment must not
  // also toggle the section.
  summary.onclick=e=>{
   if(e.target.closest('a,button,mark,[role="button"]')||!getSelection().isCollapsed)e.preventDefault()
  }
  fold.ontoggle=()=>{
   if(!fold.isConnected)return
   clearTip();queueMath();scheduleMarkers();syncAppendixTOC();scheduleChapter()
  }
  stack.push({level,fold})
 }
}
function appendixState(){
 return new Map([...article.querySelectorAll('.appendixFold')].map(d=>[d.dataset.section,d.open]))
}
function applyAppendixDefault(collapse){
 if(collapseAppendices===collapse)return
 collapseAppendices=collapse
 readingLock=null
 for(const fold of article.querySelectorAll('.appendixFold'))fold.open=!collapse
}
function toggleAppendixDefault(){
 applyAppendixDefault(!collapseAppendices)
 if(desktop)bridge('reading',{collapseAppendices}).catch(e=>toast(issue(e)))
}
function revealTarget(el){
 for(let fold=el?.closest('.appendixFold');fold;fold=fold.parentElement.closest('.appendixFold'))fold.open=true
 const glossary=el?.closest('.glossFold')||(el?.classList.contains('glossTitle')?el.nextElementSibling:null)
 if(glossary?.matches('.glossFold'))glossary.open=true
}
function syncAppendixTOC(){
 if(tocBox.hidden||termTab)return
 const items=$('#contents').children
 for(const [i,c] of chapters.entries()){
  const item=items[i]
  const section=c.el.closest('.appendixFold')
  if(!section)continue
  const top=c.el.parentElement===section.firstElementChild
  const parent=top?section.parentElement:section
  item.hidden=!sourceMode&&!!parent.closest('.appendixFold:not([open])')
  if(top&&!sourceMode)item.setAttribute('aria-expanded',String(section.open))
  else item.removeAttribute('aria-expanded')
 }
}
