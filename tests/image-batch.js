// Run with --fixture, tests/TestAssistant.swift and a scratch directory. No model calls.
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
// Simulate a file-only update with a genuine post-write hash from the native bridge.
const inPlace=make()
inPlace.raw=inPlace.raw.replace(six,last)
inPlace.notes[0].quote=last
doc=structuredClone(inPlace)
const req=request(inPlace)
req.beforeHashes={}
await applyReply(req,{revised:inPlace.raw})
check(pending(doc)==='10,11','missing baseline treated as file change')
req.beforeHashes=await bridge('imageHash',{paths:['shuffle_2x4.png']})
check(!!req.beforeHashes['shuffle_2x4.png'],'native hash unavailable')
await applyReply(req,{revised:inPlace.raw})
check(pending(doc)==='10,11','unchanged file dismissed')
req.beforeHashes['shuffle_2x4.png']='old-hash'
await applyReply(req,{revised:inPlace.raw})
check(pending(doc)==='11'&&doc.raw===inPlace.raw,'whole-image in-place change')
nativeReceive(sample)
return 'Image batches passed: full & partial, cropped diff, region, unrelated, unselected, duplicates, CRLF, insertion, missing file and in-place updates'
