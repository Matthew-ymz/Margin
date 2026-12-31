// Compatibility tests for pre-0.17 recovery tickets. See outcomes.js for new batches.
nativeReceive(sample)
while(mac.lookup)await new Promise(r=>setTimeout(r,25))
const check=(value,msg)=>{if(!value)throw Error(msg)}
const one='![图 1](brain.png)',six='![图 6](shuffle.png)'
const first='![图 1 左右两侧](vector.svg)',last='![图 6](shuffle_2x4.png)'
function make(raw=one+'\n\n正文\n\n'+six+'\n'){
 const base=startDocument('demo.md',raw)
 base.next=12
 base.notes=[
  {id:10,quote:six,start:raw.indexOf(six),body:'画出交互效应，合计四列。'},
  {id:11,quote:one,start:raw.indexOf(one),body:'去掉图上的说明框',region:{path:'brain.png',x:0.3,y:0.2,w:0.4,h:0.1}}
 ]
 return base
}
function request(base,ids=[10,11]){
 const target=new Set(ids),pictures=imageEntries(base.raw)
 const imagePaths=noteImagePaths(base.notes.filter(n=>target.has(n.id)),pictures)
 return {key:mac.key,workspace:'fixture',thread:mac.thread,provider:1,raw:base.raw,question:'',
  version:stamp(base),selected:target,target,base,pictures,imagePaths,count:ids.length,nonce:'fixture'}
}
const pending=next=>next.notes.map(n=>n.id).sort().join(',')
async function replay(base,after,expect,ids,changed){
 doc=structuredClone(base)
 const req=request(base,ids)
 const result=await fileChanges(after,req,req.target,new Set(changed))
 const merged=mergeReply(req,result)
 for(const state of [result.next,merged.next]){
  check(state.raw===after&&validate(state),'text or note location')
  check(pending(state)===expect,'expected '+expect+' but kept '+pending(state))
 }
 return merged
}
const base=make()
const updated=base.raw.replace(one,first).replace(six,last)
const edits=diffSpans(base.raw,updated)
check(!edits.some(e=>e.value.includes('shuffle_2x4.png')),'fixture must exercise abbreviated path')
const full=await replay(base,updated,'')
check(full.next.log.some(e=>e.body===base.notes[0].body),'lost drawing comment')
check(full.next.log.some(e=>e.body===base.notes[1].body),'lost region comment')
await replay(base,base.raw.replace(one,first),'10')
await replay(base,base.raw.replace(six,last),'11')
await replay(base,base.raw.replace(one,first).replace('图 6','不同题注'),'10')
await replay(base,base.raw+'\n![额外图片](vector.svg)\n','10,11')
await replay(base,updated,'10',[11])
await replay(base,base.raw.replace('正文','文字变化'),'11',undefined,['shuffle.png'])
const bothDraw=make()
delete bothDraw.notes[1].region
bothDraw.notes[1].body='重绘图 1'
await replay(bothDraw,bothDraw.raw.replace(six,'![全新图](vector.svg)'),'11')
const together=make('📊\r\n\r\n'+one+' '+six+'\r\n')
await replay(together,together.raw.replace(one,first).replace(six,last),'')
const repeated=make(one+'\n\n'+six+'\n\n'+six)
await replay(repeated,repeated.raw.slice(0,-six.length)+last,'10,11')
const text=startDocument('text.md','请在这里补图。\n\n另一段。\n')
text.notes=[{id:10,body:'请画一张图',start:0,quote:'请在这里补图。'}];text.next=11
await replay(text,text.raw.replace('另一段。',first+'\n\n另一段。'),'', [10])
let rejected=false
try{await replay(base,base.raw.replace(six,'![图 6](unavailable.png)'),'', [10])}
catch(e){rejected=String(e).includes('新图片无法')}
check(rejected,'missing image accepted')
// Moving the replacement beyond a diff hunk needs explicit matching evidence.
const moved=base.raw.replace(one,'更新后的简介。')+'\n\n'+first+'\n'
const checkMove=async(report,expected)=>{
 const req=request(base,[11])
 const result=await fileChanges(moved,req,req.target,new Set(),report)
 check(pending(result.next)===expected,'moved figure '+report)
}
await checkMove('已完成','10,11')
await checkMove('[批注 #11](vector.svg)','10')
await checkMove('[批注 #11](missing.png)','10,11')
await checkMove('[批注 #10](vector.svg)','10,11')
await checkMove('[批注 #11](vector.svg) [批注 #11](other.png)','10,11')
await checkMove('`[批注 #11](vector.svg)`','10,11')
// A figure may be the starting point for a request, not what must be replaced.
// Retain 1a, add a new result as 1b, and replace an unrelated figure in the same batch.
const supplement=startDocument('extra.md',['## 结果',one,'**图 1** 一步预测。','中间段落。',six].join('\n\n'))
const extraBody='补充一下多步预测结果'
supplement.notes=[{id:1,quote:one,body:extraBody},{id:2,quote:six,body:'重绘图 6'}]
 .map(n=>({...n,start:supplement.raw.indexOf(n.quote)}))
