// Image viewer with default copy mode, C-key box-select region annotations,
// inline thumbnails, and red-box annotated reference image generation for AI.
let viewerState=null
function regionZone(r){
 const cx=r.x+r.w/2,cy=r.y+r.h/2
 const h=cx<1/3?'左':cx>2/3?'右':'中'
 const v=cy<1/3?'上':cy>2/3?'下':'中'
 return h==='中'&&v==='中'?'中央':h==='中'?v+'部':v==='中'?h+'侧':h+v
}
function regionBrief(r){
 const pct=v=>Math.round(v*100)
 return regionZone(r)+' · '+pct(r.w)+'%×'+pct(r.h)+'%'
}
function regionPromptDetail(r){
 const pct=v=>Math.round(v*100)
 const x1=pct(r.x),x2=pct(r.x+r.w),y1=pct(r.y),y2=pct(r.y+r.h)
 let s=regionZone(r)+'区域（x: '+x1+'%–'+x2+'%, y: '+y1+'%–'+y2+'%'
 if(r.width&&r.height){
  const px1=Math.round(r.x*r.width),px2=Math.round((r.x+r.w)*r.width)
  const py1=Math.round(r.y*r.height),py2=Math.round((r.y+r.h)*r.height)
  s+='，像素 x='+px1+'..'+px2+', y='+py1+'..'+py2+' / '+r.width+'×'+r.height
 }
 return s+'）'
}
function imageNotesFor(bounds,path){
 return ordered().filter(n=>{
  if(n.detached||!n.region)return false
  if(bounds&&n.start===bounds[0]&&boundEnd(n)===bounds[1])return true
  return !bounds&&path&&n.region.path===path
 })
}
function imageBoundsFor(el,path,note=null){
 if(el?._bounds)return el._bounds
 const holder=el?.closest?.('[data-picture],.figure')
 if(holder?._bounds)return holder._bounds
 if(note&&!note.detached)return [note.start,boundEnd(note)]
 const found=blocks.find(b=>b.kind==='图片'&&(b.el===el||b.el===holder||(path&&b.el.dataset?.picture===path)))
 return found?[found.a,found.b]:null
}
function imageToPngDataUrl(img){
 return new Promise(resolve=>{
  const w=img.naturalWidth||img.width||0,h=img.naturalHeight||img.height||0
  if(!w||!h)return resolve('')
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')
  if(!ctx)return resolve('')
  try{ctx.drawImage(img,0,0,w,h);resolve(canvas.toDataURL('image/png'))}catch{resolve('')}
 })
}
async function copyViewerImage(state=viewerState){
 if(!state)return
 const {path,img}=state
 const needsFallback=!path||/\.svg$/i.test(path)||!desktop
 const dataUrl=needsFallback?await imageToPngDataUrl(img):''
 if(desktop){
  try{
   const ok=await bridge('copyImage',{text:path||'',dataUrl})
   toast(ok?'已复制图片到剪贴板':'复制图片失败')
  }catch(e){toast(issue(e))}
  return
 }
 try{
  if(!dataUrl||!navigator.clipboard?.write||!window.ClipboardItem)throw Error('当前浏览器不支持直接复制图片。')
  const blob=await (await fetch(dataUrl)).blob()
  await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
  toast('已复制图片到剪贴板')
 }catch(e){toast(issue(e)||'复制图片失败')}
}
function closeRegionComposer(){
 $('.regionComposer')?.remove()
 $('.regionDraft')?.remove()
}
function openRegionComposer(box,existing=null){
 if(!viewerState)return
 closeRegionComposer()
 const {overlay,stage,bounds,path,img}=viewerState
 if(!existing){
  const draftEl=document.createElement('div')
  draftEl.className='regionDraft'
  draftEl.style.left=(box.x*100)+'%'
  draftEl.style.top=(box.y*100)+'%'
  draftEl.style.width=(box.w*100)+'%'
  draftEl.style.height=(box.h*100)+'%'
  overlay.append(draftEl)
 }
 const r=existing?existing.region:box
 const locked=desktop&&existing&&mac.batch?.selected.has(existing.id)
 const popBox=document.createElement('div')
 popBox.className='regionComposer'
 popBox.innerHTML=`<div class="regionComposerHead"><strong>${existing?'编辑局部批注 #'+existing.id:'图片局部批注'}</strong><span>${esc(regionBrief(r))}</span></div>
  <div class="regionComposerHint">仅针对框选区域批注或修改，图片其余部分保持不变</div>
  <textarea id="regionBody" rows="3" placeholder="说明如何批注或修改该局部区域…" aria-label="图片局部批注说明" ${locked?'disabled':''}></textarea>
  <div class="regionComposerErr"></div>
  <div class="regionComposerActions">${existing&&!locked?'<button id="regionDelete" class="danger">删除</button>':''}<span class="space"></span><button id="regionCancel">取消</button>${locked?'':'<button id="regionSave" class="primary">'+(existing?'保存':'加入批注')+' <kbd>↵</kbd></button>'}</div>`
 dialog.append(popBox)
 const input=$('#regionBody')
 if(existing)input.value=existing.body||''
 const ovRect=overlay.getBoundingClientRect()
 const dRect=dialog.getBoundingClientRect()
 const anchorLeft=ovRect.left-dRect.left+(r.x+r.w)*ovRect.width+10
 const anchorTop=ovRect.top-dRect.top+r.y*ovRect.height
 const align=()=>{
  const pw=popBox.offsetWidth||310,ph=popBox.offsetHeight||175
  const left=anchorLeft+pw<dRect.width-12?anchorLeft:Math.max(12,ovRect.left-dRect.left+r.x*ovRect.width-pw-10)
  const top=Math.max(52,Math.min(dRect.height-ph-12,anchorTop))
  popBox.style.left=left+'px'
  popBox.style.top=top+'px'
 }
 const photos=locked?null:bindCommentImages(input,existing,align)
 align()
 $('#regionCancel').onclick=closeRegionComposer
 if($('#regionDelete'))$('#regionDelete').onclick=()=>{
  doc.notes=doc.notes.filter(x=>x!==existing)
  chosen.delete(existing.id);focusId=0
  closeRegionComposer();refreshNotes();renderPanel();drawViewerRegions()
  toast('已删除局部批注')
 }
 if($('#regionSave'))$('#regionSave').onclick=()=>{
  if(photos.pending)return
  const body=input.value.trim()
  if(!body&&!photos.count){popBox.querySelector('.regionComposerErr').textContent='请填写批注或添加参考图。';input.focus();return}
  if(existing){
   if((body!==existing.body||photos.changed)&&(existing.source==='示例建议'||names.includes(existing.source)))existing.after=null
   delete existing.outcome
   existing.body=body;photos.apply(existing)
   focusId=existing.id
  }else{
   if(!bounds)return toast('无法定位这张图片的原文位置。')
   const quote=doc.raw.slice(bounds[0],bounds[1])
   if(!quote)return toast('无法定位这张图片的原文位置。')
   const item={
    id:doc.next++,start:bounds[0],quote,body,after:null,source:'',
    region:{
     x:+box.x.toFixed(4),y:+box.y.toFixed(4),w:+box.w.toFixed(4),h:+box.h.toFixed(4),
     path:path||'',
     width:img.naturalWidth||null,
     height:img.naturalHeight||null
    }
   }
   photos.apply(item)
   doc.notes.push(item)
   focusId=item.id
  }
  closeRegionComposer();refreshNotes();renderPanel();drawViewerRegions()
  if(desktop)checkpoint()
  toast(existing?'局部批注已保存':'已加入图片局部批注 · 共 '+ordered().length+' 条')
 }
 input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();$('#regionSave')?.click()}
 }
 if(!locked)input.focus()
}
function drawViewerRegions(){
 if(!viewerState)return
 const {overlay,bounds,path,focusNoteId}=viewerState
 overlay.querySelectorAll('.regionBox').forEach(x=>x.remove())
 const notes=imageNotesFor(bounds,path)
 for(const n of notes){
  const r=n.region
  const box=document.createElement('button')
  box.type='button'
  box.className='regionBox'+(focusNoteId===n.id?' focused':'')
  box.dataset.noteId=n.id
  box.style.left=(r.x*100)+'%'
  box.style.top=(r.y*100)+'%'
  box.style.width=(r.w*100)+'%'
  box.style.height=(r.h*100)+'%'
  box.title='批注 #'+n.id+'（'+regionBrief(r)+'）：'+n.body
  box.setAttribute('aria-label','图片局部批注 '+n.id+'，'+n.body)
  box.innerHTML='<span class="regionTag">'+n.id+'</span>'
  box.onclick=e=>{
   e.stopPropagation()
   viewerState.focusNoteId=n.id
   drawViewerRegions()
   openRegionComposer(r,n)
  }
  overlay.append(box)
 }
}
function setViewerSelectMode(on){
 if(!viewerState)return
 viewerState.selecting=!!on
 if(!on)closeRegionComposer()
 viewerState.stage.classList.toggle('selecting',viewerState.selecting)
 const btn=$('#imgSelectMode')
 if(btn){
  btn.classList.toggle('active',viewerState.selecting)
  btn.setAttribute('aria-pressed',String(viewerState.selecting))
  btn.innerHTML=viewerState.selecting?'退出框选 <kbd>C</kbd>':'框选批注 <kbd>C</kbd>'
 }
 const hint=$('#imgHint')
 if(hint)hint.textContent=viewerState.selecting?
  '框选模式 · 拖拽框选图片局部区域并输入修改说明 · 按 C 或 Esc 退出框选':
  '默认浏览 · ⌘C 复制图片 · 按 C 切换框选局部批注'
}
function openImageViewer(el,src,path='',alt='',focusNoteId=0,startSelecting=false){
 if(dialog.open)return
 const bounds=imageBoundsFor(el,path)
 modal(alt||path||'查看图片','<div id="imgHint"></div><div id="imageViewer"><div class="imgStage"><div class="imgOverlay"></div></div></div>','')
 dialog.classList.add('imageZoom')
 const viewer=$('#imageViewer'),stage=viewer.querySelector('.imgStage'),overlay=stage.querySelector('.imgOverlay')
 const big=new Image()
 big.id='viewerImg';big.alt=alt||'图片';big.src=src;big.draggable=false
 stage.prepend(big)
 const titleEl=dialog.querySelector('h3')
 const controls=document.createElement('div')
 controls.className='imgControls'
 controls.innerHTML='<button id="imgSelectMode" type="button" aria-pressed="false" title="切换框选局部批注模式 (快捷键 C)">框选批注 <kbd>C</kbd></button><button id="imgCopy" type="button" title="复制图片到剪贴板 (⌘C)">复制图片</button><button id="imgScale" type="button">原图尺寸</button>'
 titleEl.after(controls)
 viewerState={el,src,path,alt,bounds,img:big,stage,overlay,selecting:false,focusNoteId}
 const toggleScale=()=>{
  const on=viewer.classList.toggle('fullSize')
  $('#imgScale').textContent=on?'适应窗口':'原图尺寸'
 }
 $('#imgScale').onclick=toggleScale
 $('#imgCopy').onclick=()=>copyViewerImage()
 $('#imgSelectMode').onclick=()=>setViewerSelectMode(!viewerState.selecting)
 big.onclick=()=>{if(!viewerState?.selecting)toggleScale()}
 let drag=null
 overlay.onpointerdown=e=>{
  if(!viewerState?.selecting||e.button!==0||e.target.closest('.regionBox'))return
  e.preventDefault()
  closeRegionComposer()
  const rect=big.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  const clamp=v=>Math.max(0,Math.min(1,v))
  const sx=clamp((e.clientX-rect.left)/rect.width),sy=clamp((e.clientY-rect.top)/rect.height)
  const draftEl=document.createElement('div');draftEl.className='regionDraft'
  overlay.append(draftEl)
  overlay.setPointerCapture?.(e.pointerId)
  drag={sx,sy,rect,draftEl,box:{x:sx,y:sy,w:0,h:0}}
 }
 overlay.onpointermove=e=>{
  if(!drag)return
  const clamp=v=>Math.max(0,Math.min(1,v))
  const cx=clamp((e.clientX-drag.rect.left)/drag.rect.width),cy=clamp((e.clientY-drag.rect.top)/drag.rect.height)
  const x=Math.min(drag.sx,cx),y=Math.min(drag.sy,cy),w=Math.abs(cx-drag.sx),h=Math.abs(cy-drag.sy)
  drag.box={x,y,w,h}
  drag.draftEl.style.left=(x*100)+'%'
  drag.draftEl.style.top=(y*100)+'%'
  drag.draftEl.style.width=(w*100)+'%'
  drag.draftEl.style.height=(h*100)+'%'
 }
 const endDrag=e=>{
  if(!drag)return
  const {box,rect,draftEl}=drag
  drag=null
  try{overlay.releasePointerCapture?.(e.pointerId)}catch{}
  draftEl.remove()
  if(box.w*rect.width<10&&box.h*rect.height<10)return
  if(box.w<0.005||box.h<0.005)return
  openRegionComposer(box)
 }
 overlay.onpointerup=endDrag
 overlay.onpointercancel=()=>{if(drag){drag.draftEl.remove();drag=null}}
 setViewerSelectMode(startSelecting)
 drawViewerRegions()
 if(focusNoteId){
  const target=overlay.querySelector('.regionBox[data-note-id="'+focusNoteId+'"]')
  target?.scrollIntoView({block:'center',inline:'center'})
 }
}
dialog.addEventListener('close',()=>{
 if(viewerState){closeRegionComposer();viewerState=null}
})
dialog.addEventListener('cancel',e=>{
 if(!viewerState)return
 if($('.regionComposer')){e.preventDefault();closeRegionComposer();return}
 if(viewerState.selecting){e.preventDefault();setViewerSelectMode(false)}
})
document.addEventListener('keydown',e=>{
 if(!viewerState||!dialog.open||!dialog.classList.contains('imageZoom'))return
 if(e.isComposing)return
 const typing=!!e.target?.closest?.('input,textarea')
 if((e.metaKey||e.ctrlKey)&&!e.altKey&&e.key.toLowerCase()==='c'){
  if(!typing&&getSelection().isCollapsed){e.preventDefault();e.stopPropagation();copyViewerImage()}
  return
 }
 if(!typing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==='c'){
  e.preventDefault();e.stopPropagation();setViewerSelectMode(!viewerState.selecting)
 }
},true)
function renderInlineRegionBoxes(){
 for(const host of $$('[data-picture]')){
  const img=host.querySelector('img.localimg')
  if(!img)continue
  let wrap=img.parentElement
  if(!wrap.classList.contains('imgInlineStage')){
   wrap=document.createElement('span');wrap.className='imgInlineStage'
   img.replaceWith(wrap);wrap.append(img)
  }
  wrap.querySelectorAll('.regionBox').forEach(x=>x.remove())
  const bounds=imageBoundsFor(host,host.dataset.picture)
  const notes=imageNotesFor(bounds,host.dataset.picture)
  for(const n of notes){
   const r=n.region
   const b=document.createElement('button')
   b.type='button';b.className='regionBox mini'
   b.dataset.noteId=n.id
   b.style.left=(r.x*100)+'%'
   b.style.top=(r.y*100)+'%'
   b.style.width=(r.w*100)+'%'
   b.style.height=(r.h*100)+'%'
   b.title='局部批注 #'+n.id+'：'+n.body
   b.innerHTML='<span class="regionTag">'+n.id+'</span>'
   b.onclick=e=>{e.stopPropagation();openImageViewer(host,img.src,host.dataset.picture,img.alt,n.id)}
   wrap.append(b)
  }
 }
}
async function resolveImageSrc(path){
 if(desktop&&mac.writable&&path){
  if(!mac.images.has(path)&&mac.images.size<48)mac.images.set(path,bridge('image',{text:path}))
  try{return await mac.images.get(path)||''}catch{return ''}
 }
 if(doc?.sample&&path==='phase.svg')return 'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(figure)))
 return ''
}
function openNoteImage(note){
 if(!note?.region)return
 const path=note.region.path
 const host=[...$$('[data-picture]')].find(el=>{
  const b=imageBoundsFor(el,el.dataset.picture)
  return b&&b[0]===note.start&&b[1]===boundEnd(note)
 })||[...$$('[data-picture]')].find(el=>el.dataset.picture===path)
 const img=host?.querySelector('img.localimg')
 if(img?.src){openImageViewer(host,img.src,path,img.alt,note.id);return}
 resolveImageSrc(path).then(src=>{
  if(src)openImageViewer(host,src,path,path,note.id)
  else toast('未能加载这张图片。')
 })
}
function decorateRegionCards(){
 for(const card of $$('.card[data-id],.queueitem[data-id]')){
  const n=noteBy(card.dataset.id)
  if(!n?.region)continue
  const tag=document.createElement('span')
  tag.className='regionPill'
  tag.textContent='图片局部 · '+regionBrief(n.region)
  if(card.classList.contains('card')){
   const excerpt=card.querySelector('.excerpt')
   if(excerpt){
    const thumbBtn=document.createElement('button')
    thumbBtn.type='button';thumbBtn.className='regionCardThumb'
    thumbBtn.title='打开原图查看该局部批注'
    thumbBtn.innerHTML='<span class="regionThumbStage"><img alt=""><span class="regionBox mini" style="left:'+(n.region.x*100)+'%;top:'+(n.region.y*100)+'%;width:'+(n.region.w*100)+'%;height:'+(n.region.h*100)+'%"><span class="regionTag">'+n.id+'</span></span></span>'
    thumbBtn.append(tag)
    thumbBtn.onclick=()=>openNoteImage(n)
    excerpt.after(thumbBtn)
    const imgEl=thumbBtn.querySelector('img')
    resolveImageSrc(n.region.path).then(src=>{if(src&&imgEl.isConnected)imgEl.src=src;else thumbBtn.querySelector('.regionThumbStage')?.remove()})
   }
  }else{
   card.append(tag)
  }
 }
}
async function renderRegionReference(src,notes){
 const img=await new Promise((resolve,reject)=>{
  const im=new Image()
  im.onload=()=>resolve(im)
  im.onerror=()=>reject(Error('无法渲染标注参考图'))
  im.src=src
 })
 const nw=img.naturalWidth||img.width,nh=img.naturalHeight||img.height
 if(!nw||!nh)return ''
 const maxDim=2400
 const scale=Math.min(1,maxDim/Math.max(nw,nh))
 const w=Math.max(1,Math.round(nw*scale)),h=Math.max(1,Math.round(nh*scale))
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d')
 if(!ctx)return ''
 ctx.drawImage(img,0,0,w,h)
 const stroke=Math.max(3,Math.round(Math.min(w,h)*0.0045))
 const fontSize=Math.max(14,Math.round(Math.min(w,h)*0.024))
 ctx.font='700 '+fontSize+'px -apple-system, BlinkMacSystemFont, sans-serif'
 ctx.textBaseline='top'
 for(const n of notes){
  const r=n.region
  const rx=Math.round(r.x*w),ry=Math.round(r.y*h)
  const rw=Math.max(4,Math.round(r.w*w)),rh=Math.max(4,Math.round(r.h*h))
  ctx.fillStyle='rgba(229,57,53,0.10)'
  ctx.fillRect(rx,ry,rw,rh)
  ctx.strokeStyle='#ffffff'
  ctx.lineWidth=stroke+3
  ctx.strokeRect(rx,ry,rw,rh)
  ctx.strokeStyle='#e53935'
  ctx.lineWidth=stroke
  ctx.strokeRect(rx,ry,rw,rh)
  const label='#'+n.id
  const tw=ctx.measureText(label).width
  const padX=Math.max(6,Math.round(fontSize*0.35)),padY=Math.max(3,Math.round(fontSize*0.18))
  const bw=Math.ceil(tw+padX*2),bh=Math.ceil(fontSize+padY*2)
  const bx=Math.max(0,Math.min(w-bw,rx))
  const by=ry-bh-2>=0?ry-bh-2:Math.min(h-bh,ry+2)
  ctx.fillStyle='#e53935'
  ctx.fillRect(bx,by,bw,bh)
  ctx.fillStyle='#ffffff'
  ctx.fillText(label,bx+padX,by+padY)
 }
 return canvas.toDataURL('image/png')
}
async function createRegionRefs(notes){
 const groups=new Map()
 for(const n of notes){
  if(!n.region?.path)continue
  if(!groups.has(n.region.path))groups.set(n.region.path,[])
  groups.get(n.region.path).push(n)
 }
 const created=[]
 for(const [path,list] of groups){
  const src=await resolveImageSrc(path)
  if(!src)continue
  try{
   const dataUrl=await renderRegionReference(src,list)
   if(!dataUrl)continue
   const refPath=await bridge('regionRef',{text:dataUrl,name:path})
   if(refPath)created.push({path,refPath,ids:list.map(n=>n.id)})
  }catch{}
 }
 return created
}
