nativeReceive(sample)
if(!mac.available||doc.chat.length||pendingNotes().length!==3||doc.raw!==demoText||mac.model!==0)throw Error('not a fresh sample')
if(!prepare('batch').text.includes(seeds[1][0]))throw Error('no payload')
$('#batch').click()
const req=mac.inflight
if(!req||dialog.open)throw Error('submit')
while(mac.inflight)await new Promise(resolve=>setTimeout(resolve,150))
if(mac.error)throw Error(mac.error)
if(!mac.lastRun||doc.notes.length||doc.raw===demoText||tab==='review'||doc.rev!==2)throw Error('batch failed')
const record={stats:mac.lastRun,steps:req.steps,edits:doc.log}
await undo()
if(doc.rev!==1||doc.raw!==demoText||doc.notes.length!==3||!validate(doc))throw Error('undo')
$('#toast').hidden=true
return JSON.stringify(record)
