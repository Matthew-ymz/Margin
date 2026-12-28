// Each message captures its own file list. Only metadata is kept in the
// WebView. The native host owns the file snapshots and request copies.
let draftFiles=[],draftSkills=[]
const validSkills=items=>items==null||Array.isArray(items)&&items.every(s=>s&&validImageId(s.id)&&typeof s.name==='string')
const copiedSkills=items=>items&&validSkills(items)?items.slice():[]
const maxChatFiles=8
const validChatFiles=files=>files==null||Array.isArray(files)&&files.length<=maxChatFiles&&files.every(f=>f&&validImageId(f.id)&&typeof f.name==='string'&&Number.isSafeInteger(f.size)&&f.size>0)
const hasChatMaterial=()=>chatHasImages()||draftFiles.length>0
const chatCanEdit=()=>desktop&&mac.writable&&/\.(?:md|markdown|mdown)$/i.test(doc.name)
function displayFileSize(size){
 if(size>=1048576)return (size/1048576).toFixed(1)+' MB'
 return Math.max(1,Math.ceil(size/1024))+' KB'
}
function fileList(holder,files,remove){
 holder.replaceChildren();holder.hidden=!files.length
 for(const [i,f] of files.entries()){
  const el=document.createElement('div')
  el.className='chatFile';el.title=f.name
  el.innerHTML=icon('file')+'<span><strong>'+esc(f.name)+'</strong><small>'+esc(f.name.split('.').pop().toUpperCase())+' · '+displayFileSize(f.size)+'</small></span>'
  if(remove){
   const del=document.createElement('button')
   del.type='button';del.title='移除 '+f.name;del.setAttribute('aria-label',del.title)
   del.innerHTML=icon('x');del.onclick=()=>remove(i)
   el.append(del)
  }
  if(!remove&&desktop){
   const add=document.createElement('button')
   add.type='button';add.title='再次附上 '+f.name;add.setAttribute('aria-label',add.title)
   add.innerHTML=icon('plus')
   add.onclick=()=>{
    try{
     storeChatItems([f],draftFiles,draftImages)
     updateChatPhotos();checkpoint();$('#prompt').focus({preventScroll:true})
    }catch(e){toast(issue(e))}
   }
   el.append(add)
  }
  holder.append(el)
 }
}
function updateChatFiles(){
 const holder=$('#chatFiles')
 if(!holder)return
 const signature=JSON.stringify(draftFiles)
 if(holder.signature===signature)return
 holder.signature=signature
 fileList(holder,draftFiles,i=>{
  draftFiles.splice(i,1);updateChatPhotos();checkpoint()
  $('#prompt')?.focus({preventScroll:true})
 })
}
function acceptChatDrop(token,id){
 const input=$('#prompt')
 if(input&&token===input.photoToken&&!dialog.open)input.addPhoto({drop:id})
 else toast('输入框已切换，请重新拖入文件。')
}
// Report the actual composer rectangle to AppKit. Dropping a Markdown file
// on the reading area must keep its old open-as-tab behavior.
function reportChatBox(){
 if(!desktop||!mac.key)return
 const input=$('#prompt'),box=input?.closest('.composer')?.getBoundingClientRect()
 const active=box?.width&&box?.height&&!dialog.open&&!document.querySelector('.commentViewer[open]')
 bridge('chatBox',active?{text:input.photoToken,x:box.x,y:box.y,w:box.width,h:box.height}:{}).catch(()=>{})
}
function bindChatFiles(input){
 if(!desktop)return
 $('#chatFile').onclick=()=>input.addPhoto({pick:true})
 reportChatBox()
}
async function receiveFiles(item){
 if(item.pick)return bridge('chatPick')
 if(item.drop)return bridge('chatDrop',{text:item.drop})
 if(item==='paste')return bridge('chatPaste')
 if(item.size>64*1024*1024)throw Error('单个文件不能超过 64 MB。')
 const raw=await readCommentFile(item)
 return bridge('chatImport',{name:item.name,text:raw.split(',')[1]})
}
function storeChatItems(items,files,images){
 const added=[],pics=[]
 for(const f of items){
  if(f.image){
   if(!validImageId(f.image))throw Error('图片无效。')
   if(!images.includes(f.image)&&!pics.includes(f.image))pics.push(f.image)
  }else if(![...files,...added].some(x=>x.id===f.id&&x.name===f.name))added.push(f)
 }
 if(files.length+added.length>maxChatFiles||images.length+pics.length>commentLimit)throw Error('一条消息最多附 8 个文件和 8 张图片。')
 if(!validChatFiles(added))throw Error('附件信息无效。')
 if([...files,...added].reduce((n,f)=>n+f.size,0)>96*1024*1024)throw Error('文件合计超过 96 MB，请分批发送。')
 if(items.length&&!added.length&&!pics.length)throw Error('附件已在当前消息中。')
 files.push(...added);images.push(...pics)
}
