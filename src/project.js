// A human-readable brief in Orca. File paths are resolved by the native host.
// The local read-only fallback has no workspace and therefore takes the full
// Markdown through stdin. No old transcripts or implementation fields.
function figureIntent(text){
 const positive=/(?:绘制|重绘|作图|绘图|画出|画一|画个|画图|画示意|制图|配图|插图|可视化|示意图|图示|曲线图|折线图|热图|柱状图|散点图|生成.{0,5}图|添加.{0,5}图|用.{0,6}图.{0,5}(?:解释|说明|呈现|展示)|nature[- ]?figure|(?:draw|plot|illustrate)\b)/i
 return positive.test(text.replace(/图注|图题|图下方|图旁/g,''))&&!/(?:不要|无需|不用|取消|别)(?:再|重新)?(?:绘图|作图|画|绘制|生成图|配图)/.test(text)
}
// A figure is also an anchor for requests about the surrounding prose.
function requestsFigureText(n){
 if(figureIntent(n.body))return false
 return /正文|文中|文档|文稿|段落|图注|图题|图下方|图旁|一段|caption/i.test(n.body)||
  !n.region&&/解释|说清|讲清|阐明|写清|explain/i.test(n.body)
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
 const onImage=project&&notes.some(n=>n.region||n.quote.startsWith('!['))
 if(project&&(drawing||onImage))brief.push('换图请列 [批注 #编号](相对路径)。')
 if(onImage)brief.push('如批注要求补充图注或正文，请直接修改图旁文字。')
 if(project&&batch)brief.push('跨段补写请列：批注 #编号 改文「原句」；未完成请注明。')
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
// A note anchored on a Markdown heading governs its whole section until the
// next heading of the same or higher level (outside fenced code blocks).
function headingSection(n,base){
 const raw=base.raw
 const lineStart=raw.lastIndexOf('\n',n.start-1)+1
 const lineEndIdx=raw.indexOf('\n',n.start)
 const lineEnd=lineEndIdx<0?raw.length:lineEndIdx
 if(boundEnd(n)>lineEnd)return null
 const m=raw.slice(lineStart,lineEnd).match(/^[ \t]{0,3}(#{1,6})[ \t]+/)
 if(!m)return null
 const level=m[1].length
 let pos=lineEndIdx<0?raw.length:lineEndIdx+1,fence=null
 while(pos<raw.length){
  const nextEnd=raw.indexOf('\n',pos)
  const end=nextEnd<0?raw.length:nextEnd
  const cur=raw.slice(pos,end)
  const f=cur.match(/^[ \t]{0,3}(`{3,}|~{3,})/)
  if(f){
   if(!fence)fence=f[1][0]
   else if(f[1][0]===fence&&cur.trim().replaceAll(fence,'')==='')fence=null
  }else if(!fence){
   const h=cur.match(/^[ \t]{0,3}(#{1,6})[ \t]+/)
   if(h&&h[1].length<=level)return {lo:lineStart,hi:pos,level}
  }
  if(nextEnd<0)break
  pos=nextEnd+1
 }
 return {lo:lineStart,hi:raw.length,level}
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
const INCOMPLETE_NOTE=/未能|未改|未完成|无法|跳过|待处理|保留原文|暂未|未处理/
function extractQuote(rest){
 const m=rest.match(/^(?:已[^「『“\n]{0,12}[，,：:\s]+)?改文\s*[：:]?\s*(?:「([^」\n]{4,1200})」|『([^』\n]{4,1200})』|“([^”\n]{4,1200})”)\s*(?:[（(][^()（）\n]{1,60}[）)])?\s*[。.]?$/)
 return m?(m[1]||m[2]||m[3]):null
}
function reportedChanges(report,pictures,req){
 const paths=new Map(),quotes=new Map(),prose=new Map(),incomplete=new Set()
 if(!report)return {paths,quotes,prose,incomplete}
 const resolve=imageAliases(pictures,req)
 const put=(map,id,value)=>map.set(id,map.has(id)&&map.get(id)!==value?null:value)
 for(const block of md.parse(report,{})){
  if(block.type!=='inline')continue
  const parts=block.children
  for(let i=0;i+2<parts.length;i++){
   if(parts[i].type!=='link_open'||parts[i+1].type!=='text'||parts[i+2].type!=='link_close')continue
   const match=parts[i+1].content.trim().match(/^(?:批注\s*)?#(\d+)$/)
   if(match)put(paths,Number(match[1]),resolve(parts[i].attrGet('href')))
  }
  // Keep source delimiters and separate verbatim quotes from summary lines so
  // a prose summary never invalidates an explicit verbatim quotation.
  for(const line of block.content.split('\n')){
   const m=line.trim().match(/^(?:\*\*)?(?:批注\s*)?#(\d+)(?!\d)(?:\s*[：:·-])?(?:\*\*)?\s*[：:·-]?\s*(.+)$/)
   if(!m)continue
   const id=Number(m[1]),rest=m[2].trim()
   const q=extractQuote(rest)
   if(q!==null)put(quotes,id,q)
   else{
    if(INCOMPLETE_NOTE.test(rest))incomplete.add(id)
    put(prose,id,rest)
   }
  }
 }
 return {paths,quotes,prose,incomplete}
}
const stripInline=s=>s.replace(/\*\*|__|`/g,'')
// Numbered, verbatim evidence can follow a moved paragraph. Never credit an
// old or repeated quote, or a quote appearing only in a Markdown image.
function quotedChange(text,raw,revised,spans,after){
 if(!text)return
 const matchVerbatim=piece=>{
  const at=revised.indexOf(piece),end=at+piece.length
  if(at<0||at!==revised.lastIndexOf(piece)||raw.includes(piece)||picturesInEdit(after,at,end).length)return
  const span=spans.find(s=>s.a<end&&s.b>at&&s.b>s.a)
  if(span)return {at,end,edit:span.edit}
 }
 const exact=matchVerbatim(text)
 if(exact)return exact
 const parts=text.split(/(?:\.\.\.|…+)/).map(s=>s.trim()).filter(s=>s.length>=8)
 if(parts.length>=2){
  const hits=parts.map(matchVerbatim)
  if(hits.every(Boolean)&&hits.every((h,i)=>!i||(h.at>hits[i-1].end&&h.edit===hits[0].edit))){
   return {at:hits[0].at,end:hits[hits.length-1].end,edit:hits[0].edit}
  }
 }
 const plain=stripInline(text)
 if(plain.length>=10&&!stripInline(raw).includes(plain)){
  const hits=spans.filter(s=>{
   if(s.b<=s.a||picturesInEdit(after,s.a,s.b).length)return false
   const body=stripInline(revised.slice(s.a,s.b))
   const i=body.indexOf(plain)
   return i>=0&&i===body.lastIndexOf(plain)
  })
  if(hits.length===1)return {at:hits[0].a,end:hits[0].b,edit:hits[0].edit}
 }
}
const STOP_TOPIC=/^(?:这样|这个|这里|这种|一下|能否|是否|可以|还是|对于|以及|如果|已经|说明|补充|修改|正文|改文|批注|文字|内容|一段|问题|需要|相应|概念|定义|这里|什么|为什么|怎样|如何|或者|不过|但是|而且|不是|就是|一个|一种)$/
function topicTokens(text){
 const out=new Set()
 const s=text.toLowerCase()
 for(const m of s.matchAll(/[a-z][a-z0-9-]{2,}/g))out.add(m[0])
 const cjk=s.replace(/[^\u4e00-\u9fff]+/g,' ').trim().split(' ')
 for(const seg of cjk){
  if(seg.length<2)continue
  if(seg.length<=4&&!STOP_TOPIC.test(seg))out.add(seg)
  for(let i=0;i+2<=seg.length;i++){
   const w=seg.slice(i,i+2)
   if(!STOP_TOPIC.test(w))out.add(w)
  }
 }
 return [...out]
}
function proseDescriptionEdit(n,desc,spans,revised,after,claimed){
 if(!desc||INCOMPLETE_NOTE.test(desc))return
 const bodyTokens=topicTokens(n.body)
 const descTokens=new Set(topicTokens(desc))
 if(!bodyTokens.length)return
 const scored=[]
 for(const s of spans){
  if(claimed.has(s.edit)||s.b<=s.a||picturesInEdit(after,s.a,s.b).length)continue
  const added=s.edit.value.toLowerCase(),removed=s.edit.old.toLowerCase()
  const bodyHits=bodyTokens.filter(t=>added.includes(t)&&!removed.includes(t))
  const descHits=[...descTokens].filter(t=>added.includes(t)&&!removed.includes(t))
  if(bodyHits.length>=2&&descHits.length>=1)scored.push({edit:s.edit,score:bodyHits.length*2+descHits.length})
 }
 if(!scored.length)return
 scored.sort((a,b)=>b.score-a.score)
 if(scored.length===1||scored[0].score>scored[1].score)return scored[0].edit
}
function figureProseEdit(n,line,old,path,before,after,revised,spans,quote){
 if(!line||!old||figureIntent(n.body)||(!requestsFigureText(n)&&(!quote||n.region)))return
 if(before.filter(p=>p.path===old).length!==1)return
 const same=after.filter(p=>p.path===path)
 if(same.length!==1||same[0].a==null)return
 const pic=same[0],index=after.indexOf(pic)
 const lo=Math.max(after[index-1]?.b??0,pic.a-1800)
 const hi=Math.min(after[index+1]?.a??revised.length,pic.b+1800)
 if(quote)return quote.at>=lo&&quote.end<=hi?quote.edit:undefined
 // Older assistants describe the change instead of quoting it. Require the
 // figure number, a concrete action and a topic shared with the note and edit.
 const label=n.quote.match(/^!\[\s*图\s*(\d+)(?![\d.])/)
 const action=line.match(/^(?:已)?(?:在|为|给)?图\s*(\d+)\s*(?:下方|下|后|图注|的图注|旁)?(?:已)?(?:补充|增加|添加|新增|补写|写入|解释|说明)(.+)$/)
 if(!label||!action||label[1]!==action[1]||INCOMPLETE_NOTE.test(line))return
 const clean=s=>s.replace(/[\s的]/g,'')
 const body=clean(n.body),topic=clean(action[2]).slice(0,120)
 const terms=[]
 for(let i=0;i+4<=topic.length;i++){
  const word=topic.slice(i,i+4)
  if(/^[\p{L}\d]+$/u.test(word)&&body.includes(word))terms.push(word)
 }
 if(!terms.length)return
 for(const s of spans){
  const a=Math.max(s.a,pic.b),b=Math.min(s.b,hi)
  if(a>=b)continue
  const text=clean(revised.slice(a,b))
  if(terms.some(t=>text.includes(t)&&!clean(s.edit.old).includes(t)))return s.edit
 }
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
 const receipts=reportedChanges(report,after,req)
 const touched=new Set(),replacements=new Map(),spans=[],claimed=new Set()
 for(const n of pending)if(changedImages.has(paths.get(n.id))&&!requestsFigureText(n))touched.add(n.id)
 let delta=0
 for(const edit of edits){
  const start=edit.a+delta,finish=start+edit.value.length
  spans.push({a:start,b:finish,edit})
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
    // A line diff can align different figures after section reordering.
    const reported=receipts.paths.get(n.id)
    if(reported&&reported!==newPics[i]?.path)continue
    if(oldPics.length===newPics.length&&oldPics[i].path!==newPics[i].path){
     images.add(newPics[i].path)
     if(requestsFigureText(n)){replacements.set(n.id,newPics[i].path);continue}
    }else if(!newPics[i]){
     // The old location can now contain prose. Only an explicit request to
     // delete the entire image is satisfied by its disappearance alone.
     if(n.region||drawings.has(n)||after.some(p=>p.path===paths.get(n.id))||
        !/(?:删除|去掉|移除|删掉|删去)(?:这张|整张|此|该)?图(?!中|上|内|注)|(?:delete|remove) (?:the )?(?:image|figure)/i.test(n.body))continue
    }else if(n.region||drawings.has(n)||!direct||
             base.raw.slice(at,end)===revised.slice(newPics[i].a,newPics[i].b))continue
   }else if(n.region)continue
   else if(drawings.has(n)){
    // A drawing requested on a text selection may be inserted beside it.
    if(!newPics.some(p=>!oldPaths.has(p.path)))continue
   }else if(!direct&&nearby.length>1)continue
   matched.push(n)
   touched.add(n.id)
  }
  if(matched.length)claimed.add(edit)
  edit.body=matched.map(n=>n.body).join(' · ')
  edit.source=names[req.provider]
  if(need&&/(?:[│┌─└┘┐]{2,}|[.|+_-]{7,}|^\s*\|\s{3,}[\\\/])/m.test(edit.value)&&/```/.test(edit.value))throw Error('检测到字符图，已保留原文。')
 }
 if(need&&![...images].some(p=>/\.(png|svg)$/i.test(p))&&!changedImages.size)throw Error('没有收到可插入的 PNG 或 SVG 图，原稿和批注已保留。')
 for(const p of images){
  if(!p||!await bridge('image',{text:p}))throw Error('新图片无法在正文中显示，已保留原稿。')
 }
 for(const n of pending){
  if(touched.has(n.id)||receipts.incomplete.has(n.id))continue
  const path=receipts.paths.get(n.id),old=paths.get(n.id)
  let edit
  if(path&&(old||drawings.has(n))&&!oldPaths.has(path)&&images.has(path)&&
     (!old||!after.some(p=>p.path===old))){
   const added=after.filter(p=>p.path===path)
   if(added.length===1){
    if(old&&requestsFigureText(n))replacements.set(n.id,path)
    else edit=spans.find(s=>s.a<added[0].b&&s.b>added[0].a)?.edit
   }
  }
  const hasQuote=receipts.quotes.has(n.id)
  const qText=receipts.quotes.get(n.id)
  const desc=receipts.prose.get(n.id)
  const quote=qText?quotedChange(qText,base.raw,revised,spans,after):null
  if(old){
   if(!hasQuote||qText)edit??=figureProseEdit(n,qText||desc,old,replacements.get(n.id)||old,before,after,revised,spans,quote)
  }else if(!n.region&&!drawings.has(n)){
   if(hasQuote)edit??=quote?.edit
   else if(desc)edit??=proseDescriptionEdit(n,desc,spans,revised,after,claimed)
  }
  if(edit){
   touched.add(n.id);claimed.add(edit)
   edit.body=[edit.body,n.body].filter(Boolean).join(' · ')
  }
 }
 // Heading notes often prompt adding or revising prose later in the same section.
 const headingPending=pending
  .filter(n=>!touched.has(n.id)&&!receipts.incomplete.has(n.id)&&!receipts.quotes.has(n.id)&&!paths.has(n.id)&&!n.region&&!drawings.has(n))
  .map(n=>({n,sec:headingSection(n,base)}))
  .filter(item=>item.sec)
  .sort((a,b)=>b.sec.level-a.sec.level)
 for(const {n,sec} of headingPending){
  if(headingPending.filter(other=>other.sec.lo===sec.lo&&other.sec.hi===sec.hi).length>1)continue
  const sectionEdits=spans.filter(s=>!claimed.has(s.edit)&&s.b>s.a&&!picturesInEdit(after,s.a,s.b).length&&s.edit.value.trim().length>=8&&s.edit.a>=sec.lo&&s.edit.b<=sec.hi)
  if(!sectionEdits.length)continue
  touched.add(n.id)
  for(const s of sectionEdits){
   claimed.add(s.edit)
   s.edit.body=[s.edit.body,n.body].filter(Boolean).join(' · ')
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
