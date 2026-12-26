// Re-render the source into a separate paper surface: no selection, review
// overlays, chat, labels, navigation or collapsed glossary state are copied.
async function preparePDF(){
 $('#printRoot')?.remove()
 const root=document.createElement('div')
 root.id='printRoot';root.setAttribute('aria-hidden','true')
 const content=document.createElement('article')
 content.innerHTML=md.render(doc.raw)
 content.querySelectorAll('.metadataBox').forEach(x=>x.remove())
 root.append(content);document.body.append(root)
 const missing=[]
 for(const el of content.querySelectorAll('[data-picture]')){
  const path=el.dataset.picture
  if(!path||path.includes(':')||path.startsWith('/')){missing.push(path);continue}
  const src=await bridge('image',{text:path})
  if(!src){missing.push(path);continue}
  const img=new Image()
  img.alt=el.textContent;img.src=src
  try{await img.decode();el.replaceWith(img)}catch{missing.push(path)}
 }
 for(const img of content.querySelectorAll('img,.figure')){
  const p=img.closest('p')
  if(p&&p.children.length===1&&p.textContent.trim()==='')p.classList.add('imageParagraph')
 }
 content.getBoundingClientRect()
 await document.fonts.ready
 for(const eq of content.querySelectorAll('.formula.display .katex-display')){
  const html=eq.querySelector('.katex-html')
  if(!html)continue
  const tag=html.querySelector('.tag')
  const width=[...html.children].filter(c=>c.matches('.base')).reduce((a,c)=>a+c.getBoundingClientRect().width,0)
  const ratio=(eq.clientWidth-6-(tag?2*(tag.offsetWidth+9):0))/Math.max(1,width)
  if(ratio<1)eq.style.fontSize=ratio+'em'
 }
 for(const t of content.querySelectorAll('table')){
  if(t.offsetWidth>content.clientWidth)t.style.fontSize=(.84*content.clientWidth/t.offsetWidth)+'em'
 }
 await document.fonts.ready
 // Keep the short lead of a section and the first caption line with their anchors.
 for(const h of [...content.children].reverse()){
  if(!h.matches('h1,h2,h3,h4,h5,h6'))continue
  const next=h.nextElementSibling
  if(!next||next.offsetHeight+h.offsetHeight>1060)continue
  const group=document.createElement('div');group.className='pdfLead'
  h.before(group);group.append(h,next)
 }
 const policy=document.querySelector('meta[http-equiv]').outerHTML
 const styles=document.querySelector('style').textContent
 const html='<!doctype html><html lang="zh-CN" data-theme="light"><head><meta charset="utf-8">'+policy+'<style>'+styles+'</style></head><body class="pdfOutput">'+root.outerHTML+'<div id="pageNumber"></div></body></html>'
 root.remove()
 const mathIssues=content.querySelectorAll('.katex-error').length
 return {omitted:missing.length,mathIssues,html}
}
