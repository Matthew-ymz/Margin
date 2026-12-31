// Use a Markdown offset and a screen y, not a percentage of two unrelated layouts.
const mirror=document.createElement('div')
mirror.setAttribute('aria-hidden','true')
mirror.className='sourceMirror'
document.body.append(mirror)
let sourceAnchor=null,readingLock=null,mathFrame=0
function queueMath(){
 cancelAnimationFrame(mathFrame)
 mathFrame=requestAnimationFrame(()=>{fitMath();stabilizeView()})
}
function fitMath(){
 const equations=$$('.formula.display .katex-display')
 const styleKey=size+':'+(article.classList.contains('serif')?1:0)
 const pending=[]
 for(const el of equations){
  const w=el.clientWidth
  if(!w)continue
  const key=w+':'+styleKey
  if(el._fitKey===key)continue
  pending.push({el,w,key})
 }
 if(!pending.length)return
 for(const {el} of pending)el.style.removeProperty('font-size')
 const sizes=pending.map(({el,w})=>{
  const html=el.querySelector('.katex-html')
  if(!html)return 1
  const tag=html.querySelector('.tag')
  const width=[...html.children].filter(child=>child.matches('.base')).reduce((n,c)=>n+c.getBoundingClientRect().width,0)
  return Math.min(1,Math.max(.80,(w-5-(tag?2*(tag.offsetWidth+10):0))/Math.max(1,width)))
 })
 pending.forEach(({el,key},i)=>{
  if(sizes[i]<1)el.style.fontSize=sizes[i]+'em'
  el._fitKey=key
 })
}
function spanRect(node,at){
 const r=document.createRange()
 const n=Math.min(at,Math.max(0,node.length-1))
 r.setStart(node,n);r.setEnd(node,Math.min(n+1,node.length))
 return r.getBoundingClientRect()
}
function tfocus(){return paper.getBoundingClientRect().top+Math.round(paper.clientHeight*.38)}
function center(r){return r.top+r.height/2}
function candidates(){
 return [...mappedBlocks,...blocks.filter(x=>!x.el.hasAttribute('data-src')).map(x=>({el:x.el,lo:x.a,hi:x.b}))]
}
$('#asText').addEventListener('mousedown',e=>e.preventDefault())
function lineAt(pos){
 const line=doc.raw.lastIndexOf('\n',pos-1)+1
 return doc.raw.slice(line,pos).match(/^(?:\s{0,3}(?:#{1,6}|[-+*>]|\d+\.))?\s*$/)?line:pos
}
function readPosition(){
 if(!doc||paper.hidden||!paper.clientHeight)return null
 const view=paper.getBoundingClientRect()
 const selection=getSelection()
 if(!selection.isCollapsed&&article.contains(selection.anchorNode)){
  const r=selection.getRangeAt(0),hit=captureSelection(r)
  const box=r.getClientRects()[0]
  if(hit&&box&&box.top>=view.top&&box.top<view.bottom)return {offset:hit.start,y:center(box)}
 }
 if(paper.scrollTop<2)return {offset:0,y:view.top,top:true}
 const target=tfocus(),rect=article.getBoundingClientRect()
 for(const frac of [.12,.33,.58]){
  const x=rect.left+rect.width*frac
  const caret=document.caretRangeFromPoint?.(x,target)
  const node=caret?.startContainer
  if(node&&node._source!=null&&article.contains(node)){
   const at=caret.startOffset,box=spanRect(node,at)
   if(Math.abs(center(box)-target)<24)return {offset:node._source+at,y:center(box)}
  }
 }
 let nearest=null,score=Infinity
 for(const {el,lo} of candidates()){
  const r=el.getBoundingClientRect()
  if(!r.height||r.bottom<view.top||r.top>view.bottom)continue
  const distance=Math.max(r.top-target,target-r.bottom,0)+Math.abs(center(r)-target)*.0001
  if(distance<score){score=distance;nearest={el,lo}}
 }
 if(!nearest)return {offset:0,y:view.top,top:true}
 const w=document.createTreeWalker(nearest.el,NodeFilter.SHOW_TEXT)
 let best={offset:lineAt(nearest.lo),y:center(nearest.el.getBoundingClientRect())},node
 while(node=w.nextNode()){
  if(node._source==null||!node.length)continue
  const low=center(spanRect(node,0)),high=center(spanRect(node,node.length-1))
  if(low>target+22||high<target-22)continue
  const i=closestOffset(node,target)
  return {offset:node._source+i,y:center(spanRect(node,i))}
 }
 return best
}
function closestOffset(node,y){
 let lo=0,hi=Math.max(0,node.length-1)
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2)
  if(center(spanRect(node,mid))<y)lo=mid+1
  else hi=mid
 }
 if(lo>0&&Math.abs(center(spanRect(node,lo-1))-y)<Math.abs(center(spanRect(node,lo))-y))lo--
 return lo
}
function sourceLine(){
 const s=getComputedStyle(sourceBox)
 for(const k of ['fontFamily','fontSize','fontStyle','fontWeight','lineHeight','letterSpacing','padding','textIndent','tabSize','wordSpacing','wordBreak','textAlign','direction','whiteSpace','overflowWrap'])mirror.style[k]=s[k]
 mirror.style.width=sourceBox.clientWidth+'px'
 const v=sourceBox.value+'\u200b'
 if(mirror.textContent!==v)mirror.textContent=v
 return mirror.firstChild
}
function rawToText(i){return normalLF(doc.raw.slice(0,i)).length}
function editPosition(){
 if(!doc||sourceArea.hidden)return null
 const top=sourceBox.getBoundingClientRect().top,scroll=sourceBox.scrollTop
 const node=sourceLine()
 const cursor=sourceBox.selectionStart
 if(sourceAnchor&&sourceAnchor.cursor===cursor&&Math.abs(scroll-sourceAnchor.scroll)<2&&sourceAnchor.rev===doc.rev)return sourceAnchor.pos
 let at=cursor,y=top+center(spanRect(node,cursor))-scroll
 if((sourceAnchor&&cursor===sourceAnchor.cursor)||y<top||y>top+sourceBox.clientHeight){
  if(scroll<2)return {offset:0,y:top,top:true}
  at=closestOffset(node,scroll+sourceBox.clientHeight*.34)
  y=top+center(spanRect(node,at))-scroll
 }
 return {offset:rawIndex(doc.raw,at),y}
}
function alignEditor(pos){
 readingLock=null
 const cursor=rawToText(pos?.offset||0)
 sourceBox.focus({preventScroll:true});sourceBox.setSelectionRange(cursor,cursor)
 const node=sourceLine()
 const top=sourceBox.getBoundingClientRect().top
 const y=Math.min(top+sourceBox.clientHeight-18,Math.max(top+18,pos?.y||top))
 sourceBox.scrollTop=pos&&!pos.top?Math.round(center(spanRect(node,cursor))+top-y):0
 sourceAnchor={pos,cursor,scroll:sourceBox.scrollTop,rev:doc.rev}
}
function placeRead(pos,reveal=false){
 if(!pos||paper.hidden||pos.top){paper.scrollTop=0;return}
 if(pos.rev===doc.rev&&pos.readerHeight===paper.scrollHeight&&pos.readerWidth===paper.clientWidth&&Number.isFinite(pos.readerTop)){
  paper.scrollTop=pos.readerTop
  return
 }
 let closest=null,distance=Infinity
 for(const item of candidates()){
  const gap=Math.max(item.lo-pos.offset,pos.offset-item.hi,0)
  if(gap<distance||(gap===distance&&item.hi-item.lo<closest.hi-closest.lo)){
   closest=item;distance=gap
  }
 }
 if(!closest)return
 if(reveal)revealTarget(closest.el)
 // On reopen the saved line may be inside a now-collapsed appendix.
 // Restore at its visible heading. Only explicit navigation expands it.
 let anchor=closest.el
 for(let fold=anchor.closest('.appendixFold:not([open])');fold;fold=fold.parentElement.closest('.appendixFold:not([open])')){
  anchor=fold.firstElementChild
 }
 let r=anchor.getBoundingClientRect()
 const walk=document.createTreeWalker(anchor,NodeFilter.SHOW_TEXT)
 let node
 while(node=walk.nextNode()){
  if(node._source==null||pos.offset<node._source||pos.offset>=node._source+node.length)continue
  r=spanRect(node,pos.offset-node._source);break
 }
 const view=paper.getBoundingClientRect()
 const y=Math.min(view.bottom-12,Math.max(view.top+12,pos.y))
 paper.scrollTop+=Math.round(center(r)-y)
}
function alignReader(pos,reveal=false){
 readingLock={pos,until:performance.now()+2800,doc}
 placeRead(pos,reveal)
}
function stabilizeView(){
 if(!sourceMode&&readingLock?.doc===doc&&performance.now()<readingLock.until)placeRead(readingLock.pos)
}
for(const e of ['wheel','touchstart','pointerdown','keydown'])window.addEventListener(e,()=>readingLock=null,{capture:true,passive:true})
new ResizeObserver(stabilizeView).observe(article)
document.fonts?.addEventListener('loadingdone',queueMath)
window.addEventListener('resize',queueMath)

