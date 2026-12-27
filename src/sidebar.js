// Keep the preferred width independent from the current window's available space.
const divider=$('#sidebarDivider'),sidebar=$('#sidebar')
let preferredWidth=0,sidebarDrag=null,sidebarFrame=0
function sidebarBounds(){
 const left=Math.max(438,tocBox.hidden?0:tocBox.offsetWidth+345)
 return {min:300,max:Math.max(300,$('#work').clientWidth-left)}
}
function fitSidebar(){
 const {min,max}=sidebarBounds()
 sidebar.style.width=small()||!preferredWidth?'':Math.max(min,Math.min(max,preferredWidth))+'px'
 divider.setAttribute('aria-valuemin',String(min))
 divider.setAttribute('aria-valuemax',String(max))
 divider.setAttribute('aria-valuenow',String(sidebar.offsetWidth))
 divider.setAttribute('aria-valuetext',sidebar.offsetWidth+' 像素')
}
function applySidebarWidth(width){
 preferredWidth=Number.isFinite(width)&&width>0?Math.round(width):0
 fitSidebar()
 if(doc){queueMath();scheduleMarkers();scheduleChapter()}
}
function rememberSidebar(width){
 applySidebarWidth(width)
 if(desktop)bridge('sidebarWidth',{width:preferredWidth}).catch(()=>toast('侧栏宽度未能保存。'))
 else try{localStorage.setItem('margin.sidebar.width',String(preferredWidth))}catch{}
}
function resizeSidebar(width){
 const {min,max}=sidebarBounds()
 preferredWidth=Math.round(Math.max(min,Math.min(max,width)))
 fitSidebar()
 if(sidebarFrame)return
 sidebarFrame=requestAnimationFrame(()=>{
  sidebarFrame=0
  if(!doc)return
  fitMath();stabilizeView();scheduleMarkers();trackChapter()
  if(sidebarDrag?.atEnd)panel.scrollTop=panel.scrollHeight
 })
}
divider.onpointerdown=e=>{
 if(e.button!==0||small()||sidebarDrag)return
 e.preventDefault()
 clearTip();pop.hidden=tools.hidden=true
 const pos=doc&&!sourceMode?readPosition():null
 sidebarDrag={id:e.pointerId,x:e.clientX,width:sidebar.offsetWidth,pos,atEnd:panel.scrollHeight-panel.scrollTop-panel.clientHeight<25,original:preferredWidth}
 if(pos)readingLock={pos,until:Infinity,doc}
 document.body.classList.add('resizingSidebar')
 if(divider.isConnected&&e.isTrusted)divider.setPointerCapture(e.pointerId)
}
divider.onpointermove=e=>{
 const drag=sidebarDrag
 if(!drag||drag.id!==e.pointerId)return
 if(!drag.moved&&Math.abs(e.clientX-drag.x)<2)return
 drag.moved=true
 resizeSidebar(drag.width+drag.x-e.clientX)
}
function finishSidebarDrag(e,cancel=false){
 const drag=sidebarDrag
 if(!drag||(e.pointerId!=null&&drag.id!==e.pointerId))return
 sidebarDrag=null
 document.body.classList.remove('resizingSidebar')
 if(divider.hasPointerCapture(drag.id))divider.releasePointerCapture(drag.id)
 if(cancel)applySidebarWidth(drag.original)
 else if(drag.moved)rememberSidebar(preferredWidth)
 if(drag.pos&&doc&&!sourceMode)alignReader(drag.pos)
 if(drag.atEnd)panel.scrollTop=panel.scrollHeight
}
divider.onpointerup=e=>finishSidebarDrag(e)
divider.onpointercancel=e=>finishSidebarDrag(e,true)
divider.onlostpointercapture=e=>finishSidebarDrag(e)
window.addEventListener('blur',e=>finishSidebarDrag(e))
divider.ondblclick=e=>{e.preventDefault();rememberSidebar(0)}
divider.onkeydown=e=>{
 if(e.key==='Escape'&&sidebarDrag){finishSidebarDrag(e,true);return}
 const step=e.shiftKey?48:16
 const {min,max}=sidebarBounds()
 const widths={ArrowLeft:sidebar.offsetWidth+step,ArrowRight:sidebar.offsetWidth-step,Home:min,End:max,Enter:0}
 if(!Object.hasOwn(widths,e.key)||small())return
 e.preventDefault()
 const pos=doc&&!sourceMode?readPosition():null
 const width=widths[e.key]
 rememberSidebar(width?Math.min(max,Math.max(min,width)):0)
 if(pos)alignReader(pos)
}
window.addEventListener('resize',fitSidebar)
new ResizeObserver(fitSidebar).observe(tocBox)
new ResizeObserver(fitSidebar).observe(sidebar)
if(!desktop)try{applySidebarWidth(Number(localStorage.getItem('margin.sidebar.width')))}catch{}
