// Extend Markdown at token boundaries. No substitutions inside fenced code.
md.set({linkify:true})
md.linkify.set({fuzzyLink:false,fuzzyEmail:false,fuzzyIP:false})
const defaultNormalize=md.normalizeLink
md.normalizeLink=href=>defaultNormalize(href.replace(/[。；，、！？]+$/u,''))
md.block.ruler.before('hr','metadata',(s,b,end,silent)=>{
 if(b!==0||s.parentType!=='root'||!/^\uFEFF?---[ \t]*$/.test(s.src.slice(0,s.eMarks[0])))return false
 let j=1
 while(j<end&&!/^(?:---|\.\.\.)[ \t]*$/.test(s.src.slice(s.bMarks[j],s.eMarks[j])))j++
 if(j===end)return false
 const body=s.getLines(1,j,0,false)
 if(!/^[^\s:#][^:\n]*:\s*/m.test(body))return false
 if(!silent){const t=s.push('metadata','',0);t.map=[0,j+1];t.content=body;s.line=j+1}
 return true
})
md.renderer.rules.metadata=(ts,i)=>`<details class="metadataBox"><summary>文档属性</summary><div>${esc(ts[i].content)}</div></details>`
md.block.ruler.before('reference','footDefinition',(s,b,end,silent)=>{
 const at=i=>s.src.slice(s.bMarks[i]+s.tShift[i],s.eMarks[i])
 const m=at(b).match(/^\[\^([^\s\]]+)\]:[ \t]*(.*)$/)
 if(!m||s.sCount[b]>=s.blkIndent+4)return false
 if(silent)return true
 const notes=s.env.marginFootnotes??=new Map()
 if(notes.has(m[1]))return false
 let j=b+1,body=m[2]
 while(j<end){
  if(s.sCount[j]>=s.blkIndent+4){body+='\n'+at(j);j++;continue}
  if(!at(j)&&j+1<end&&s.sCount[j+1]>=s.blkIndent+4){body+='\n';j++;continue}
  break
 }
 notes.set(m[1],{number:notes.size+1,text:body,refs:0})
 s.line=j
 return true
},{alt:['paragraph']})
md.inline.ruler.before('link','footRef',(s,silent)=>{
 if(s.src[s.pos]!=='['||s.src[s.pos+1]!=='^')return false
 const m=s.src.slice(s.pos).match(/^\[\^([^\s\]]+)\]/)
 const note=m&&s.env.marginFootnotes?.get(m[1])
 if(!note)return false
 if(!silent){
  const t=s.push('footRef','',0);t.meta={num:note.number,seq:++note.refs}
 }
 s.pos+=m[0].length
 return true
})
md.renderer.rules.footRef=(ts,i)=>{
 const {num,seq}=ts[i].meta
 return `<sup><button class="footJump" data-foot="n${num}" data-anchor="r${num}-${seq}">[${num}]</button></sup>`
}
md.core.ruler.after('inline','endnotes',s=>{
 if(!s.env.marginFootnotes?.size)return
 const token=new s.Token('endnotes','',0)
 token.meta=[...s.env.marginFootnotes.values()]
 s.tokens.push(token);delete s.env.marginFootnotes
})
md.renderer.rules.endnotes=(ts,i)=>'<section class="footnotes"><strong>脚注</strong>'+ts[i].meta.map(n=>`<div class="footLine" data-anchor="n${n.number}"><b>${n.number}.</b> <span>${md.renderInline(n.text)} ${Array.from({length:n.refs},(_,k)=>`<button class="footJump" data-foot="r${n.number}-${k+1}" title="回到引用处">↩${n.refs>1?k+1:''}</button>`).join('')}</span></div>`).join('')+'</section>'

