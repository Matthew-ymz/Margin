nativeReceive(sample)
if(!mac.available||doc.chat.length||doc.raw!==demoText||mac.model!==0)throw Error('not a fresh sample')
const r=document.createRange();r.selectNodeContents($('mark[data-id="2"]'))
getSelection().addRange(r);seeSelection();$('#quote').click()
if(ref!==seeds[1][0])throw Error('quote missing')
$('#prompt').value='用一两句话指出所引句子忽略了什么，举个例子。'
if(!prepare('question').text.includes(ref))throw Error('scope')
$('#prompt').dispatchEvent(new Event('input'));$('#send').click()
while(mac.inflight)await new Promise(resolve=>setTimeout(resolve,150))
if(mac.error)throw Error(mac.error)
if(doc.raw!==demoText||!mac.lastRun||doc.chat.length!==2||!$('.rich p'))throw Error('chat failed')
const record={stats:mac.lastRun,answer:doc.chat[1].text}
$('#toast').hidden=true
return JSON.stringify(record)
