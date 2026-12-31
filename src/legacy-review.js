// Compatibility reader for unfinished tickets submitted before 0.17.
// Never enter this path because a current result sheet is missing or malformed.
// New batches are evaluated by outcomes.js and never parse the prose report.
// A figure is also an anchor for requests about the surrounding prose.
function requestsFigureText(n){
 if(figureIntent(n.body))return false
 return /正文|文中|文档|文稿|段落|图注|图题|图下方|图旁|一段|caption/i.test(n.body)||
  !n.region&&/解释|说清|讲清|阐明|写清|explain/i.test(n.body)
}
// A whole figure can anchor a request for additional results. A second
// picture cannot prove a change to a specific region, the original or its caption.
function acceptsCompanionFigure(n,kind){
 if(n.region||requestsFigureText(n)||/(?:无需|不用|不要|别)(?:再)?(?:补图|加图|画图)|替代文本|替代文字|\balt\b/i.test(n.body))return false
 const action=n.body.replace(/(?:无需|不用|不要|别)(?:再)?(?:重(?:新)?[绘画]|替换|换图|修改|删除|去掉|移除)/g,'')
 if(/重(?:新)?[绘画]|替换|换图|删[掉除去]|去掉|移除|改成|改为|图[中内里]|图上(?!方)|(?:修改|调整)原图|\b(?:replace|redraw|remove|delete)\b/i.test(action))return false
 // A typed receipt works even for a question with no action verb. Fall
 // back to the request only for old-style links without a declared action.
 if(kind!==undefined)return kind==='补图'
 return /补充|补上|增补|补图|新增|新加|添加|增加|追加|加上|附上|[再另多](?:画|加|放|给|做|来)|[加补]一|\b(?:add|include|supplement|another|additional)\b/i.test(n.body)
}
function verifiedImageUpdate(n,path,changed,receipts){
 if(!changed.has(path)||requestsFigureText(n)||receipts.incomplete.has(n.id))return false
 const kind=receipts.kinds.get(n.id)
 return kind!=='补图'&&kind!==null&&(!receipts.paths.has(n.id)||receipts.paths.get(n.id)===path)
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
const INCOMPLETE_NOTE=/未能|未改|未完成|无法|跳过|待处理|保留原文|暂未|未处理/
function extractQuote(rest){
 const m=rest.match(/^(?:已[^「『“\n]{0,12}[，,：:\s]+)?改文\s*[：:]?\s*(?:「([^」\n]{4,1200})」|『([^』\n]{4,1200})』|“([^”\n]{4,1200})”)\s*(?:[（(][^()（）\n]{1,60}[）)])?\s*[。.]?$/)
 return m?(m[1]||m[2]||m[3]):null
}
// Read the words next to a link across emphasis, stopping at the next
// link, line break or code sample. Do not count the URL itself as prose.
function besideLink(parts,at,step){
 let text=''
 for(let i=at;parts[i];i+=step){
  const {type,content}=parts[i]
  if(type==='text')text=step>0?text+content:content+text
  else if(!/^(?:strong|em|s)_(?:open|close)$/.test(type))break
 }
 return text
}
function reportedChanges(report,pictures,req){
 const paths=new Map(),kinds=new Map(),quotes=new Map(),prose=new Map(),incomplete=new Set()
 const receipts={paths,kinds,quotes,prose,incomplete}
 if(!report)return receipts
 const resolve=imageAliases(pictures,req)
 const put=(map,id,value)=>map.set(id,map.has(id)&&map.get(id)!==value?null:value)
 for(const block of md.parse(report,{})){
  if(block.type!=='inline')continue
  const parts=block.children
  for(let i=0;i+2<parts.length;i++){
   if(parts[i].type!=='link_open'||parts[i+1].type!=='text'||parts[i+2].type!=='link_close')continue
   const match=parts[i+1].content.trim().match(/^(?:批注\s*)?#(\d+)$/)
   if(!match)continue
   const id=Number(match[1])
   put(paths,id,resolve(parts[i].attrGet('href')))
   // A linked label is not matched by the plain "#id ..." parser below.
   const lead=besideLink(parts,i-1,-1),tail=besideLink(parts,i+3,1)
   const kind=lead.match(/(补图|换图)[：:\s]*$/)?.[1]
   if(kind)put(kinds,id,kind)
   if(INCOMPLETE_NOTE.test((lead+tail).replace(/原图未改动?|未改动?原图/g,'')))incomplete.add(id)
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
 return receipts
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
 const before=req.pictures||imageEntries(base.raw),after=imageEntries(revised)
 const receipts=reportedChanges(report,after,req)
 const pending=ordered(base).filter(n=>target.has(n.id))
 const drawings=new Set(pending.filter(n=>figureIntent(n.body)))
 const need=!req.editChat&&(drawings.size||figureIntent(req.question??draft))
 const paths=req.imagePaths||noteImagePaths(pending,before)
 const oldPaths=new Set(before.map(p=>p.path))
 const images=new Set(after.map(p=>p.path).filter(path=>!oldPaths.has(path)))
 const touched=new Set(),replacements=new Map(),insertions=new Set(),spans=[],claimed=new Set()
 for(const n of pending)if(verifiedImageUpdate(n,paths.get(n.id),changedImages,receipts))touched.add(n.id)
 let delta=0
 for(const edit of edits){
  const start=edit.a+delta,finish=start+edit.value.length
  spans.push({a:start,b:finish,edit})
  delta+=edit.value.length-edit.old.length
  const oldPics=picturesInEdit(before,edit.a,edit.b)
  const newPics=picturesInEdit(after,start,finish)
  if(newPics.length>oldPics.length)for(const pic of newPics)insertions.add(pic.path)
  const nearby=pending.filter(n=>{
   const [lo,hi]=affectedBlock(n,base)
   return edit.a===edit.b?edit.a>=lo&&edit.a<=hi:edit.a<hi&&edit.b>lo
  })
  const matched=[]
  for(const n of nearby){
   if(receipts.incomplete.has(n.id))continue
   const at=n.start,end=boundEnd(n)
   const direct=edit.b>at&&edit.a<end || edit.a===edit.b&&edit.a>=at&&edit.a<=end
   if(paths.has(n.id)){
    // Pair only this occurrence, not another figure changed in the same batch.
    const i=oldPics.findIndex(p=>p.a===at&&p.b===end)
    if(i<0)continue
    // A line diff can align different figures after section reordering.
    const reported=receipts.paths.get(n.id),kind=receipts.kinds.get(n.id)
    if(kind==='补图'||kind===null||receipts.paths.has(n.id)&&reported!==newPics[i]?.path)continue
    // Relabelling the original (e.g. 1 -> 1a) is not the added result.
    if(newPics[i]?.path===oldPics[i].path&&acceptsCompanionFigure(n,kind))continue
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
  const path=receipts.paths.get(n.id),old=paths.get(n.id),kind=receipts.kinds.get(n.id)
  let edit
  if(path&&(old||drawings.has(n))&&!oldPaths.has(path)&&images.has(path)){
   const added=after.filter(p=>p.path===path)
   const kept=old&&after.some(p=>p.path===old)
   // The receipt must identify one genuinely new, readable image in this
   // revision. Never borrow a different note's replacement for a supplement.
   const companion=kept&&insertions.has(path)&&acceptsCompanionFigure(n,kind)&&
    ![...receipts.paths].some(([id,p])=>id!==n.id&&p===path)
   const replacement=!kept&&kind!=='补图'&&kind!==null
   if(added.length===1&&(!old||replacement||companion)){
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

async function applyLegacyNoText(req,res,changedImages,report){
 if(report)mac.reports.unshift(report)
  if(changedImages.size){
   while(dialog.open||mac.composing||mac.typing||mac.syncing||mac.committing){
    if(req.canceled||req.key!==mac.key)throw Error('已停止。')
    await new Promise(done=>setTimeout(done,100))
   }
   if(req.canceled||req.key!==mac.key)throw Error('已停止。')
   const receipts=reportedChanges(res.text,req.pictures||[],req)
   const doneNotes=doc.notes.filter(n=>req.target.has(n.id)&&!n.detached&&verifiedImageUpdate(n,req.imagePaths.get(n.id),changedImages,receipts)&&
    req.base.notes.some(old=>old.id===n.id&&old.quote===n.quote&&old.body===n.body))
   const solved=new Set(doneNotes.map(n=>n.id))
   if(doneNotes.length){
    doc.rev++
    if(report)report.rev=doc.rev
    for(const n of doneNotes)doc.log.unshift({rev:doc.rev,before:n.quote,after:n.quote+'（已原地更新图片）',source:names[req.provider],body:n.body})
    doc.notes=doc.notes.filter(n=>!solved.has(n.id))
   }
   for(const p of changedImages)mac.images.delete(p)
   renderDoc();refreshSidebar()
   await checkpoint()
   toast('已原地更新 '+changedImages.size+' 张图片'+(doneNotes.length?'并完成 '+doneNotes.length+' 条图片批注':''))
   return
  }
  if(req.thread===mac.thread)toast('未检测到对应改动，批注已保留。可到「改动」查看处理说明。')
  return
}