const kinds={NOTE:'说明',INFO:'信息',TIP:'提示',IMPORTANT:'重点',CAUTION:'注意',WARNING:'警告',DANGER:'危险',EXAMPLE:'示例',QUESTION:'问题',QUOTE:'引用',ABSTRACT:'摘要',SUCCESS:'完成',TODO:'待办'}
md.core.ruler.before('inline','callout',state=>{
 for(let i=0;i+2<state.tokens.length;i++){
  const [b,p,t]=[state.tokens[i],state.tokens[i+1],state.tokens[i+2]]
  if(b.type!=='blockquote_open'||p.type!=='paragraph_open'||t.type!=='inline')continue
  const h=t.content.match(/^\[!([a-z-]+)\][+-]?[ \t]*([^\n]*)(?:\n|$)/i)
  if(!h)continue
  const kind=h[1].toUpperCase()
  b.attrSet('class','callout callout-'+kind)
  b.attrSet('data-title',h[2].trim()||kinds[kind]||kind)
  t.content=t.content.slice(h[0].length)
  if(t.map&&t.map[0]+1<t.map[1])t.map=[t.map[0]+1,t.map[1]]
 }
})
// Links expose a real destination for copying. WebKit navigation remains blocked.
function isNoteLink(href){
 const path=href.split(/[?#]/,1)[0]
 try{
  const decoded=decodeURIComponent(path).replace(/^file:\/\/\//i,'/')
  return !decoded.startsWith('//')&&!/[:\\\0]/.test(decoded)&&/\.(md|markdown|mdown)$/i.test(decoded)
 }catch{return false}
}
const baseValidateLink=md.validateLink
md.validateLink=href=>baseValidateLink(href)||(desktop&&isNoteLink(href))
function linkHTML(href){
 if(/^https?:\/\//i.test(href))return `<a class="link webLink" href="${esc(href)}" draggable="false" rel="noopener noreferrer" title="在浏览器打开 · ${esc(href)}">`
 if(href.startsWith('#'))return `<a class="link" href="${esc(href)}" data-fragment="${esc(href)}">`
 if(desktop&&isNoteLink(href))return `<a class="link noteLink" href="${esc(href)}" data-note-href="${esc(href)}" title="在 Margin 中打开 · ${esc(href)}">`
 return '<a class="link localText">'
}
md.renderer.rules.link_open=(ts,i)=>linkHTML(ts[i].attrGet('href')||'')
md.renderer.rules.link_close=()=>'</a>'
md.core.ruler.after('linkify','doi',s=>{
 for(const block of s.tokens){
  if(block.type!=='inline')continue
  let inside=false
  block.children=block.children.flatMap(t=>{
   if(t.type==='link_open')inside=true
   if(t.type==='link_close')inside=false
   if(inside||t.type!=='text'||!t.content.includes('10.'))return [t]
   const parts=[]
   let offset=0
   const fragment=value=>{const token=new s.Token('text','',0);token.content=value;return token}
   for(const m of t.content.matchAll(/\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g)){
    let doi=m[0].replace(/[.,;:]+$/,'')
    while(doi.endsWith(')')&&(doi.match(/\(/g)||[]).length<(doi.match(/\)/g)||[]).length)doi=doi.slice(0,-1)
    if(offset<m.index)parts.push(fragment(t.content.slice(offset,m.index)))
    const open=new s.Token('link_open','a',1);open.attrSet('href','https://doi.org/'+doi)
    parts.push(open,fragment(doi),new s.Token('link_close','a',-1))
    offset=m.index+doi.length
   }
   if(!parts.length)return [t]
   if(offset<t.content.length)parts.push(fragment(t.content.slice(offset)))
   return parts
  })
 }
})
// WebKit can emit a click after a drag that ended back on its starting
// character. Keep the gesture as well as checking the resulting selection.
let linkPress=null
document.addEventListener('pointerdown',e=>{
 const link=e.target.closest('a.link[href]')
 linkPress=link&&e.button===0?{link,x:e.clientX,y:e.clientY,id:e.pointerId,dragged:false}:null
 // WebKit suppresses text selection starting on a live anchor, even with
 // draggable=false. Let it place the caret normally on the initial press.
 if(linkPress&&e.pointerType==='mouse'&&!e.ctrlKey&&link.matches('.webLink')){
  const href=link.getAttribute('href')
  link.removeAttribute('href')
  linkPress.restore=()=>link.setAttribute('href',href)
  setTimeout(linkPress.restore,0)
 }
},true)
function trackLinkDrag(e){
 if(linkPress&&linkPress.id===e.pointerId&&Math.hypot(e.clientX-linkPress.x,e.clientY-linkPress.y)>5)linkPress.dragged=true
}
document.addEventListener('pointermove',trackLinkDrag,true)
document.addEventListener('pointerup',e=>{trackLinkDrag(e);linkPress?.restore?.()},true)
document.addEventListener('pointercancel',()=>{if(linkPress)linkPress.dragged=true},true)
document.addEventListener('click',event=>{
 const foot=event.target.closest('[data-foot]')
 if(foot){
  const root=foot.closest('article,.rich')
  const to=root?.querySelector('[data-anchor="'+CSS.escape(foot.dataset.foot)+'"]')
  if(to){readingLock=null;revealTarget(to);to.scrollIntoView({block:'center'});to.animate?.([{backgroundColor:'#f4da88'},{backgroundColor:'transparent'}],{duration:900})}
  return
 }
 const link=event.target.closest('a.link')
 if(!link)return
 event.preventDefault()
 const press=linkPress
 linkPress=null
 if(!getSelection().isCollapsed||event.button!==0||(event.detail&&press&&(press.link!==link||press.dragged)))return
 if(link.dataset.noteHref){
  if(event.isTrusted)openNoteLink(link.dataset.noteHref)
 }else if(link.dataset.fragment){
  let slug=link.dataset.fragment.slice(1)
  try{slug=decodeURIComponent(slug)}catch{}
  if(desktop)return goToNoteFragment(slug)
  const target=$$('article :is(h1,h2,h3,h4,h5,h6)').find(el=>el.textContent.toLowerCase().trim().replace(/\s+/g,'-')===slug.toLowerCase())
  if(target){revealTarget(target);target.scrollIntoView({block:'start'})}
 }else if(event.isTrusted&&/^https?:\/\//i.test(link.href)){
  if(desktop)bridge('url',{text:link.href}).then(ok=>{if(!ok)toast('系统未能打开链接，请检查默认浏览器。')}).catch(e=>toast(issue(e)))
  else window.open(link.href,'_blank','noopener,noreferrer')
 }
})