supplement.next=3
const additional='![另一组结果](vector.svg)'
const supplemented=supplement.raw.replace('图 1**','图 1a**').replace('中间段落。',additional+'\n\n**图 1b** 连续预测。\n\n中间段落。').replace(six,last)
const addedLink='- [批注 #1](vector.svg) 补充多步预测轨迹。'
const extraReport=addedLink+'\n- [批注 #2](shuffle_2x4.png) 更新图 6。'
async function checkExtra(report,expect,raw=supplemented,change={},ids=[1,2]){
 const base=structuredClone(supplement)
 Object.assign(base.notes[0],change)
 doc=structuredClone(base)
 const req=request(base,ids)
 req.directory='/work/docs';req.projectRoot='/work'
 const result=await fileChanges(raw,req,req.target,new Set(),report)
 const merged=mergeReply(req,result)
 for(const state of [result.next,merged.next]){
  check(validate(state)&&state.raw===raw,'supplement altered contents')
  check(pending(state)===expect,'supplement '+JSON.stringify([report,change,ids,raw.length])+' expected '+expect+' got '+pending(state))
 }
 if(!expect){
  const pic=imageEntries(raw).find(p=>p.path==='vector.svg')
  let delta=0
  check(merged.edits.some(e=>{
   const a=e.a+delta
   delta+=e.value.length-e.old.length
   return a<pic.b&&a+e.value.length>pic.a&&e.body.includes(base.notes[0].body)
  }),'supplement credited to the wrong edit')
 }
}
await checkExtra(extraReport,'')
await checkExtra(extraReport,'',supplement.raw.replace(six,additional+'\n\n'+last))
await checkExtra('补图 [批注 #1](vector.svg)','',undefined,{body:'预测窗口再长一点会怎样？'})
await checkExtra('**补图** [批注 #1](vector.svg)','',undefined,{body:'长期预测呢？'})
await checkExtra('补图 [批注 #1](vector.svg)','',undefined,{body:'不要替换原图，另加一张长期预测图'})
await checkExtra(addedLink,'',undefined,{body:'在图下方补一张长期预测图'})
await checkExtra('换图 [批注 #1](vector.svg)','1')
await checkExtra('补图 [批注 #1](vector.svg)','1',supplement.raw.replace(one,additional).replace(six,last))
await checkExtra('换图 [批注 #1](vector.svg)','',supplement.raw.replace(one,additional).replace(six,last))
await checkExtra('补图 [批注 #1](vector.svg)\n换图 [批注 #1](vector.svg)','1')
await checkExtra('原图未改，补图 [批注 #1](vector.svg)','')
await checkExtra('[批注 #1](docs/vector.svg)','',undefined,{body:'另加一张对照图'})
await checkExtra('[批注 #1](/work/docs/vector.svg)','',supplemented,{body:'增加验证集结果'})
await checkExtra('五条批注均已处理。','1')
await checkExtra('已完成','1',supplemented.replace(one,'![图 1a](brain.png)'))
await checkExtra(addedLink.replace('#1','#10'),'1')
await checkExtra(addedLink.replace('vector.svg','brain.png'),'1')
await checkExtra(addedLink.replace('vector.svg','missing.png'),'1')
await checkExtra(addedLink+'\n[批注 #1](shuffle_2x4.png)','1')
await checkExtra(addedLink,'1',additional+'\n\n'+supplemented)
await checkExtra(addedLink,'1',undefined,{},[2])
await checkExtra(addedLink+'\n批注 #1 未完成。','1')
await checkExtra('[批注 #1](vector.svg) 暂未完成。','1')
await checkExtra('未完成：[批注 #1](vector.svg)','1')
await checkExtra('补图 [批注 #1](vector.svg)','1',undefined,{body:'修改原图的横轴说明'})
await checkExtra('补图 [批注 #1](vector.svg)','1',undefined,{body:'在原图中补充多步预测曲线'})
await checkExtra('补图 [批注 #1](vector.svg)','1',undefined,{body:'只补充图注，不画新图'})
await checkExtra('补图 [批注 #1](vector.svg)','1',undefined,{body:'不用补图，只要一句解释。'})
await checkExtra(addedLink,'1',undefined,{body:'重新绘制原图，替换掉曲线'})
await checkExtra(addedLink,'1',undefined,{body:'在原图中补充多步预测曲线'})
await checkExtra(addedLink,'1',undefined,{body:'在图注补充多步预测结果'})
await checkExtra(addedLink,'1',undefined,{region:{path:'brain.png',x:.1,y:.2,w:.4,h:.3}})
await checkExtra(extraReport.replace('vector.svg','shuffle_2x4.png'),'1')
await checkExtra('[批注 #1](shuffle_2x4.png)','1')
await checkExtra(addedLink,'1',supplement.raw.replace(six,last))
// A five-note batch inserts paragraphs where an image used to be, moves its
// replacement, and explains a second figure without changing that figure.
check(mac.directory===sample.directory&&mac.directory?.startsWith('/'),'native document directory')
const mixedRaw=['说明一','说明二',one,'不动的分隔段',six,'另一段', '![图 9](old.png)'].join('\n\n')
const mixed=startDocument('mixed.md',mixedRaw)
mixed.notes=[
 {id:12,quote:six,body:'在正文中把紫色的箭头说清楚'},
 {id:14,quote:'![图 9](old.png)',body:'给图补上表格'},
 {id:15,quote:one,body:'去掉图中 C 面板',region:{path:'brain.png',x:.1,y:.5,w:.8,h:.45}},
 {id:16,quote:'说明一',body:'精简开头'},
 {id:17,quote:'说明二',body:'补上结论'}
].map(n=>({...n,start:mixedRaw.indexOf(n.quote)}))
mixed.next=18
const quote='紫色箭头表示共同波动'
const movedRaw=mixedRaw.replace('说明一','简述').replace('说明二','结论').replace(one,'新增的无关段落。')
 .replace(six,first+'\n\n'+six).replace('old.png','shuffle_2x4.png')
