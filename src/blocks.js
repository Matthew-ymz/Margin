// Preview coordinates are UTF-16 ranges in the original Markdown, including delimiters.
let sourceMode=false, blocks=[], mappedBlocks=[], articleAtoms=[], editingSource=false, beforeEdit=null, movingNote=0
let addBtnTemplate=null
function beginMove(id){
 movingNote=id
 if(sourceMode)changeView(false)
 $('#mark').textContent='移到这里'
 toast('划选新的原文后点“移到这里”，或直接点击段落旁的 ＋。按 Esc 取消。')
}
function clearMove(){
 movingNote=0
 $('#mark').innerHTML=icon('note')+'批注'
}
function attachOrEdit(target,replace=false){
 const old=noteBy(movingNote)
 if(!old)return noteEdit(target,replace)
 if(old.region){
  const path=singlePicture(target.quote)
  if(!path)return toast('局部批注需要定位到一张图片。请点图片旁的 ＋。')
  old.region.path=path
 }
 old.start=target.start;old.quote=target.quote;old.after=null;old.source=''
 delete old.detached;delete old.why;delete old.outcome;chosen.delete(old.id);clearMove()
 focusId=old.id;refreshNotes();renderPanel();toast('已重新定位批注 '+old.id)
}
const sourceBox=$('#sourceText'),sourceArea=$('#sourceArea')
const boundEnd=n=>n.start+n.quote.length
const overlap=(a,b)=>!a.detached&&!b.detached&&a.start<boundEnd(b)&&b.start<boundEnd(a)
function singlePicture(quote){
 if(!quote.startsWith('!['))return
 const children=md.parseInline(quote,{})[0]?.children
 if(children?.length===1&&children[0].type==='image')return children[0].attrGet('src')
}
function canReplaceAnchor(note,quote){
 // A line diff can pair a deleted figure with an unrelated paragraph.
 // Keep the original quote for repositioning, including the region geometry.
 if(note.region)return singlePicture(quote)===note.region.path
 return !singlePicture(note.quote)||!!singlePicture(quote)
}
function reanchor(next,at,oldEnd,insert,omit=0){
 const newEnd=at+insert.length,delta=newEnd-oldEnd
 const old=next.raw
 next.raw=old.slice(0,at)+insert+old.slice(oldEnd)
 for(const n of next.notes){
  if(n.id===omit)continue
  const end=boundEnd(n)
  if(n.detached)continue
  if(end<=at)continue
  if(n.start>=oldEnd){n.start+=delta;continue}
  const lo=Math.min(at,n.start),hi=Math.max(end+delta,newEnd)
  const scope=next.raw.slice(lo,hi)
  const found=scope.indexOf(n.quote)
  if(found>=0&&found===scope.lastIndexOf(n.quote)){n.start=lo+found;continue}
  n.after=null;n.source='';delete n.why;chosen.delete(n.id)
  if(n.start<=at&&end>=oldEnd&&scope.trim()&&canReplaceAnchor(n,scope)){n.quote=scope}
  else n.detached=true
 }
}
function sourceChange(){
 const raw=doc.raw,linebreak=raw.includes('\r\n')?'\r\n':'\n'
 const fresh=sourceBox.value.replace(/\n/g,linebreak)
 if(raw===fresh)return
 let a=0,z=0
 while(a<raw.length&&a<fresh.length&&raw[a]===fresh[a])a++
 while(z<raw.length-a&&z<fresh.length-a&&raw[raw.length-z-1]===fresh[fresh.length-z-1])z++
 if(!editingSource){beforeEdit=structuredClone(doc);doc.rev++;editingSource=true}
 reanchor(doc,a,raw.length-z,fresh.slice(a,fresh.length-z))
 tools.hidden=true
 sourcePosition()
 if(desktop){moveUnread(a,raw.length-z,fresh.length-z-a);sourceEdited()}
 updateSourceSearch()
}
function sourcePosition(){
 const line=sourceBox.value.slice(0,sourceBox.selectionStart).split('\n').length
 $('#sourceInfo').textContent='Markdown · 第 '+line+' 行 · '+sourceBox.value.length+' 字符'
}
function commitSource(keepPanel=false){
 if(!editingSource)return
 if(beforeEdit.raw===doc.raw){doc.rev=beforeEdit.rev;doc.notes=beforeEdit.notes}
 else historyStack.push({before:beforeEdit,after:JSON.stringify(doc)})
 editingSource=false;beforeEdit=null
 renderDoc();if(!keepPanel)renderPanel()
 if(desktop)checkpoint()
}
function changeView(next){
 clearTip()
 if(dialog.open||!doc)return
 tools.hidden=pop.hidden=true
 if(next===sourceMode)return
 const target=next?readPosition():editPosition()
 if(next&&target)Object.assign(target,{readerTop:paper.scrollTop,readerHeight:paper.scrollHeight,readerWidth:paper.clientWidth,rev:doc.rev})
 if(!next)commitSource()
 sourceMode=next
 sourceArea.hidden=!next;paper.hidden=next
 $('#asText').classList.toggle('on',next);$('#asPage').classList.toggle('on',!next)
 $('#asText').setAttribute('aria-pressed',String(next));$('#asPage').setAttribute('aria-pressed',String(!next))
 $('#outline').disabled=false;$('#type').disabled=false
 if(next){
  sourceBox.value=doc.raw
  alignEditor(target)
  sourcePosition()
 }else{
  fitMath()
  alignReader(target,true)
  markers()
 }
 refreshSearch();syncAppendixTOC();trackChapter()
 if(desktop)schedule()
}
function sourceNote(){
 let a=sourceBox.selectionStart,b=sourceBox.selectionEnd
 if(a===b){
  a=sourceBox.value.lastIndexOf('\n',a-1)+1
  b=sourceBox.value.indexOf('\n',b);if(b<0)b=sourceBox.value.length
 }
 const part=sourceBox.value.slice(a,b)
 if(!part.trim())return toast('请先选择一段源码。')
 a+=part.length-part.trimStart().length
 const convert=s=>doc.raw.includes('\r\n')?s.replace(/\n/g,'\r\n'):s
 const start=convert(sourceBox.value.slice(0,a)).length,quote=convert(part.trim())
 commitSource()
 if(doc.raw.startsWith(quote,start))attachOrEdit({start,quote})
}
$('#asText').onclick=()=>changeView(true)
$('#asPage').onclick=()=>changeView(false)
$('#sourceNote').onclick=sourceNote
sourceBox.addEventListener('input',sourceChange)
sourceBox.addEventListener('blur',()=>commitSource(true))
sourceBox.addEventListener('select',sourcePosition)
sourceBox.addEventListener('keyup',sourcePosition)
sourceBox.addEventListener('click',sourcePosition)
sourceBox.addEventListener('keydown',e=>{
 if(e.isComposing)return
 if((e.metaKey||e.ctrlKey)&&e.altKey&&e.key.toLowerCase()==='m'){e.preventDefault();sourceNote()}
})
document.addEventListener('keydown',e=>{
 if(!e.isComposing&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='e'){e.preventDefault();changeView(!sourceMode)}
})
// Capture the full Markdown for atomic inline nodes at parse time. Link labels
// remain individually selectable, the destination is included when crossed.
for(const key of ['image','backticks','formula','link']){
 const rule=md.inline.ruler.__rules__.find(r=>r.name===key)
 if(!rule)continue
 const original=rule.fn
 md.inline.ruler.at(key,(state,silent)=>{
  const start=state.pos,num=state.tokens.length
  const matched=original(state,silent)
  if(matched&&!silent){
   const type={link:'link_open',backticks:'code_inline',image:'image',formula:'formula'}[key]
   const t=state.tokens.slice(num).find(t=>t.type===type&&!t._literal)
   if(t){t._literal=state.src.slice(start,state.pos);t._offset=start}
  }
  return matched
 })
}
const normalLF=s=>s.replace(/\r\n?/g,'\n')
function rawIndex(str,n){
 if(!str.includes('\r\n'))return n
 let j=0
 for(let i=0;i<n;i++){if(str[j]==='\r'&&str[j+1]==='\n')j++;j++}
 return j
}
function prepareArticle(){
 const src=doc.raw,lines=[0]
 for(const m of src.matchAll(/\r\n?|\n/g))lines.push(m.index+m[0].length)
 const tokens=md.parse(src,{}),mapped=[]
 let row=null,prior=0
 const nodeTokens=[]
 for(const t of tokens){
  if(t.type==='tr_open')row=t.map
  if(t.type==='tr_close')row=null
  if(t.type==='inline'&&(t.map||row)){
   const span=t.map||row
   let lo=lines[span[0]],hi=lines[span[1]]??src.length
   const from=Math.max(lo,prior),raw=src.slice(from,hi)
   const i=normalLF(raw).indexOf(t.content)
   if(i>=0&&t.content.length){
    lo=from+rawIndex(raw,i);hi=from+rawIndex(raw,i+t.content.length);prior=hi
   }else{
    const rawBlock=src.slice(lo,hi)
    lo+=rawBlock.length-rawBlock.trimStart().length
    hi-=rawBlock.length-rawBlock.trimEnd().length
   }
   const atom=[]
   for(const c of t.children)if(c._literal){
    const a=lo+rawIndex(src.slice(lo,hi),c._offset)
    const b=a+rawIndex(src.slice(a,hi),c._literal.length)
    if(normalLF(src.slice(a,b))===c._literal)atom.push({a,b,type:c.type})
   }
   const idx=mapped.push({lo,hi,atom,table:!!row})-1
   t.children.unshift({type:'html_inline',content:`<span data-src="${idx}">`})
   t.children.push({type:'html_inline',content:'</span>'})
  }else if(['equation','fence','code_block'].includes(t.type)&&t.map){
   const lo=lines[t.map[0]],hi=lo+src.slice(lo,lines[t.map[1]]??src.length).trimEnd().length
   nodeTokens.push({lo,hi,kind:t.type==='equation'?'公式':'代码块'})
  }
 }
 article.innerHTML=md.renderer.render(tokens,md.options,{})
 if(!src.trim())article.innerHTML='<p class="quiet">这份文档还是空的。</p>'
 blocks=[];mappedBlocks=[]
 const atoms=[]
 function atomic(el,a,b,kind){
  el._bounds=[a,b];atoms.push({el,a,b})
  if(kind)blocks.push({el,a,b,kind})
 }
 for(const [i,el] of $$('article div.formula.display,article pre').entries()){
  const t=nodeTokens[i];if(t)atomic(el,t.lo,t.hi,t.kind)
 }
 for(const el of $$('article [data-src]')){
  const {lo,hi,atom,table}=mapped[+el.dataset.src]
  el._bounds=[lo,hi]
  mappedBlocks.push({el,lo,hi})
  let cursor=lo
  const pool={image:[],link_open:[],formula:[],code_inline:[]}
  for(const a of atom)pool[a.type].push(a)
  for(const part of el.querySelectorAll('.imgAlt,.figure,.formula,code,.link')){
   const type=part.matches('code')?'code_inline':part.matches('.link')?'link_open':part.matches('.formula')?'formula':'image'
   const a=pool[type].shift()
   if(a)atomic(part,a.a,a.b,type==='image'?'图片':null)
  }
  const pureFig=el.children.length===1&&el.firstElementChild.matches('.imgAlt,.figure')&&![...el.childNodes].some(n=>n.nodeType===3&&n.data.trim())
  if(!table&&!pureFig&&hi>lo)blocks.push({el,a:lo,b:hi,kind:el.closest('h1,h2,h3,h4,h5,h6')?'标题':'段落'})
  const nodes=[]
  function scan(n){
   if(n.nodeType===3){if(n.data.trim())nodes.push(n);return}
   if(n!==el&&n.matches?.('.imgAlt,.figure,.formula')){if(n._bounds)nodes.push(n);return}
   if(n._bounds&&n!==el)nodes.push({barrier:n._bounds[0]})
   for(const child of n.childNodes)scan(child)
   if(n._bounds&&n!==el)nodes.push({barrier:n._bounds[1]})
  }
  scan(el)
  let back=hi
  for(let j=nodes.length-1;j>=0;j--){
   const node=nodes[j]
   if(node.barrier!=null){back=node.barrier;continue}
   if(node._bounds){back=node._bounds[0];continue}
   const at=src.slice(lo,back).lastIndexOf(node.data)
   if(at>=0){back=lo+at;node._back=back}
  }
  for(const node of nodes){
   if(node.barrier!=null){cursor=node.barrier;continue}
   if(node._bounds){cursor=node._bounds[1];continue}
   const found=src.slice(cursor,hi).indexOf(node.data)
   if(found<0)continue
   const at=cursor+found
   cursor=at+node.data.length
   if(at===node._back)node._source=at
  }
  for(const span of [...el.querySelectorAll('em,strong,s')].reverse()){
   const token=span.tagName==='EM'?1:2
   const a=offsetAt(span,0,true),b=offsetAt(span,span.childNodes.length,false)
   if(a!=null&&b!=null&&a>=lo+token&&b+token<=hi&&src.slice(a-token,a)===src.slice(b,b+token))span._bounds=[a-token,b+token]
  }
 }
 articleAtoms=atoms
 buildAddButtons()
 return atoms
}
function unwrapElement(el){
 const parent=el.parentNode
 if(!parent)return
 while(el.firstChild)parent.insertBefore(el.firstChild,el)
 el.remove()
}
function mergeAdjacentText(root){
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
 const nodes=[]
 let n
 while(n=walk.nextNode())if(n._source!=null)nodes.push(n)
 for(const t of nodes){
  if(!t.isConnected)continue
  while(t.nextSibling&&t.nextSibling.nodeType===3&&t.nextSibling._source===t._source+t.data.length){
   t.appendData(t.nextSibling.data)
   t.nextSibling.remove()
  }
 }
}
function clearNoteMarks(){
 const removed=article.querySelectorAll('mark[data-id]+ins,mark.approx')
 for(const el of removed)el.remove()
 const marks=[...article.querySelectorAll('mark[data-id]')].reverse()
 for(const m of marks)unwrapElement(m)
 if(marks.length||removed.length)mergeAdjacentText(article)
}
function buildAddButtons(){
 const host=$('#gutter')
 if(!addBtnTemplate){
  addBtnTemplate=document.createElement('button')
  addBtnTemplate.className='addHere'
  addBtnTemplate.innerHTML=icon('plus')
  addBtnTemplate.style.left='-36px'
 }
 const frag=document.createDocumentFragment()
 for(const item of blocks){
  const b=addBtnTemplate.cloneNode(true)
  b.setAttribute('aria-label','给'+item.kind+'添加批注')
  b.title='批注'+item.kind
  b.onclick=()=>{
   const rect=item.el.getClientRects()[0]
   if(rect)attachOrEdit({start:item.a,quote:doc.raw.slice(item.a,item.b),box:rect,kind:item.kind})
  }
  let leaveTimer
  const reveal=()=>{clearTimeout(leaveTimer);b.classList.add('hovered')}
  const fade=()=>{clearTimeout(leaveTimer);leaveTimer=setTimeout(()=>b.classList.remove('hovered'),260)}
  b.onmouseenter=item.el.onmouseenter=reveal
  b.onmouseleave=item.el.onmouseleave=fade
  item._btn=b;item._top=null
  frag.append(b)
 }
 host.replaceChildren(frag)
}
function paintNotes(atoms){
 const list=ordered().filter(n=>!n.detached)
 if(!list.length)return
 const nodes=[],walk=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
 let t
 while(t=walk.nextNode())if(t._source!=null)nodes.push(t)
 const anchors=new Map()
 function bind(target,n){
  target.dataset.id=n.id;target.title=n.body
  if(tab==='review'&&chosen.has(n.id)&&ready(n))target.classList.add('old')
  const pair=anchors.get(n.id)||{first:target}
  pair.last=target;anchors.set(n.id,pair)
 }
 for(const node of nodes){
  const a=node._source,b=a+node.data.length
  const matches=list.filter(n=>n.start<b&&boundEnd(n)>a)
  if(!matches.length)continue
  const edges=[...new Set([a,b,...matches.flatMap(n=>[Math.max(a,n.start),Math.min(b,boundEnd(n))])])].sort((x,y)=>x-y)
  const frag=document.createDocumentFragment()
  for(let i=1;i<edges.length;i++){
   const start=edges[i-1],end=edges[i]
   let child=document.createTextNode(doc.raw.slice(start,end));child._source=start
   for(const n of matches)if(n.start<=start&&boundEnd(n)>=end){
    const mark=document.createElement('mark');bind(mark,n);mark.append(child);child=mark
   }
   frag.append(child)
  }
  node.replaceWith(frag)
 }
 for(const {el,a,b} of atoms){
  if(el.matches('code,.link'))continue
  for(const n of list)if(n.start<b&&boundEnd(n)>a){
   const m=document.createElement('mark')
   m.className='atomicMark'
   if(el.matches('.imgAlt,.figure,pre,div.formula'))m.classList.add('pictureMark')
   el.replaceWith(m);m.append(el);bind(m,n)
  }
 }
 for(const n of list){
  const anchor=anchors.get(n.id)
  if(!anchor){
   const group=mappedBlocks.find(g=>g.lo<=n.start&&n.start<g.hi)
   if(group){const mark=document.createElement('mark');mark.className='approx';bind(mark,n);group.el.prepend(mark)}
   continue
  }
  if(tab==='review'&&chosen.has(n.id)&&ready(n)){
   const all=article.querySelectorAll(`mark[data-id="${n.id}"]`)
   const ins=document.createElement('ins');ins.textContent=n.after
   all[all.length-1].after(ins)
  }
 }
}
function placeAdds(){
 const host=$('#gutter')
 if(sourceMode||paper.hidden){host.hidden=true;return}
 host.hidden=false
 const base=$('.measure').getBoundingClientRect().top
 const measured=[]
 for(const item of blocks){
  const btn=item._btn
  if(!btn)continue
  const rect=item.el.getClientRects()[0]
  if(!rect){measured.push({item,btn,visible:false,top:0});continue}
  measured.push({item,btn,visible:true,top:Math.round(rect.top-base+(item.kind==='图片'?4:0))})
 }
 const visible=measured.filter(m=>m.visible).sort((a,b)=>a.top-b.top)
 let prev=-Infinity
 for(const m of visible){
  if(m.top<prev+23)m.top=prev+24
  prev=m.top
 }
 for(const m of measured){
  if(!m.visible){if(!m.btn.hidden)m.btn.hidden=true;continue}
  if(m.btn.hidden)m.btn.hidden=false
  if(m.item._top!==m.top){m.item._top=m.top;m.btn.style.top=m.top+'px'}
 }
}
function boundary(node,n,first){
 const el=node.nodeType===1?node:node.parentElement
 const atomic=el.closest('.formula,.figure,.imgAlt,pre')
 if(atomic?._bounds)return atomic._bounds[first?0:1]
 let v=offsetAt(node,n,first)
 if(v==null&&node.nodeType===1&&node._bounds)v=node._bounds[first?0:1]
 return v
}
function captureSelection(range){
 const start=range.startContainer,end=range.endContainer
 let a=boundary(start,range.startOffset,true),b=boundary(end,range.endOffset,false)
 if(a==null||b==null||b<=a)return null
 const left=start.nodeType===1?start:start.parentElement,right=end.nodeType===1?end:end.parentElement
 for(let el=left;el&&el!==article;el=el.parentElement){
  if(el._bounds&&!el.contains(right)&&el.matches('strong,em,s,code,.link'))a=Math.min(a,el._bounds[0])
 }
 for(let el=right;el&&el!==article;el=el.parentElement){
  if(el._bounds&&!el.contains(left)&&el.matches('strong,em,s,code,.link'))b=Math.max(b,el._bounds[1])
 }
 const raw=doc.raw.slice(a,b),quote=raw.trim()
 if(!quote)return null
 return {start:a+raw.length-raw.trimStart().length,quote}
}
