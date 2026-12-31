// Run under the offline WebKit host. The outcome must be independent of
// note language, anchor type, delivery location and the text of a chat reply.
nativeReceive(sample)
while(mac.lookup)await new Promise(r=>setTimeout(r,25))
const check=(ok,why)=>{if(!ok)throw Error(why)}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const pic='![原图](vector.svg)',title='## 结果',keep='无关段落保持不变。'
const raw=['# 试验记录',title,'这里有 $x^2$，也有一个[引用](note.md)。',pic,'先前讨论。',keep,'## 附录','旧记录将删除。'].join('\n\n')+'\n'
function make(notes,content=raw){
 const base=startDocument(sample.name,content)
 base.notes=notes.map(([quote,body,extra],i)=>({id:i+1,start:content.indexOf(quote),quote,body,...extra}))
 base.next=base.notes.length+1
 check(validate(base),'invalid fixture')
 return base
}
function request(base,ids=base.notes.map(n=>n.id)){
 const target=new Set(ids),pictures=imageEntries(base.raw),batchID=freshID()
 return {key:mac.key,workspace:'fixture',thread:mac.thread,provider:1,raw:base.raw,base,mode:'batch',batchID,nonce:batchID,
  question:'',version:stamp(base),selected:target,target,count:ids.length,pictures,imagePaths:noteImagePaths(base.notes,pictures),
  directory:mac.directory,projectRoot:mac.directory}
}
const answer=(req,revised,items,override={})=>({text:'无关的聊天总结。',revised,resultSheet:JSON.stringify({schema:1,batch:req.batchID,version:req.version,items,...override})})
const row=(id,evidence,status='done')=>({id,evidence,status})
const ids=xs=>xs.map(x=>x.id).sort((a,b)=>a-b).join(',')
const matrix=[
 [raw+'| 样本 | 比例 |\n|---|---|\n| A | 93% |\n','| A | 93% |'],
 ['> [!NOTE]\n> 新的对照组\n\n'+raw,'新的对照组'],
 [raw+'$$E=mc^2$$\n','E=mc^2'],
 [raw+'[^x]: 完整出处\n','[^x]: 完整出处'],
 [raw.replace('旧记录将删除。',''),'旧记录将删除。'],
 [raw.replace('先前讨论。','')+'\n先前讨论。\n','先前讨论。'],
 [raw.replace('旧记录将删除。','新增的 🛰️ 与 **强调**。'),'🛰️ 与 **强调**'],
 [raw+'~~~custom\nAN_UNSEEN_FORMAT()\n~~~\n','AN_UNSEEN_FORMAT()']
]
let count=0
for(const anchor of [title,'$x^2$','[引用](note.md)',pic,'先前讨论。']){
 for(const body of ['该怎么理解？','Δσ, ϵ?', '何が変わりますか','更多结果']){
  for(const [revised,evidence] of matrix){
   const base=make([[anchor,body]]),req=request(base)
   doc=structuredClone(base)
   const res=answer(req,revised,[row(1,evidence)])
   res.text=count%2?'批注 #1 未完成。':''
   const result=mergeReply(req,await projectReview(req,res,new Set()))
   check(!result.next.notes.length&&result.next.raw===revised&&result.batch.items[0].status==='done','independence '+[anchor,body,evidence])
   check(result.next.log.some(e=>e.body===body),'missing credit '+evidence)
   count++
  }
 }
}
const mixed=make([[pic,'补充跨窗口的结果'],['$x^2$','增加误差比较'],['先前讨论。','等原始数据'],[title,'另一个方案'],[keep,'本轮未选择']])
const table='| 窗口 | 误差 |\n|---|---|\n| 32 | 0.45 |'
const revised=raw.replace('先前讨论。','另一处改动。')+'\n'+table+'\n'
const req=request(mixed,[1,2,3,4])
const act=answer(req,revised,[row(1,table),row(2,'| 32 | 0.45 |'),row(3,'缺少原始观测。','open'),row(4,keep),row(5,table),row(10001,table)])
act.text='五条均已完成。'
for(const [label,mutate] of [
 ['missing',r=>delete r.resultSheet],['bad JSON',r=>r.resultSheet='{'],['batch',r=>r.resultSheet=answer(req,revised,[row(1,table)],{batch:'other'}).resultSheet],
 ['version',r=>r.resultSheet=answer(req,revised,[row(1,table)],{version:'earlier'}).resultSheet],
 ['duplicate',r=>r.resultSheet=answer(req,revised,[row(1,table),row(1,'stop','open')]).resultSheet],
 ['schema',r=>r.resultSheet=answer(req,revised,[row(1,table)],{schema:2}).resultSheet],
 ['numeric string',r=>r.resultSheet=answer(req,revised,[row('1',table)]).resultSheet],
 ['omitted',r=>r.resultSheet=answer(req,revised,[]).resultSheet]
]){
 const bad=structuredClone(act);mutate(bad)
 const result=await projectReview(req,bad,new Set())
 check(result.rows.size===4&&[...result.rows.values()].every(r=>r.status==='check'),'unsafe fallback '+label)
}
const crlf=make([[pic,'任意请求']],raw.replaceAll('\n','\r\n')),rCR=request(crlf)
doc=structuredClone(crlf)
const cr=mergeReply(rCR,await projectReview(rCR,answer(rCR,revised,[row(1,table)]),new Set()))
check(!cr.next.notes.length&&cr.next.raw===revised.replaceAll('\n','\r\n'),'LF -> CRLF')
// A local replacement and an assistant edit share a single commit; the
// assistant cannot use the user's replacement to substantiate its own row.
const withManual=make([[pic,'补充其他结果'],[keep,'手写',{after:'手写的新内容。',source:'手工改文'}]])
const mixedReq=request(withManual,[1])
mixedReq.selected=new Set([1,2])
doc=structuredClone(withManual)
const input=answer(mixedReq,revised,[row(1,table)])
const both=mergeReply(mixedReq,await projectReview(mixedReq,input,new Set()))
check(both.next.raw===revised.replace(keep,'手写的新内容。')&&!both.next.notes.length&&both.batch.items.length===2,'missed manual change')
check(both.edits.some(e=>e.body==='手写'&&e.source==='手工改文'),'manual credit')
const wrong=mergeReply(mixedReq,await projectReview(mixedReq,answer(mixedReq,revised,[row(1,'手写的新内容。')]),new Set()))
check(ids(checks(wrong.next))==='1','hand edit counted as assistant evidence')
let overlapRejected=false
try{await projectReview(mixedReq,answer(mixedReq,raw.replace(keep,'不同的编辑。'),[row(1,'不同的编辑。')]),new Set())}
catch(e){overlapRejected=issue(e).includes('手写改文')}
check(overlapRejected&&doc.notes.length===2,'manual conflict changed notes')
const changed=structuredClone(mixed)
changed.notes[0].body='用户已经改了要求。'
doc=changed
let result=mergeReply(req,await projectReview(req,act,new Set()))
check(result.next.notes.some(n=>n.id===1&&n.body==='用户已经改了要求。'&&!n.outcome),'changed note lost')
doc=structuredClone(mixed)
reanchor(doc,0,0,'本地前言。\n\n')
doc.rev++
doc.notes.push({id:doc.next++,start:0,quote:'本地前言。',body:'处理中追加'})
result=mergeReply(req,await projectReview(req,act,new Set()))
check(ids(ordered(result.next))==='3,5,6'&&ids(checks(result.next))==='4'&&result.next.raw.startsWith('本地前言。'),'simultaneous comment lost')
let conflict=false
doc=structuredClone(mixed)
reanchor(doc,raw.indexOf('先前讨论。'),raw.indexOf('先前讨论。')+5,'我的编辑。')
try{mergeReply(req,await projectReview(req,act,new Set()))}catch(e){conflict=issue(e).includes('同一处')}
check(conflict&&doc.notes.length===5&&!doc.batches,'conflicting write consumed notes')
// Standalone proposals bind outcomes to applied replacements. Missing or
// duplicate entries are not grounds to send a request for a second time.
doc=structuredClone(mixed);historyStack=[];mac.reports=[];mac.unread=[]
renderDoc();renderPanel()
check(await flushDocument(),'standalone fixture')
const solo={...request(mixed,[2,3,4,5]),workspace:''}
await applyReply(solo,{text:JSON.stringify({version:solo.version,changes:[
 {id:2,after:'y'}, {id:3,status:'open',why:'须提供样本。'}, {id:4,after:'错误'}, {id:4,status:'open'}
]})})
check(!noteBy(2)&&ids(ordered())==='1,3'&&ids(checks())==='4,5'&&doc.raw===raw.replace('$x^2$','y'),'standalone outcomes')
await undoBatch(historyStack.at(-1))
check(doc.notes.length===5&&!checks().length&&doc.raw===raw,'standalone undo')
const blocked={...request(mixed,[2]),workspace:''}
await applyReply(blocked,{text:JSON.stringify({version:blocked.version,changes:[{id:2,status:'open'}]})})
check(doc.raw===raw&&doc.rev===1&&noteBy(2).outcome.status==='open','standalone blocked')
await undoBatch(historyStack.at(-1))
showTab('talk')
// Exercise the real commit bridge, both UI decisions and the saved state.
doc=structuredClone(mixed);historyStack=[];mac.reports=[];mac.unread=[];draft='下轮聊天草稿'
renderDoc();renderPanel()
check(await flushDocument(),'save initial fixture')
await applyReply(req,act)
check(ids(ordered())==='3,5'&&ids(checks())==='4'&&doc.notes.length===3,'mixed state')
check(doc.log.some(e=>e.body.includes('跨窗口')&&e.body.includes('误差比较')),'shared witness')
check($('#count').textContent==='2'&&$('.checkNotice')&&$$('.queueitem').length===2&&!$('mark[data-id="4"]'),'mixed queue or marks')
check(!prepare('batch').text.includes('另一个方案')&&!prepare('batch').text.includes('跨窗口'),'resubmitted closed or review note')
check(doc.batches[0].items.length===4&&!doc.batches[0].items.some(r=>r.id===5),'unselected id entered result')
const saved=serialize()
nativeReceive({...sample,text:revised,state:saved})
while(mac.lookup)await wait(20)
check(draft==='下轮聊天草稿'&&mac.unread.length===2&&checks().length===1&&doc.rev===2,'restore')
const beforeReplay=serialize()
let repeated=false
try{await applyReply(req,act)}catch(e){repeated=issue(e).includes('已处理')}
check(repeated&&serialize()===beforeReplay,'duplicate turn changed state')
$('.checkNotice').click()
check(tab==='notes'&&$('[data-return="4"]')&&!$('[data-pick="4"]')&&$('#pickedCount').textContent==='已选 2 / 2','review mixed into selection')
$('#pickAll').click()
check(selectedPending().length===0,'uncheck')
$('[data-return="4"]').click()
check(ids(selectedPending())==='4'&&!checks().length&&$('mark[data-id="4"]'),'return to pending')
nativeReceive({...sample,text:revised,state:saved})
while(mac.lookup)await wait(20)
$('.checkNotice').click();$('[data-resolve="4"]').click()
check(!noteBy(4)&&doc.batches[0].items.find(x=>x.id===4).status==='done'&&doc.raw===revised,'manual confirmation')
showTab('review')
check($$('[data-outcome="done"]').length===3&&$$('[data-outcome="open"]').length===1,'review history')
const jumps=$$('[data-batch-jump]')
check(jumps.length===2&&jumps[0].dataset.batchJump===jumps[1].dataset.batchJump,'shared change identity')
jumps[1].click()
check(mac.currentMark===jumps[0].dataset.batchJump,'jump to verified edit')
confirmEdits(mac.currentMark)
check(!$('.batchEntry [data-batch-jump]')&&ids(ordered())==='3,5','confirmation changed decisions or retained stale links')
await undoBatch(historyStack.at(-1))
check(doc.raw===raw&&ids(ordered())==='1,2,3,4,5'&&!doc.batches&&!mac.reports.length&&draft==='下轮聊天草稿','undo after check')
showTab('talk');await applyReply(req,act)
showTab('notes')
check(!mac.error&&await checkpoint(),'final checkpoint')
$('#toast').hidden=true
return 'PASS '+count+' combinations, shared edits, partial responses, unknown ids, malformed sheets, replays, CRLF, concurrent changes, review UI, reload and undo'