const mixedRawAfter=movedRaw.replace('另一段','另一段\n\n#### 图中符号\n\n'+quote+'。')
const link='- [批注 #15](docs/vector.svg) 删除了面板。'
const description='- **#12** 在图 6 下方补充紫色箭头的含义。'
const receipt='批注 #12 改文「'+quote+'」'
const selected=[12,14,15,16,17]
async function matchMixed(raw,report,expect,ids=selected){
 doc=structuredClone(mixed)
 const r=request(mixed,ids)
 r.projectRoot='/work';r.directory='/work/docs'
 const result=await fileChanges(raw,r,r.target,new Set(),report)
 const merged=mergeReply(r,result)
 for(const state of [result.next,merged.next]){
  check(validate(state)&&state.raw===raw,'merge or validation')
  check(pending(state)===expect,'mixed '+report+' expected '+expect+' got '+pending(state))
  const remaining=state.notes.find(n=>n.id===15)
  if(remaining)check(remaining.detached&&remaining.quote===one&&remaining.region.path==='brain.png','region attached to prose')
 }
 return merged
}
const allSolved=await matchMixed(mixedRawAfter,link+'\n'+description,'')
check(allSolved.edits.some(e=>e.value.includes(quote)&&e.body.includes('箭头')),'missing prose credit')
check(allSolved.edits.some(e=>e.value.includes('vector.svg')&&e.body.includes('面板')),'missing figure credit')
await matchMixed(mixedRawAfter,link+'\n'+receipt,'')
await matchMixed(mixedRawAfter,'[批注 #15](/work/docs/vector.svg)\n'+receipt,'')
await matchMixed(mixedRawAfter,'[批注 #15](./vector.svg)\n'+receipt,'')
await matchMixed(mixedRawAfter,link+'\n'+receipt,'12,15',[14,16,17])
await matchMixed(mixedRawAfter,link+'\n'+receipt,'15',[12,14,16,17])
await matchMixed(mixedRawAfter,'[批注 #15](other/vector.svg)\n'+receipt,'15')
await matchMixed(mixedRawAfter,link+'\n批注 #12 未完成，无法读取参考图。','12')
await matchMixed(mixedRawAfter,link+'\n'+description.replace('图 6','图 1'),'12')
await matchMixed(mixedRawAfter,link+'\n'+receipt.replace('#12','#120'),'12')
await matchMixed(mixedRawAfter,link+'\n`'+receipt+'`','12')
await matchMixed(mixedRawAfter,link+'\n'+receipt+'\n批注 #12 改文「与原文不符」','12')
await matchMixed(movedRaw,link+'\n'+receipt,'12')
await matchMixed(movedRaw,link+'\n'+description,'12')
await matchMixed(movedRaw+'\n\n'+quote,link+'\n'+receipt,'12')
await matchMixed(movedRaw.replace('另一段','其他无关文字'),link+'\n'+description,'12')
await matchMixed(mixedRawAfter,'已完成','12,15')
const double=reportedChanges('[批注 #15](docs/vector.svg)',[{path:'vector.svg'},{path:'docs/vector.svg'}],{directory:'/work/docs',projectRoot:'/work'})
check(!double.paths.get(15),'ambiguous path treated as unique')
const encoded=reportedChanges('[批注 #15](docs/%E5%9B%BE%201.svg)',[{path:'%E5%9B%BE%201.svg'}],{directory:'/work/docs',projectRoot:'/work'})
check(encoded.paths.get(15)==='%E5%9B%BE%201.svg','encoded name')
const caption=startDocument('caption.md',six+'\n\n原说明。')
caption.next=13
caption.notes=[{id:12,start:0,quote:six,body:'在正文中添加图注，解释紫色箭头'}]
check(!figureIntent(caption.notes[0].body),'a caption should not require a new image')
const capReq=request(caption,[12])
const capRev=caption.raw.replace(six,last)
const capOnly=await fileChanges(capRev,capReq,capReq.target,new Set(),receipt)
check(pending(capOnly.next)==='12','a changed file cannot satisfy a prose request')
const capBoth=await fileChanges(capRev+'\n\n'+quote,capReq,capReq.target,new Set(),receipt)
check(!capBoth.next.notes.length,'prose plus image change')
const inPlaceOnly=await fileChanges(caption.raw+'\n\n其他文字',capReq,capReq.target,new Set(['shuffle.png']),receipt)
check(pending(inPlaceOnly.next)==='12','an in-place update cannot satisfy a prose request')
// The same ID can have a picture link AND a verbatim receipt. A link
// label must not override a quotation, even after an intervening approval.
const both=structuredClone(caption)
both.notes[0].body='这张图比第一张多了什么信息？'
const bothReq=request(both,[12])
const twoReceipts='- [批注 #12](shuffle.png) 保留原图，补充信息。\n\n'+receipt
const pair=await fileChanges(both.raw+'\n\n'+quote,bothReq,bothReq.target,new Set(),twoReceipts)
check(!pair.next.notes.length,'link shadowed its own verified quotation')
const prose=startDocument('prose.md','开头。\n\n中间。\n\n本文讨论双侧分解。')
prose.next=13
prose.notes=[{id:12,start:prose.raw.indexOf('本文'),quote:'本文讨论双侧分解。',body:'把新发现移到前面。'}]
const proseReq=request(prose,[12])
for(const [prefix,report,expected] of [[quote,receipt,''],[quote,receipt.replace('#12','#120'),'12'],[quote+' '+quote,receipt,'12'],['![紫色箭头表示共同波动](vector.svg)',receipt,'12'],[quote,'已完成','12']]){
 const movedText=await fileChanges(prefix+'\n\n'+prose.raw,proseReq,proseReq.target,new Set(),report)
 check(pending(movedText.next)===expected,'displaced prose receipt '+report)
}
const withExtra=request(mixed,selected)
doc=structuredClone(mixed)
doc.notes.push({...mixed.notes[0],id:18,body:'处理中追加的意见'})
doc.next++
const concurrent=mergeReply(withExtra,allSolved)
check(pending(concurrent.next)==='18','new note removed')

