const check=(ok,msg)=>{if(!ok)throw Error(msg)}
// Create a real 120x80 PNG via canvas and verify viewer copy, C-key box select,
// multiple regional annotations on one image, sidebar cards, prompt formatting,
// and red-box reference image rendering.
const c=document.createElement('canvas');c.width=120;c.height=80
const ctx=c.getContext('2d');ctx.fillStyle='#24527a';ctx.fillRect(0,0,120,80);ctx.fillStyle='#f8d26a';ctx.fillRect(20,15,40,30)
const samplePng=c.toDataURL('image/png')
const raw='# 图片测试\n\n![实验曲线](figures/demo.png)\n\n正文段落。\n'
setDocument(startDocument('图注测试.md',raw))
const pic=$('[data-picture="figures/demo.png"]')
check(pic,'image placeholder mounted')
const im=document.createElement('img');im.src=samplePng;im.alt='实验曲线';im.className='localimg'
await new Promise(r=>{im.onload=r;if(im.complete)r()})
im.onclick=()=>openImageViewer(pic,im.src,'figures/demo.png',im.alt)
pic.replaceChildren(im)
im.click()
check(dialog.open&&dialog.classList.contains('imageZoom'),'image viewer opens')
check(!viewerState.selecting&&$('#imgCopy')&&$('#imgSelectMode'),'default browse/copy mode')
document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}))
check(viewerState.selecting&&$('.imgStage.selecting'),'C toggles box-select ON')
document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}))
check(!viewerState.selecting,'C toggles box-select OFF')
document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}))
check(viewerState.selecting,'C toggles box-select ON again')
openRegionComposer({x:0.15,y:0.20,w:0.35,h:0.30})
$('#regionBody').value='把红框内图例字体调大，其他区域不变'
$('#regionSave').click()
check(doc.notes.length===1&&doc.notes[0].region&&validate(doc),'first region note saved and valid')
check(doc.notes[0].region.path==='figures/demo.png'&&doc.notes[0].region.w===0.35,'region coordinates stored')
openRegionComposer({x:0.55,y:0.50,w:0.30,h:0.25})
$('#regionBody').value='修正右下角坐标轴单位'
$('#regionSave').click()
check(doc.notes.length===2&&$$('.imgOverlay .regionBox').length===2,'multiple regions on same image')
$('.imgOverlay .regionBox[data-note-id="1"]').click()
check($('#regionBody').value.includes('图例字体'),'click existing box edits note')
$('#regionBody').value='把红框内图例字体调大到 12pt'
$('#regionSave').click()
check(doc.notes[0].body.includes('12pt'),'edited region note saved')
$('#closeD').click()
check(!dialog.open&&$$('.imgInlineStage .regionBox.mini').length===2,'inline region overlays rendered')
showTab('notes')
check($$('.regionCardThumb').length===2&&$$('.regionPill').length===2,'sidebar region cards rendered')
if(desktop){
 mac.isolated=false;mac.binding=null
 applyProject({name:'测试项目',selector:'fixture',agents:['codex']})
 const p=prepare('batch','')
 check(p.region&&p.text.includes('图片「figures/demo.png」局部区域')&&p.text.includes('保持不变')&&p.text.includes('红框'),'batch prompt includes region location & keep-rest-unchanged rule')
 const refPng=await renderRegionReference(samplePng,doc.notes)
 check(refPng.startsWith('data:image/png;base64,')&&refPng.length>samplePng.length/2,'red-box annotated PNG generated')
}
return 'Image viewer, C-key box select, multi-region notes, inline/sidebar overlays, AI prompt and red-box PNG OK'
