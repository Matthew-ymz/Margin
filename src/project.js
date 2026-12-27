// A human-readable brief in Orca. File paths are resolved by the native host.
// The local read-only fallback has no workspace and therefore takes the full
// Markdown through stdin. No old transcripts or implementation fields.
function figureIntent(text){
 const positive=/(?:绘制|重绘|作图|绘图|画出|画一|画个|画图|画示意|制图|配图|插图|可视化|示意图|图示|曲线图|折线图|热图|柱状图|散点图|生成.{0,5}图|添加.{0,5}图|用.{0,6}图.{0,5}(?:解释|说明|呈现|展示)|(?:draw|plot|illustrate)\b)/i
 return positive.test(text)&&!/(?:不要|无需|不用|取消|别)(?:再|重新)?(?:绘图|作图|画|绘制|生成图|配图)/.test(text)
}
function locationText(note){
 const number=at=>1+(doc.raw.slice(0,at).match(/\r\n?|\n/g)||[]).length
 const a=number(note.start),b=number(boundEnd(note)-1)
 const excerpt=note.quote.replace(/\s+/g,' ').trim()
 let position='第 '+a+(a===b?'':'–'+b)+' 行'
 if(note.region){
  return position+' 图片「'+(note.region.path||excerpt)+'」局部区域（'+regionPromptDetail(note.region)+'）'
 }
 if(a===b){
  const lineStart=doc.raw.lastIndexOf('\n',note.start-1)+1
  const e=doc.raw.indexOf('\n',note.start)
  const line=doc.raw.slice(lineStart,e<0?undefined:e)
  if(line.indexOf(note.quote)!==line.lastIndexOf(note.quote)){
   position+='，第 '+doc.raw.slice(lineStart,note.start).split(note.quote).length+' 处'
  }
 }
 return position+'「'+(excerpt.length>52?excerpt.slice(0,31)+'…'+excerpt.slice(-15):excerpt)+'」'
}
function prepare(mode,instructions=''){
 const batch=mode==='batch',project=activeProject()
 const notes=batch?selectedPending():[]
 const regionNotes=batch?notes.filter(n=>n.region):[]
 const brief=[]
 const requirements=instructions.trim()
 if(batch){
  for(const [i,n] of notes.entries())brief.push((i+1)+'. '+locationText(n)+'　'+n.body.trim())
  if(requirements)brief.push(requirements)
 }else{
  if(ref)brief.push('关于「'+clip(ref,240)+'」')
  if(requirements)brief.push(requirements)
 }
 if(doc.pins.length)brief.push(...doc.pins)
 const drawing=batch&&(notes.some(n=>figureIntent(n.body))||figureIntent(requirements))
 if(project&&drawing)brief.push('请使用项目可用的绘图工具或技能生成 PNG 或 SVG 图像，放在文稿旁的 figures 目录中，以相对路径插入正文，不用字符画。')
 if(project&&regionNotes.length){
  brief.push('以上带「图片局部区域」标记的批注仅针对对应图片的框选区域：请先查看原图及附带的红框编号标注参考图，只修改或重绘框选局部区域，图片其余部分（构图、数据、配色、布局、其余文字与标注）必须保持不变。如项目中有生成该图的脚本或 SVG 源码，优先修改对应源码重新输出（可直接更新原图文件，或生成新文件名并更新正文图片链接）。')
 }
 if(project){
  const text=brief.join('\n')
  return {text,drawing,region:regionNotes.length>0,shortened:false,blocked:new TextEncoder().encode(text).length>120000}
 }
 // The isolated route cannot read a file. Never silently truncate the manuscript.
 const changes=notes.map(n=>'第 '+n.id+' 条，'+locationText(n)+'　'+n.body.trim())
 const prompt=batch?['按批注改写选段，返回 {"version":"'+stamp()+'","changes":[{"id":批注号,"after":"改文"}]}，保留 Markdown 格式。',...changes,requirements,...doc.pins]:brief
 const recent=batch?[]:doc.chat.filter(m=>m.from!==-2&&!m.failed&&!m.waiting).slice(-4).map(m=>(names[m.from]||'我')+'：'+m.text)
 const text=[...prompt.filter(Boolean),...recent,'文稿《'+doc.name+'》',doc.raw].join('\n')
 return {text,drawing,region:regionNotes.length>0,shortened:false,blocked:new TextEncoder().encode(text).length>180000}
}
function diffSpans(before,after){
 const parts=Diff.diffLines(before,after,{timeout:1000,maxEditLength:10000})
 if(!parts)throw Error('修改范围过大，无法可靠定位。原稿已保留。')
 const spans=[]
 let start=0,cut=null
 const flush=()=>{
  if(!cut)return
  let a=0,z=0
  const l=cut.old,r=cut.value
  while(a<Math.min(l.length,r.length)&&l[a]===r[a])a++
  while(z<Math.min(l.length,r.length)-a&&l[l.length-z-1]===r[r.length-z-1])z++
  if(a<l.length||a<r.length)spans.push({a:cut.at+a,b:cut.at+l.length-z,old:l.slice(a,l.length-z),value:r.slice(a,r.length-z)})
  cut=null
 }
 for(const p of parts){
  if(!p.added&&!p.removed){flush();start+=p.value.length;continue}
  if(!cut)cut={at:start,old:'',value:''}
  if(p.added)cut.value+=p.value
  if(p.removed){cut.old+=p.value;start+=p.value.length}
 }
 flush()
 return spans
}
function imageTargets(raw){
 const paths=[]
 for(const token of md.parse(raw,{}))if(token.type==='inline')
  for(const part of token.children)if(part.type==='image')paths.push(part.attrGet('src'))
 return paths
}
function affectedBlock(n,base){
 const left=base.raw.lastIndexOf('\n',n.start-1)+1
 const end=base.raw.indexOf('\n',boundEnd(n))
 const right=end<0?base.raw.length:end
 let lo=left,hi=right
 while(lo>0&&/^\s*$/.test(base.raw[lo-1]))lo--
 while(hi<base.raw.length&&/^\s*$/.test(base.raw[hi]))hi++
 return [lo,hi]
}
async function fileChanges(raw,req,target,changedImages=new Set()){
 const base=req.base||doc
 if(stamp(base)!==req.version||!validate(base))throw Error('文档或批注有变化，已保留原稿。')
 if(!raw||typeof raw!=='string')throw Error('未收到有效工作稿。')
 const revised=base.raw.includes('\r\n')?normalLF(raw).replace(/\n/g,'\r\n'):normalLF(raw)
 const edits=diffSpans(base.raw,revised)
 if(!edits.length)throw Error('未发现改动，批注已保留。')
 const pending=ordered(base).filter(n=>target.has(n.id))
 const figs=pending.filter(n=>figureIntent(n.body))
 const regionNotes=pending.filter(n=>n.region)
 const need=figs.length||figureIntent(req.question??draft)
 const oldPaths=new Set(imageTargets(base.raw))
 const images=imageTargets(revised).filter(s=>!oldPaths.has(s))
 if(need&&!images.some(p=>/\.(png|svg)$/i.test(p))&&!changedImages.size)throw Error('没有收到可插入的 PNG 或 SVG 图，原稿和批注已保留。')
 for(const p of new Set(images)){
  if(!p||!await bridge('image',{text:p}))throw Error('新图片无法在正文中显示，已保留原稿。')
 }
 const touched=new Set()
 for(const n of regionNotes)if(changedImages.has(n.region.path))touched.add(n.id)
 for(const edit of edits){
  const nearby=pending.filter(n=>{
   const [lo,hi]=affectedBlock(n,base)
   const insert=edit.a===edit.b
   if(insert)return edit.a>=lo&&edit.a<=hi
   return edit.a<hi&&edit.b>lo
  })
  const illustrated=images.some(p=>edit.value.includes(p))||changedImages.size>0
  if(illustrated)for(const n of figs)touched.add(n.id)
  edit.body=nearby.map(n=>n.body).join(' · ')||(illustrated?figs.map(n=>n.body).join(' · '):'')
  edit.source=names[req.provider]
  for(const n of nearby){
   const at=n.start, end=boundEnd(n)
   const direct=edit.b>at&&edit.a<end || edit.a===edit.b&&edit.a>=at&&edit.a<=end
   const shared=nearby.some(other=>other.id!==n.id)
   if((direct||!shared)&&(!figs.includes(n)||illustrated))touched.add(n.id)
  }
  if(need&&/(?:[│┌─└┘┐]{2,}|[.|+_-]{7,}|^\s*\|\s{3,}[\\\/])/m.test(edit.value)&&/```/.test(edit.value))throw Error('检测到字符图，已保留原文。')
 }
 const next=structuredClone(base)
 next.rev++
 next.notes=next.notes.filter(n=>!touched.has(n.id))
 for(const e of [...edits].reverse()){
  reanchor(next,e.a,e.b,e.value)
  next.log.unshift({rev:next.rev,before:e.old,after:e.value,source:e.source,body:e.body})
 }
 if(next.raw!==revised||!validate(next))throw Error('未能核对修订后的文稿，原文件未改变。')
 return {next,count:touched.size,overlap:0,edits}
}