// Regression for recurring unresolved notes: heading notes, >160 char quotes,
// summary + quote on the same ID, stripped Markdown, description fallback, and resolve button.
const secRaw='## 1 方法\n\n### 1.2 组内协同占比与组内冗余占比\n\n固定输入分布与传播时长。\n\n公式推导见附录。\n\n### 1.3 筛选规则\n\n按阈值筛选。\n'
const secDoc=startDocument('sec.md',secRaw)
secDoc.next=28
secDoc.notes=[{id:27,start:secRaw.indexOf('1.2 组内协同占比与组内冗余占比'),quote:'1.2 组内协同占比与组内冗余占比',body:'这样的定义局限于二叉树吗，还是对于multi-way一样适用？'}]
const longAdded='**上述定义并不局限于二叉树，对任意多叉树（multi-way tree）同样适用。** 式（1）与式（2）中的组内量（$\\Xi(S)$ 或 $\\Psi_M(J)$）和边界量（$\\xi(S,\\bar S)$ 或 $\\psi_M(J,\\bar J)$）都只取决于所考察的子集及其全脑补集（$\\bar S$ 或 $\\bar J$），不依赖具体的树拓扑。'
const secAfter=secRaw.replace('公式推导见附录。','公式推导见附录。\n\n'+longAdded)
const longQuote=longAdded.slice(0,163)
check(longQuote.length===163,'long quote fixture')
const secReq=request(secDoc,[27])
const rLong=await fileChanges(secAfter,secReq,secReq.target,new Set(),'批注 #27 改文「'+longQuote+'」')
check(pending(rLong.next)===''&&rLong.edits.some(e=>e.body.includes('二叉树')),'163-char receipt failed')
const rSummaryPlusQuote=await fileChanges(secAfter,secReq,secReq.target,new Set(),'- **批注 #27**：已在 1.2 节补充说明。\n\n批注 #27 改文「'+longQuote+'」')
check(pending(rSummaryPlusQuote.next)==='','summary clobbered verbatim quote')
const rPlainBold=await fileChanges(secAfter,secReq,secReq.target,new Set(),'批注 #27 改文“上述定义并不局限于二叉树，对任意多叉树（multi-way tree）同样适用。”')
check(pending(rPlainBold.next)==='','stripped bold or curly quote failed')
const rHeadingNoReceipt=await fileChanges(secAfter,secReq,secReq.target,new Set(),'')
check(pending(rHeadingNoReceipt.next)===''&&rHeadingNoReceipt.edits.some(e=>e.body.includes('二叉树')),'heading section fallback failed')
const rHeadingIncomplete=await fileChanges(secAfter,secReq,secReq.target,new Set(),'批注 #27 未完成，需进一步确认。')
check(pending(rHeadingIncomplete.next)==='27','incomplete receipt bypassed')
const secOutside=secRaw.replace('按阈值筛选。','按阈值筛选。这里顺带补了一句无关说明。')
const rOutside=await fileChanges(secOutside,secReq,secReq.target,new Set(),'')
check(pending(rOutside.next)==='27','edit outside heading section resolved heading note')
const paraDoc=startDocument('para.md',secRaw)
paraDoc.next=28
paraDoc.notes=[{id:27,start:secRaw.indexOf('固定输入分布'),quote:'固定输入分布与传播时长。',body:'这样的定义局限于二叉树吗，还是对于multi-way一样适用？'}]
const paraReq=request(paraDoc,[27])
const rDesc=await fileChanges(secAfter,paraReq,paraReq.target,new Set(),'- 批注 #27：已在 1.2 节末尾补充二叉树与 multi-way 多叉树适用说明。')
check(pending(rDesc.next)==='','description topic fallback failed')
const rDescNoMention=await fileChanges(secAfter,paraReq,paraReq.target,new Set(),'已完成')
check(pending(rDescNoMention.next)==='27','generic report resolved displaced paragraph note')
doc=structuredClone(secDoc);renderDoc();renderPanel()
check(!!$('.resolveMini[data-resolve="27"]'),'resolve button in talk queue')
$('.resolveMini[data-resolve="27"]').click()
check(!doc.notes.length&&doc.raw===secRaw,'one-click resolve note')
nativeReceive(sample)

