// A human-readable brief in Orca. File paths are resolved by the native host.
// The local read-only fallback has no workspace and therefore takes the full
// Markdown through stdin. No old transcripts or implementation fields.
function figureIntent(text){
 const positive=/(?:绘制|重绘|作图|绘图|画出|画一|画个|画图|画示意|制图|配图|插图|可视化|示意图|图示|曲线图|折线图|热图|柱状图|散点图|生成.{0,5}图|添加.{0,5}图|[补加]一张.{0,12}图|用.{0,6}图.{0,5}(?:解释|说明|呈现|展示)|nature[- ]?figure|(?:draw|plot|illustrate)\b)/i
 return positive.test(text.replace(/图注|图题|图下方|图旁/g,''))&&!/(?:不要|无需|不用|取消|别)(?:再|重新)?(?:绘图|作图|画|绘制|生成图|配图)/.test(text)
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
 if(draftSkills.length&&(!batch||!hasChatMaterial()))brief.push('本轮引用技能 '+draftSkills.map(s=>'/'+s.name).join('、')+'。')
 if(doc.pins.length)brief.push(...doc.pins)
 const drawing=batch&&(notes.some(n=>figureIntent(n.body))||figureIntent(requirements))
 if(project&&drawing)brief.push('用 nature-figure 绘 PNG/SVG 存 figures 目录，相对路径插入，勿用字符画。')
 if(project&&regionNotes.length){
  brief.push('带「图片局部区域」标记的批注请先查看原图及附带的红框编号标注参考图。只要求补充正文或图注时请保留原图。需要改图时只修改或重绘框选局部区域，图片其余部分（构图、数据、配色、布局、其余文字与标注）必须保持不变。如项目中有生成该图的脚本或 SVG 源码，优先修改对应源码重新输出（可直接更新原图文件，或生成新文件名并更新正文图片链接）。')
 }
 if(project&&batch)brief.push('请填写本轮批注结果单，逐条说明完成情况。')
 if(project){
  const text=brief.join('\n')
  return {text,drawing,region:regionNotes.length>0,shortened:false,blocked:new TextEncoder().encode(text).length>120000}
 }
 // The isolated route cannot read a file. Never silently truncate the manuscript.
 const changes=notes.map(n=>'第 '+n.id+' 条，'+withPhotos(n)+locationText(n)+'　'+n.body.trim())
 if(attached)changes.push(photoRule)
 const prompt=batch?['按批注改写选段，返回 {"version":"'+stamp()+'","changes":[{"id":批注号,"after":"改文"}]}，保留 Markdown 格式。未完成的条目写 {"id":批注号,"status":"open","why":"原因"}。每个编号只出现一次。',...changes,requirements,...doc.pins]:brief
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
// Compare a receipt only with images parsed from the revision. A reply can
// spell the same path relative to the manuscript, the project, or absolutely.
// Never open a path supplied by a reply or fall back to a filename match.
function imageAliases(pictures,{directory,projectRoot}){
 const aliases=new Map()
 const add=(name,path)=>{
  name=name.normalize('NFC')
  aliases.set(name,aliases.has(name)&&aliases.get(name)!==path?null:path)
 }
 for(const {path} of pictures){
  let local
  try{local=decodeURIComponent(path).replace(/^(?:\.\/)+/,'')}catch{continue}
  if(!local||local.startsWith('/')||local.includes(':')||local.split('/').includes('..'))continue
  add(local,path)
  if(!directory)continue
  const absolute=directory+'/'+local
  add(absolute,path)
  if(projectRoot&&absolute.startsWith(projectRoot+'/'))add(absolute.slice(projectRoot.length+1),path)
 }
 return link=>{
  try{return aliases.get(decodeURIComponent(link).replace(/^(?:\.\/)+/,'').normalize('NFC'))||null}
  catch{return null}
 }
}

// The Markdown diff is a list of possible witnesses. It has no authority
// over which notes were submitted or whether a request was fulfilled.
function revisionDelta(raw,req){
 const base=req.base||doc
 if(stamp(base)!==req.version||!validate(base))throw Error('文档或批注有变化，已保留原稿。')
 if(typeof raw!=='string'||!raw.trim()||raw.includes('\0'))throw Error('未收到有效工作稿。')
 const revised=base.raw.includes('\r\n')?normalLF(raw).replace(/\n/g,'\r\n'):normalLF(raw)
 const edits=diffSpans(base.raw,revised)
 const before=req.pictures||imageEntries(base.raw)
 const after=edits.length?imageEntries(revised):before
 const oldPaths=new Set(before.map(p=>p.path))
 const images=new Set(after.map(p=>p.path).filter(p=>!oldPaths.has(p)))
 let delta=0
 const spans=edits.map(edit=>{
  const a=edit.a+delta,b=a+edit.value.length
  delta+=edit.value.length-edit.old.length
  edit.source=names[req.provider]
  return {edit,a,b}
 })
 return {base,revised,edits,spans,before,after,oldPaths,images}
}
async function verifyRevisionImages(change,changedImages,needDrawing){
 const {edits,images}=change
 if(needDrawing&&edits.length){
  if(edits.some(e=>/(?:[│┌─└┘┐]{2,}|[.|+_-]{7,}|^\s*\|\s{3,}[\\\/])/m.test(e.value)&&/\x60\x60\x60/.test(e.value)))throw Error('检测到字符图，已保留原文。')
  if(![...images].some(p=>/\.(png|svg)$/i.test(p))&&!changedImages.size)throw Error('没有收到可插入的 PNG 或 SVG 图，原稿和批注已保留。')
 }
 const paths=[...new Set([...images,...changedImages])]
 if(!paths.length)return {}
 const hashes=await bridge('imageHash',{paths})
 for(const p of paths){
  if(!p||!hashes?.[p])throw Error('新图片无法在正文中显示，已保留原稿。')
  const src=await bridge('image',{text:p})
  const img=new Image()
  img.src=src||''
  try{await img.decode()}catch{throw Error('新图片无法在正文中显示，已保留原稿。')}
 }
 return hashes
}
