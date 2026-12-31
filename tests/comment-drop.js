nativeReceive(sample)
while(mac.lookup)await new Promise(done=>setTimeout(done,25))
const c=document.createElement('canvas'); c.width=120;c.height=88
const ctx=c.getContext('2d');ctx.fillStyle='#000080';ctx.fillRect(0,0,120,88)
const file=new File([await new Promise(r=>c.toBlob(r))],'截图.png',{type:'image/png'})
const check=(test,msg)=>{if(!test)throw Error(msg)}
const prior=doc.raw
noteEdit({quote:'待改原文',start:doc.raw.indexOf('待改原文'),box:{top:220,bottom:246,left:310}})
const dt=new DataTransfer();dt.items.add(file)
const drop=new Event('drop',{bubbles:true,cancelable:true})
Object.defineProperty(drop,'dataTransfer',{value:dt})
$('#bodyText').dispatchEvent(drop)
for(let i=0;i<80&&(!$('.photoShow img')?.naturalWidth||$('#ok').disabled);i++)await new Promise(r=>setTimeout(r,35))
check(drop.defaultPrevented&&$('.photoShow img')?.naturalWidth,'drag')
$('#ok').click()
check(doc.notes[0].attachments.length===1&&doc.raw===prior&&validate(doc)&&$('.photoBadge'),'image-only note')
const id=doc.notes[0].attachments[0]
mac.isolated=true;who=0
await batchButton()
check(!mac.batch&&!mac.error&&doc.raw.includes('测试改文')&&!doc.notes.length,'independent image-only batch '+mac.error)
await undoBatch(historyStack.at(-1))
const note=doc.notes[0]
check(note?.attachments[0]===id&&doc.raw===prior,'undo lost image')
showTab('notes');$('[data-edit]').click();$('.photoRemove').click()
$('#bodyText').value='文字';$('#ok').click()
check(!note.attachments&&doc.raw===prior,'remove the only image')
return 'Synthetic file drop, image-only note, standalone Antigravity, undo and removal passed'