// Simulate a file-only update with a genuine post-write hash from the native bridge.
const inPlace=make()
inPlace.raw=inPlace.raw.replace(six,last)
inPlace.notes[0].quote=last
doc=structuredClone(inPlace)
const req=request(inPlace)
req.legacy=true
req.beforeHashes={}
await applyReply(req,{revised:inPlace.raw})
check(pending(doc)==='10,11','missing baseline treated as file change')
req.beforeHashes=await bridge('imageHash',{paths:['shuffle_2x4.png']})
check(!!req.beforeHashes['shuffle_2x4.png'],'native hash unavailable')
await applyReply(req,{revised:inPlace.raw})
check(pending(doc)==='10,11','unchanged file dismissed')
req.beforeHashes['shuffle_2x4.png']='old-hash'
await applyReply(req,{revised:inPlace.raw,text:'补图 [批注 #10](vector.svg)'})
check(pending(doc)==='10,11','a changed image does not verify a missing companion')
await applyReply(req,{revised:inPlace.raw,text:'[批注 #10](shuffle_2x4.png) 未完成。'})
check(pending(doc)==='10,11','negative receipt ignored for image-only changes')
await applyReply(req,{revised:inPlace.raw})
check(pending(doc)==='11'&&doc.raw===inPlace.raw,'whole-image in-place change')
nativeReceive(sample)
return 'Image batches passed: full & partial, cropped diff, region, unrelated, unselected, duplicates, CRLF, insertion, missing file, original plus companion figure, conflicting and incomplete reports, five-note mixed revisions, path aliases, caption evidence, anchor protection, in-place updates'
