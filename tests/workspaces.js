// Run against the local fixture in tests/jobs.sh. No provider calls.
nativeReceive(sample)
while(mac.lookup)await new Promise(r=>setTimeout(r,30))
const check=(v,m)=>{if(!v)throw Error(m)}
const saved=mac.project,prev=mac.thread
const one={...saved,project:'p',name:'研究 / 仓库',path:'/a/child',workspacePath:'/a/parent',member:true,branch:'main',selector:'first'}
resetSession({thread:prev,linked:{'0':'legacy'}})
applyProject(one)
check(activeProject()&&projectLabel().includes('研究 / 仓库'),'member')
nativeSettings()
check(!$('.linkId')&&$('.projectInfo').textContent.includes('/a/parent'),'stale session displayed')
$('#ok').click()
mac.linked[linkKey('first',sessionKey())]='sid'
nativeSettings()
check($('.linkId')?.textContent.includes('sid'),'current session missing')
$('#ok').click()
pickConfig('gemini-4-neon','high')
applyProject({...one,selector:'second'})
check(activeProject()?.selector==='second'&&selectedModel().model==='gemini-4-neon','reimport')
nativeSettings()
check(!$('.linkId'),'reused session')
$('#ok').click()
applyProject({unmanaged:true})
check(!connected()&&!activeProject()&&needsProject(),'lost workspace')
draft='保留问题'
nativeSend()
check(dialog.open&&!mac.jobs.size&&draft==='保留问题','silent downgrade')
$('#closeD').click()
doc.notes=[{id:1,quote:'待改原文',start:doc.raw.indexOf('待改原文'),body:'修改示例'}]
check(selectedPending().length===1,'no annotation in fixture')
batchButton()
check(dialog.open&&!mac.jobs.size,'sent annotations without a project')
$('#localOnly').click();$('#ok').click()
check(mac.isolated&&!activeProject()&&connected(),'explicit standalone')
applyProject(one)
check(!activeProject(),'overrode explicit standalone')
mac.isolated=false
applyProject({...one,workspacePath:'/different'})
check(needsProject(),'changed host root')
resetSession({})
applyProject({...one,confirm:true})
check(needsProject()&&!connected(),'remote-only match')
applyProject({error:'断开'})
check(needsProject()&&!connected(),'disconnected')
applyProject({unmanaged:true})
check(!needsProject()&&!activeProject(),'ordinary document')
return 'Member, reimport, stale links, lost workspace, questions, batches and explicit standalone passed'
