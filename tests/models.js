nativeReceive(sample)
mac.project={name:'My Workspace',selector:'test',agents}
mac.isolated=false
for(const [i,agent] of agents.entries())modelCache.set(menuKey(i),{time:Date.now(),rows:includedModels[agent]})
function pick(i,id,level){
 $('#engine').click()
 $(`[data-index="${i}"]`).click()
 const sel=$('#chooseModel')
 sel.value=id;sel.dispatchEvent(new Event('change'))
 const b=$(`[data-level="${level}"]`)
 if(!b)throw Error('missing effort '+id+level)
 b.click()
 if(selectedModel().effort!==level||selectedModel().model!==id)throw Error('choice did not persist')
}
pick(0,'gemini-4-neon','high')
if(choiceLabel()!=='Gemini Neon · 高')throw Error('label')
pick(2,'hy4std','high')
const panelChoice=$('#chooseModel')
panelChoice.value='hy4.1-flash';panelChoice.dispatchEvent(new Event('change'))
if($$('[data-level]').length!==1||selectedModel().effort!=='')throw Error('invalid effort for new model')
pick(1,'gpt-6.3-astra','xhigh')
const sid=sessionKey()
if(sid!=='1|gpt-6.3-astra|xhigh')throw Error('incorrect session')
const saved=JSON.parse(serialize())
resetSession(saved);mac.project={name:"My Workspace",selector:"test",agents}
if(sessionKey()!==sid||selectedModel(0).effort!=='high')throw Error('cross provider save')
return sid
