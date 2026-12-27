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
 const attached=notes.some(hasAttachments)
 const withPhotos=n=>hasAttachments(n)?'批注 #'+n.id+'（参考图 '+n.attachments.length+' 张） ':''
 const photoRule='请逐条查看对应编号的批注参考图，用它们理解修改要求。图片只作参考，不要把图片或临时路径插入正文。若无法读取，请保留相应原文并说明。'
 const brief=[]
 const requirements=instructions.trim()
 if(batch){
  for(const [i,n] of notes.entries()){
   const number=project&&!hasAttachments(n)?'批注 #'+n.id+' ':withPhotos(n)
   brief.push((i+1)+'. '+number+locationText(n)+'　'+n.body.trim())
  }
  if(attached)brief.push(photoRule)
  if(requirements)brief.push(requirements)
 }else{
  if(draftFiles.length)brief.push('本轮聊天附有 '+draftFiles.length+' 个参考文件。'+(!requirements?'请结合当前文稿说明附件的主要内容和关联。':''))
  if(draftImages.length)brief.push('本轮聊天附有 '+draftImages.length+' 张图片，请按顺序查看。若无法读取，请明确说明。'+(!requirements?'请结合文稿解读附图。':''))
  if(ref)brief.push('关于「'+clip(ref,240)+'」')
  if(requirements)brief.push(requirements)
 }
 if(doc.pins.length)brief.push(...doc.pins)
 const drawing=batch&&(notes.some(n=>figureIntent(n.body))||figureIntent(requirements))
 if(project&&drawing)brief.push('用项目绘图工具生成 PNG 或 SVG，放在文稿旁的 figures 目录，用相对路径插入，勿用字符画。')
 if(project&&regionNotes.length){
  brief.push('以上带「图片局部区域」标记的批注仅针对对应图片的框选区域：请先查看原图及附带的红框编号标注参考图，只修改或重绘框选局部区域，图片其余部分（构图、数据、配色、布局、其余文字与标注）必须保持不变。如项目中有生成该图的脚本或 SVG 源码，优先修改对应源码重新输出（可直接更新原图文件，或生成新文件名并更新正文图片链接）。')
 }
 if(project&&(drawing||regionNotes.length))brief.push('移位的配图请在回复中列出 [批注 #编号](图片相对路径)。')
 if(project){
  const text=brief.join('\n')
  return {text,drawing,region:regionNotes.length>0,shortened:false,blocked:new TextEncoder().encode(text).length>120000}
 }
 // The isolated route cannot read a file. Never silently truncate the manuscript.
 const changes=notes.map(n=>'第 '+n.id+' 条，'+withPhotos(n)+locationText(n)+'　'+n.body.trim())
 if(attached)changes.push(photoRule)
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
// Work in full Markdown coordinates. diffSpans deliberately trims common
// prefixes and suffixes, including directory names and image extensions.
function imageEntries(raw){
 const pictures=[],lines=[0]
 for(const m of raw.matchAll(/\r\n?|\n/g))lines.push(m.index+m[0].length)
 let row=null,prior=0
 for(const t of md.parse(raw,{})){
  if(t.type==='tr_open')row=t.map
  if(t.type==='tr_close')row=null
  if(t.type!=='inline'||!t.children.some(c=>c.type==='image'))continue
  const span=t.map||row
  const from=Math.max(prior,lines[span?.[0]]??0)
  const block=raw.slice(from,lines[span?.[1]]??raw.length)
  const text=normalLF(block),offset=text.indexOf(t.content)
  for(const c of t.children)if(c.type==='image'){
   const pic={path:c.attrGet('src')}
   pictures.push(pic)
   // _literal and _offset come from the same markdown-it rule as the reader.
   if(!c._literal)continue
   const pos=offset<0?text.indexOf(c._literal):offset+c._offset
   if(pos<0||!text.startsWith(c._literal,pos))continue
   if(offset<0&&text.lastIndexOf(c._literal)!==pos)continue
   pic.a=from+rawIndex(block,pos)
   pic.b=from+rawIndex(block,pos+c._literal.length)
   prior=pic.b
  }
 }
 return pictures
}
function imageTargets(raw){return imageEntries(raw).map(pic=>pic.path)}
function noteImagePaths(notes,pictures){
 const paths=new Map()
 for(const n of notes){
  const pic=pictures.find(p=>p.a===n.start&&p.b===boundEnd(n))
  if(pic?.path)paths.set(n.id,pic.path)
 }
 return paths
}
function picturesInEdit(pictures,a,b){
 return pictures.filter(p=>p.a<b&&p.b>a)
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
// Large rewrites may move an illustration to a different diff hunk. A
// numbered link in this turn's reply must name a verified, newly used image.
// A bare success message, old image or unrelated link is not a receipt.
function reportedFigures(report){
 const paths=new Map()
 if(!report)return paths
 for(const block of md.parse(report,{})){
  if(block.type!=='inline')continue
  const parts=block.children
  for(let i=0;i+2<parts.length;i++){
   if(parts[i].type!=='link_open'||parts[i+1].type!=='text'||parts[i+2].type!=='link_close')continue
   const match=parts[i+1].content.trim().match(/^批注\s*#(\d+)$/)
   if(!match)continue
   const id=Number(match[1]),path=parts[i].attrGet('href')
   paths.set(id,paths.has(id)&&paths.get(id)!==path?null:path)
  }
 }
 return paths
}
async function fileChanges(raw,req,target,changedImages=new Set(),report=''){
 const base=req.base||doc
 if(stamp(base)!==req.version||!validate(base))throw Error('文档或批注有变化，已保留原稿。')
 if(!raw||typeof raw!=='string')throw Error('未收到有效工作稿。')
 const revised=base.raw.includes('\r\n')?normalLF(raw).replace(/\n/g,'\r\n'):normalLF(raw)
 const edits=diffSpans(base.raw,revised)
 if(!edits.length)throw Error('未发现改动，批注已保留。')
 const pending=ordered(base).filter(n=>target.has(n.id))
 const drawings=new Set(pending.filter(n=>figureIntent(n.body)))
 const need=!req.editChat&&(drawings.size||figureIntent(req.question??draft))
 const before=req.pictures||imageEntries(base.raw),after=imageEntries(revised)
 const paths=req.imagePaths||noteImagePaths(pending,before)
 const oldPaths=new Set(before.map(p=>p.path))
 const images=new Set(after.map(p=>p.path).filter(path=>!oldPaths.has(path)))
 const touched=new Set()
 for(const n of pending)if(changedImages.has(paths.get(n.id)))touched.add(n.id)
 let delta=0
 for(const edit of edits){
  const start=edit.a+delta,finish=start+edit.value.length
  delta+=edit.value.length-edit.old.length
  const oldPics=picturesInEdit(before,edit.a,edit.b)
  const newPics=picturesInEdit(after,start,finish)
  const nearby=pending.filter(n=>{
   const [lo,hi]=affectedBlock(n,base)
   return edit.a===edit.b?edit.a>=lo&&edit.a<=hi:edit.a<hi&&edit.b>lo
  })
  const matched=[]
  for(const n of nearby){
   const at=n.start,end=boundEnd(n)
   const direct=edit.b>at&&edit.a<end || edit.a===edit.b&&edit.a>=at&&edit.a<=end
   if(paths.has(n.id)){
    // Pair only this occurrence, not another figure changed in the same batch.
    const i=oldPics.findIndex(p=>p.a===at&&p.b===end)
    if(i<0)continue
    if(oldPics.length===newPics.length&&oldPics[i].path!==newPics[i].path){
     images.add(newPics[i].path)
    }else if(n.region||drawings.has(n)||!direct||
             (newPics[i]&&base.raw.slice(at,end)===revised.slice(newPics[i].a,newPics[i].b)))continue
   }else if(n.region)continue
   else if(drawings.has(n)){
    // A drawing requested on a text selection may be inserted beside it.
    if(!newPics.some(p=>!oldPaths.has(p.path)))continue
   }else if(!direct&&nearby.length>1)continue
   matched.push(n)
   touched.add(n.id)
  }
  edit.body=matched.map(n=>n.body).join(' · ')
  edit.source=names[req.provider]
  if(need&&/(?:[│┌─└┘┐]{2,}|[.|+_-]{7,}|^\s*\|\s{3,}[\\\/])/m.test(edit.value)&&/```/.test(edit.value))throw Error('检测到字符图，已保留原文。')
 }
 if(need&&![...images].some(p=>/\.(png|svg)$/i.test(p))&&!changedImages.size)throw Error('没有收到可插入的 PNG 或 SVG 图，原稿和批注已保留。')
 for(const p of images){
  if(!p||!await bridge('image',{text:p}))throw Error('新图片无法在正文中显示，已保留原稿。')
 }
 const receipts=reportedFigures(report)
 if(receipts.size){
  for(const n of pending){
   const path=receipts.get(n.id),old=paths.get(n.id)
   if(!path||touched.has(n.id)||(!drawings.has(n)&&!n.region)||oldPaths.has(path)||!images.has(path))continue
   if(old&&after.some(p=>p.path===old))continue
   const added=after.filter(p=>p.path===path)
   if(added.length!==1)continue
   let shift=0
   for(const e of edits){
    const a=e.a+shift,b=a+e.value.length
    shift+=e.value.length-e.old.length
    if(added[0].a<b&&added[0].b>a){
     touched.add(n.id)
     e.body=[e.body,n.body].filter(Boolean).join(' · ')
     break
    }
   }
  }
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
