nativeReceive(sample)
if(!doc.sample||pendingNotes().length!==3||!mac.available)throw Error('not initialized')
const thread=mac.thread
doc.chat=[{from:-1,text:'probe2026'},{from:0,text:'reply1'},{from:1,text:'reply2'},{from:2,text:'reply3'}]
renderPanel()
for (const i of [1,2,0]){
 $('#engine').click();$(`[data-index="${i}"]`).click()
 if(who!==i||mac.thread!==thread)throw Error('engine')
 const t=prepare('question').text
 for(const m of doc.chat)if(!t.includes(m.text))throw Error('handover')
 if(!t.includes(doc.raw)||!t.includes(doc.pins[0]))throw Error('offline context')
}
$('#offline').click()
if(doc.chat.length||mac.thread===thread||doc.notes.length!==3||prepare('question').text.includes('probe2026'))throw Error('new conversation')
$('#archives').click();$('[data-prior="0"]').click()
if(doc.chat.length!==4||mac.thread!==thread)throw Error('restore conversation')
const version=stamp(), req={version,provider:0},targets=new Set([1,2,3])
const changes=doc.notes.map(n=>({id:n.id,before:n.quote,after:'短句。',why:'说明'}))
const test=()=>parseBatch(JSON.stringify({version,changes}),req,targets)
doc.pins.push('temporary')
let stale=false
try{test()}catch{stale=true}
if(!stale||chosen.size)throw Error('stale')
doc.pins.pop()
if(test().size!==3)throw Error('local check')
changes[1].before='错误的原文'
const result=test()
if(result.size!==2)throw Error('skip wrong before')
await finishBatch(result,version)
if(doc.rev!==2||doc.notes.length!==1||tab==='review'||dialog.open)throw Error('partial auto application')
await undo()
if(doc.raw!==demoText||doc.notes.length!==3)throw Error('partial undo')
nativeReceive(sample)
$('#toast').hidden=true
return 'Handover, new session, restore, stale, partial auto-apply and undo OK'
