// Notes and chat messages share the same per-document image library.
// Editors own their own list of IDs. No data URLs go into the Markdown.
const commentLimit=8
const validImageId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)
const hasAttachments=n=>!!n.attachments?.length
const commentThumbs=new Map()
function photoError(e){return String(e?.message||e).replace(/^Error:\s*/,'')}
function commentImageData(id,small){
 if(!desktop)return Promise.resolve(doc.attachmentData?.[id])
 if(!small)return bridge('commentPreview',{text:id,small:false})
 const key=mac.key+':'+id
 if(!commentThumbs.has(key)){
  if(commentThumbs.size>=96)commentThumbs.delete(commentThumbs.keys().next().value)
  commentThumbs.set(key,bridge('commentPreview',{text:id,small:true}).catch(e=>{commentThumbs.delete(key);throw e}))
 }
 return commentThumbs.get(key)
}
function readCommentFile(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=()=>reject(Error('读取图片失败。'))
  reader.readAsDataURL(file)
 })
}
async function browserPicture(src){
 const img=new Image();img.src=src
 await img.decode()
 if(img.naturalWidth*img.naturalHeight>32000000)throw Error('图片过大，请截取需要的区域。')
 const png=await imageToPngDataUrl(img)
 if(!png)throw Error('无法读取图片。')
 const bytes=Uint8Array.from(atob(png.split(',')[1]),x=>x.charCodeAt(0))
 const digest=await crypto.subtle.digest('SHA-256',bytes)
 const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
 return {id,png}
}
const pngSource=src=>typeof src==='string'&&src.startsWith('data:image/png;base64,')
function viewCommentImage(id,index,read,label){
 const viewer=document.createElement('dialog')
 viewer.className='commentViewer'
 viewer.innerHTML='<div class="modalhead"><strong>'+label+' '+(index+1)+'</strong><span class="space"></span><button class="photoScale">原图尺寸</button><button class="photoClose" aria-label="关闭参考图">'+icon('x')+'</button></div><div class="photoStage"><span>正在读取…</span></div>'
 document.body.append(viewer)
 viewer.onclose=()=>viewer.remove()
 viewer.onkeydown=e=>e.stopPropagation()
 viewer.querySelector('.photoClose').onclick=()=>viewer.close()
 const stage=viewer.querySelector('.photoStage')
 const scale=viewer.querySelector('.photoScale')
 scale.onclick=()=>{scale.textContent=stage.classList.toggle('actual')?'适应窗口':'原图尺寸'}
 viewer.showModal()
 read(id,false).then(src=>{
  if(!pngSource(src))throw Error('图片不可用，请重新添加。')
  const img=new Image();img.alt=label+' '+(index+1);img.src=src;img.onclick=()=>scale.click()
  stage.replaceChildren(img)
 }).catch(e=>{stage.textContent=photoError(e)})
}
function photoStrip(strip,ids,remove,read=commentImageData,label='批注参考图'){
 strip.replaceChildren()
 strip.hidden=!ids.length
 ids.forEach((id,i)=>{
  const box=document.createElement('div')
  box.className='photoItem'
  const view=document.createElement('button')
  view.type='button';view.className='photoShow'
  view.title='查看'+label+' '+(i+1);view.setAttribute('aria-label',view.title)
  const im=new Image()
  im.alt='图 '+(i+1)
  view.append(im)
  view.onclick=()=>viewCommentImage(id,i,read,label)
  box.append(view)
  const badge=document.createElement('span')
  badge.textContent=i+1;box.append(badge)
  if(remove){
   const del=document.createElement('button')
   del.type='button';del.className='photoRemove';del.innerHTML=icon('x')
   del.title='移除'+label+' '+(i+1);del.setAttribute('aria-label',del.title)
   del.onclick=()=>remove(i)
   box.append(del)
  }
  strip.append(box)
  read(id,true).then(src=>{
   if(!pngSource(src))throw Error('图片不可用')
   if(im.isConnected)im.src=src
  }).catch(()=>{im.alt='图已丢失';box.classList.add('photoMissing')})
 })
}
function pasteCommentImage(token){
 const input=document.activeElement
 if(input?.photoToken===token)input.addPhoto('paste')
}
async function loadPhoto(item,webImages){
 if(item==='paste')return bridge('commentPaste')
 if(item==='file')return bridge('commentFile')
 if(item.size>32*1024*1024)throw Error('请选择 32 MB 以内的图片。')
 const src=await readCommentFile(item)
 if(desktop)return bridge('commentImage',{text:src.split(',')[1]})
 const result=await browserPicture(src)
 webImages[result.id]=result.png
 return result.id
}
function bindPhotoInput(input,target,holder,enqueue){
 const token=desktop?crypto.randomUUID():'web'
 input.photoToken=token
 input.addPhoto=enqueue
 function files(list){
  const pics=Array.from(list||[]).filter(f=>desktop&&input.id==='prompt'||f.type.startsWith('image/'))
  for(const file of pics)enqueue(file)
  return !!pics.length
 }
 holder.querySelector('.photoPick').onclick=()=>{
  if(desktop)return enqueue('file')
  const picker=document.createElement('input')
  picker.type='file';picker.accept='image/png,image/jpeg,image/webp,image/gif';picker.multiple=true
  picker.onchange=()=>files(picker.files);picker.click()
 }
 if(desktop){
  const paste=holder.querySelector('.photoPaste')
  if(paste)paste.onclick=()=>enqueue('paste')
  // Let the native keyboard shortcut handle macOS PNG/TIFF pastes even when
  // WebKit would disable Paste for a plain textarea.
  input.addEventListener('focus',()=>bridge('commentTarget',{text:token}).catch(()=>{}))
  input.addEventListener('blur',()=>bridge('commentTarget',{text:''}).catch(()=>{}))
 }
 target.addEventListener('paste',event=>{
  const transfer=event.clipboardData
  const images=transfer?.files?.length?transfer.files:Array.from(transfer?.items||[]).map(i=>i.getAsFile()).filter(Boolean)
  if(files(images)){event.preventDefault();event.stopPropagation()}
 })
 target.addEventListener('dragover',e=>{
  if(e.dataTransfer?.types.includes('Files')){e.preventDefault();holder.classList.add('over')}
 })
 target.addEventListener('dragleave',e=>{if(!target.contains(e.relatedTarget))holder.classList.remove('over')})
 target.addEventListener('drop',e=>{
  holder.classList.remove('over')
  if(e.dataTransfer?.files.length){e.preventDefault();e.stopPropagation();files(e.dataTransfer.files)}
 })
}
function bindCommentImages(input,n,layout=()=>{}){
 const ids=[...(n?.attachments||[])],webImages={}
 const holder=document.createElement('div')
 holder.className='photoEditor'
 holder.innerHTML='<div class="photoTools"><button type="button" class="photoPick">'+icon('picture')+'添加图片</button>'+
  (desktop?'<button type="button" class="photoPaste" title="从剪贴板添加截图">⌘V 粘贴</button>':'<span>可直接粘贴</span>')+
  '<span class="space"></span><span class="photoCount"></span></div><div class="photoStrip" hidden></div><div class="photoStatus" role="status"></div>'
 const target=input.closest('.fields,.regionComposer')
 const save=dialog.querySelector(input.id==='regionBody'?'#regionSave':'#ok')
 const strip=holder.querySelector('.photoStrip'),status=holder.querySelector('.photoStatus')
 const read=(id,small)=>webImages[id]?Promise.resolve(webImages[id]):commentImageData(id,small)
 const live=()=>holder.isConnected&&dialog.open
 let pending=0,tail=Promise.resolve()
 function draw(){
  photoStrip(strip,ids,i=>{ids.splice(i,1);status.textContent='';draw();input.focus()},read)
  holder.querySelector('.photoCount').textContent=ids.length?ids.length+' / '+commentLimit:'可拖入截图'
  layout()
 }
 function enqueue(item){
  pending++
  save.disabled=true
  status.textContent='正在添加图片…'
  tail=tail.then(async()=>{
   if(!live())return
   if(ids.length>=commentLimit)throw Error('一条批注最多添加 '+commentLimit+' 张图片。')
   const id=await loadPhoto(item,webImages)
   if(!live())return
   if(!id){status.textContent='';return}
   if(!validImageId(id))throw Error('未能保存参考图。')
   if(ids.includes(id))throw Error('这张图已在当前批注中。')
   ids.push(id);status.textContent='';draw()
   strip.scrollLeft=strip.scrollWidth
  }).catch(e=>{if(live())status.textContent=photoError(e)}).finally(()=>{
   pending--
   if(!live()||pending)return
   save.disabled=false;layout();input.focus({preventScroll:true})
  })
  return tail
 }
 holder.addPhoto=enqueue
 bindPhotoInput(input,target,holder,enqueue)
 ;(input.closest('label')||input).after(holder)
 draw()
 return {
  get pending(){return pending>0},
  get count(){return ids.length},
  get changed(){return JSON.stringify(n?.attachments||[])!==JSON.stringify(ids)},
  apply(note){
   if(ids.length)note.attachments=ids.slice()
   else delete note.attachments
   if(!desktop)for(const id of ids)if(webImages[id])(doc.attachmentData??={})[id]=webImages[id]
  }
 }
}
function decorateCommentImages(){
 for(const card of $$('.card[data-id],.queueitem[data-id]')){
  const n=noteBy(card.dataset.id)
  if(!n?.attachments?.length)continue
  if(card.classList.contains('queueitem')){
   const count=document.createElement('span')
   count.className='photoBadge';count.innerHTML=icon('picture')+n.attachments.length
   count.title=n.attachments.length+' 张参考图'
   card.append(count)
  }else{
   const strip=document.createElement('div')
   strip.className='photoStrip'
   card.querySelector('.comment,.why')?.after(strip)
   photoStrip(strip,n.attachments)
  }
 }
}

