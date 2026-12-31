// The native ticket and the Markdown sibling survive stops, disconnects and
// renderer restarts. Only an explicit recovery checks an interrupted request.
function matchesRecovery(item){
 return item.version===stamp(doc,!item.batchID&&!item.chat)
}
async function refreshRecoveries(){
 const key=mac.key
 try{
  const rows=mac.writable?await bridge('recoveryList'):[]
  if(key!==mac.key)return
  mac.recoveries=rows
  const bar=$('#recoveryBar')
  bar.hidden=!rows.length
  bar.innerHTML='<span>有 '+rows.length+' 份工作稿尚未确认写回</span><span class="space"></span><button>检查工作稿</button>'
  bar.querySelector('button').onclick=()=>reviewRecovery()
 }catch(e){if(key===mac.key)toast(issue(e))}
}
function reviewRecovery(retry=false){
 if(mac.recovering||mac.batch||mac.committing||mac.syncing)return toast('请等待当前操作结束。')
 if(sourceMode)commitSource(true)
 const rows=mac.recoveries||[]
 if(!rows.length)return
 const listing=rows.map((item,i)=>{
  const matches=item.thread===mac.thread&&item.workspace===activeProject()?.selector&&matchesRecovery(item)
  const hint=matches?'检查原请求是否已完成，核对通过后写回并保留撤销记录。':'原会话、项目或文稿版本与当前不一致。请切回原会话，或打开文件位置对照。'
  return '<div class="projectInfo"><strong>'+esc(new Date(item.time).toLocaleString())+' · '+(item.chat?'聊天改稿':item.targets.length+' 条批注')+'</strong><p>'+esc(item.name)+'</p><p>'+hint+'</p>'+
    '<div class="row"><button data-reveal-revision="'+i+'">在访达中显示</button><span class="space"></span>'+
    '<button class="primary" data-restore-revision="'+i+'" '+(matches?'':'disabled')+'>核对并写回</button></div></div>'
 }).join('')
 modal('恢复工作稿','<p>恢复只读取原任务结果，不会重复发送。未能确认完成时，原稿保持不变。</p>'+listing,
  (retry?'<button id="retryBatch">仍要重新提交</button>':'')+'<span class="space"></span><button id="ok">关闭</button>')
 $('#ok').onclick=()=>dialog.close()
 if(retry)$('#retryBatch').onclick=()=>{dialog.close();batchButton(true)}
 for(const b of $$('[data-reveal-revision]'))b.onclick=()=>bridge('recoveryReveal',{text:rows[+b.dataset.revealRevision].id}).catch(e=>toast(issue(e)))
 for(const b of $$('[data-restore-revision]'))b.onclick=()=>{
  dialog.close();recoverRevision(rows[+b.dataset.restoreRevision])
 }
}
async function acknowledgeRevision(id){
 if(!id)return
 if(!await checkpoint())throw Error('审阅记录未能保存，已保留工作稿。')
 await bridge('recoveryDone',{text:id})
}
async function recoverRevision(item){
 const provider=agents.indexOf(item.agent),key=mac.key
 if(mac.recovering||mac.jobs.size||termJob||mac.committing||mac.syncing||mac.remote||provider<0)return toast('请先完成当前操作并同步外部改动。')
 if(item.thread!==mac.thread||item.workspace!==activeProject()?.selector||!matchesRecovery(item))return toast('会话、工作区或文稿版本有变化，无法覆盖原文。')
 const base=structuredClone(doc)
 const target=new Set(item.targets),pictures=imageEntries(base.raw)
 const req={key,thread:mac.thread,workspace:item.workspace,provider,base,raw:base.raw,version:stamp(base),
  batchID:item.batchID,legacy:!item.chat&&!item.batchID,
  directory:mac.directory,projectRoot:activeProject().path,
  selected:new Set([...target,...(item.manual||[])]),target,pictures,count:target.size,nonce:freshID(),imagePaths:noteImagePaths(base.notes.filter(n=>target.has(n.id)),pictures)}
 mac.recovering=true
 $('#work').inert=true
 try{
  const res=await bridge('recoveryRead',{text:item.id,thread:req.thread,workspace:req.workspace,version:item.version,markdown:req.raw})
  if(mac.key!==key||mac.remote||stamp()!==req.version||mac.thread!==req.thread)throw Error('原稿或会话已变化，工作稿已保留。')
  req.question=res.question;req.beforeHashes=res.beforeHashes
  if(item.chat){
   req.editChat=true
   const change=await commitChatChanges(req,res)
   if(change||res.text)appendChatAnswer(req,res,change)
  }else await applyReply(req,res)
  mac.error=''
  await acknowledgeRevision(item.id)
  if(item.chat||req.legacy)toast(res.revised===req.raw?'已核对原任务，Markdown 正文未变。':'已恢复第 '+doc.rev+' 版。可在「改动」里查看。')
 }catch(e){mac.error=issue(e);toast(mac.error)}
 finally{
  mac.recovering=false;$('#work').inert=false
  if(mac.key===key){refreshSidebar();await checkpoint();await refreshRecoveries()}
 }
}