// Keep the array itself with the conversation, including while images are
// decoding. A later render may have replaced the textarea or switched threads.
let draftImages=[]
const chatImports=new Map()
const chatHasImages=(ids=draftImages)=>!!ids?.length||chatImports.has(ids)
function updateChatPhotos(){
 const prompt=$('#prompt')
 if(!prompt||prompt.pictures!==draftImages)return
 updateChatFiles()
 const strip=$('#chatImages .photoStrip')
 const status=$('#chatImages .photoStatus')
 const pending=chatImports.has(draftImages)
 status.textContent=pending?'正在添加附件…':''
 if(strip.ids!==draftImages.join(',')){
  strip.ids=draftImages.join(',')
  photoStrip(strip,draftImages,i=>{
   draftImages.splice(i,1)
   updateChatPhotos()
   if(desktop)checkpoint()
   prompt.focus({preventScroll:true})
  },commentImageData,'聊天图片')
  strip.scrollLeft=strip.scrollWidth
 }
 if(desktop)sendState()
 else $('#send').disabled=pending||(!draft.trim()&&!draftImages.length)
}
function bindChatPhotos(){
 const input=$('#prompt'),target=input.closest('.composer'),ids=draftImages
 const key=desktop?mac.key:doc
 const files=draftFiles
 input.pictures=ids;input.documents=files
 const sameDoc=()=>key===(desktop?mac.key:doc)
 function enqueue(item){
  const job=(chatImports.get(ids)||Promise.resolve()).then(async()=>{
   if(!sameDoc())return
   if(desktop&&(item==='paste'||item?.pick||item?.drop||item instanceof File&&(!item.type.startsWith('image/')||item.type==='image/svg+xml'))){
    const entries=await receiveFiles(item)
    if(!sameDoc())return
    if(entries.length||item!=='paste'){storeChatItems(entries,files,ids);return}
   }
   if(ids.length>=commentLimit)throw Error('一条消息最多附 '+commentLimit+' 张图片。')
   const webImages={}
   const id=await loadPhoto(item,webImages)
   if(!sameDoc()||!id)return
   if(!validImageId(id))throw Error('未能保存图片。')
   if(ids.includes(id))throw Error('这张图已在消息中。')
   ids.push(id)
   if(!desktop)(doc.attachmentData??={})[id]=webImages[id]
  }).catch(e=>{if(sameDoc())toast(photoError(e))}).finally(()=>{
   if(chatImports.get(ids)!==job)return
   chatImports.delete(ids)
   if(!sameDoc())return
   if(desktop)checkpoint()
   if(draftImages===ids){
    updateChatPhotos()
    if(input.isConnected&&!dialog.open&&pop.hidden&&(document.activeElement===document.body||target.contains(document.activeElement)))input.focus({preventScroll:true})
   }
  })
  chatImports.set(ids,job)
  updateChatPhotos()
  return job
 }
 bindPhotoInput(input,target,target,enqueue)
 bindChatFiles(input)
 updateChatPhotos()
}
function renderChatPhotos(){
 for(const bubble of $$('.bubble[data-message]')){
  const message=doc.chat[+bubble.dataset.message]
  if(message?.files?.length){
   const list=document.createElement('div');list.className='chatFiles'
   bubble.append(list);fileList(list,message.files)
  }
  const ids=message?.attachments
  if(!ids?.length)continue
  const strip=document.createElement('div')
  strip.className='photoStrip'
  bubble.append(strip)
  photoStrip(strip,ids,null,commentImageData,'聊天图片')
 }
}
