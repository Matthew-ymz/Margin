// The app stores Margin conversations locally. Each conversation lazily creates
// one fresh Orca chat per provider, bound to the exact workspace and file.
const agents=['antigravity','codex','codebuddy']
const freshID=()=>crypto.randomUUID()
const needsProject=()=>!mac.isolated&&!!mac.lookupError
const activeProject=()=>mac.project?.selector&&!mac.isolated&&!needsProject()?mac.project:null
const projectLabel=()=>mac.lookup?'匹配项目中…':needsProject()?'项目待确认':activeProject()?'Orca · '+mac.project.name:'独立会话'
const linkKey=(selector,key)=>selector+'|'+key
const transport=()=>choiceLabel()
const providerName=(id=who)=>id===2?'WorkBuddy · CodeBuddy':names[id]
const connected=()=>!needsProject()&&(activeProject()?activeProject().agents.includes(agents[who]):!!mac.providers?.[who])
function resetSession(saved){
 mac.project=null;mac.lookup=false;mac.lookupError='';mac.isolated=!!saved?.isolated
 mac.binding=saved?.binding||null;mac.lookupID=0
 mac.thread=saved?.thread||freshID();mac.topic=saved?.topic||'';mac.error=saved?.error||''
 mac.threads=Array.isArray(saved?.threads)?saved.threads:[]
 mac.linked=saved?.linked||{};mac.choices=structuredClone(saved?.choices||{})
 who=[0,1,2].includes(saved?.who)?saved.who:0
 mac.model=Number.isInteger(saved?.model)&&modelNames[saved.model]?saved.model:0
}
function snapshotThread(){
 return {id:mac.thread,chat:doc.chat,who,model:mac.model,linked:mac.linked,choices:structuredClone(mac.choices),ref,draft,draftImages,draftFiles,draftSkills,topic:mac.topic,error:mac.error,isolated:mac.isolated}
}
function activateThread(id){
 if(mac.committing||mac.syncing)return
 const picked=mac.threads.find(t=>t.id===id)
 const old=snapshotThread()
 mac.threads=mac.threads.filter(t=>t.id!==id)
 if(mac.inflight||old.error||old.chat.length||old.ref||old.draft||old.draftFiles.length||old.draftSkills.length||chatHasImages(old.draftImages)||Object.keys(old.linked).length)mac.threads.unshift(old)
 mac.topic=picked?.topic||'';mac.thread=picked?.id||freshID();mac.linked=picked?.linked||{};mac.choices=structuredClone(picked?.choices||mac.choices);mac.done=''
 who=picked?.who??who;mac.model=picked?.model??mac.model
 mac.isolated=picked?.isolated??mac.isolated
 draft=picked?.draft||'';draftImages=picked?.draftImages||[];draftFiles=picked?.draftFiles||[];draftSkills=copiedSkills(picked?.draftSkills);ref=picked?.ref||'';doc.chat=picked?.chat||[];mac.error=picked?.error||''
 // Undoing an edit should never switch the active conversation.
 for(const item of historyStack)item.before.chat=doc.chat
 if(dialog.open)dialog.close()
 pop.hidden=true;showTab('talk');panel.scrollTop=panel.scrollHeight;$('#prompt').focus();checkpoint()
}
function sessionList(){
 const items=mac.threads.map((s,i)=>`<button data-prior="${i}">${avatar(s.who)}<span>${esc(clip(s.chat.find(m=>m.from===-1&&m.text)?.text||s.draft||s.topic||(s.draftFiles?.[0]?.name||s.chat.find(m=>m.files?.length)?.files[0]?.name||(s.draftImages?.length||s.chat.some(hasAttachments)?'图片消息':'未命名会话')),35))}</span><small class="threadState"></small>${icon('arrow')}</button>`).join('')
 modal('文档会话',`<div class="historyList">${items||'<p>还没有其他会话。</p>'}</div>`,`<button id="ok" class="primary">${icon('plus')}新会话</button>`)
 updateHistoryStatus()
 $('#ok').onclick=()=>activateThread()
 for(const b of $$('[data-prior]'))b.onclick=()=>activateThread(mac.threads[+b.dataset.prior].id)
}
// Remember the verified document and workspace roots, not a branch name.
// Never infer permission to switch to another checkout or to send full text.
function applyProject(p){
 const previous=mac.binding
 mac.project=p?.selector?p:null
 mac.lookupError=''
 if(!mac.project){
  const known=previous||[mac,...mac.threads].some(t=>Object.keys(t.linked||{}).length)
  if(known||!p?.unmanaged)mac.lookupError=p?.error||'上次使用的项目暂时无法定位。请在 Orca 中检查仓库后重新检测。'
  return
 }
 const next={project:p.project,path:p.path,workspacePath:p.workspacePath,member:!!p.member,confirm:!!p.confirm}
 // A reimport changes the selector. The same checkout can keep its model
 // preferences, but the old native chat must never be used in a new workspace.
 const changed=previous&&Object.keys(next).some(k=>previous[k]!==next[k])
 if(changed||p.confirm){
  mac.lookupError=changed?'文档所属工作区已改变，请核对下方路径。':'已匹配项目成员的 Git 远端。请确认本机路径，选择将用于这个仓库里的其他文档。'
 }else rememberProject()
}
function rememberProject(){
 const p=mac.project
 const old=mac.binding?.selector
 if(old&&old!==p.selector&&mac.binding.project===p.project&&mac.binding.path===p.path){
  for(const t of [mac,...mac.threads])for(const a of agents){
   const choice=t.choices?.[old+'|'+a]
   if(choice)t.choices[p.selector+'|'+a]??={...choice}
  }
 }
 mac.binding={project:p.project,path:p.path,workspacePath:p.workspacePath,member:!!p.member,confirm:!!p.confirm,selector:p.selector}
 mac.lookupError=''
}
async function lookupProject(){
 const key=mac.key,id=++mac.lookupID
 mac.lookup=true
 if(doc)renderPanel()
 let p
 try{p=await bridge('project')}catch(e){p={error:issue(e)||'无法连接 Orca，请重新检测。'}}
 if(mac.key!==key||mac.lookupID!==id)return
 const before=mac.binding
 applyProject(p)
 mac.lookup=false;renderPanel()
 if(before?.selector!==mac.binding?.selector)schedule()
}
function nativeSettings(){
 const p=mac.project
 const sid=activeProject()&&mac.linked[linkKey(p.selector,sessionKey())]
 modal('会话与项目',`<div class="projectInfo"><strong>${esc(p?.name||projectLabel())}</strong>
 ${p?.branch?`<p>文稿分支　${esc(p.branch)}</p>`:''}
 <p>${esc(p?.path||'当前文件未匹配本机 Orca 工作区。')}</p>
 ${p?.member?`<p>会话工作区　${esc(p.workspacePath)}</p><p>助手按绝对路径读取成员目录中的文稿，访问权限由 Orca 和助手决定。</p>`:''}</div>
 ${mac.lookupError?`<p role="alert">${esc(mac.lookupError)} 未经确认不会发送正文。</p>`:''}
 ${p?`<label class="line"><input type="checkbox" id="inOrca" ${!mac.isolated?'checked':''}>在此 Orca 工作区里新建和继续聊天</label>`:
 mac.lookupError||mac.isolated?`<label class="line"><input type="checkbox" id="localOnly" ${mac.isolated?'checked':''}>使用独立会话，将完整正文发送给本机助手</label>`:''}
 <p>${p?'每种助手、模型和推理强度组合各用一个项目会话。切换工作区后，历史消息仍保留在 Margin 中，不会自动转发。':'打开已加入 Orca 的项目中的 Markdown 即可使用项目会话。'}</p>
 <p>WorkBuddy 通过腾讯 CodeBuddy 接入，不导入 WorkBuddy 桌面聊天记录。</p>
 ${sid?`<div class="mono linkId">Orca · ${esc(sid)}</div>`:''}`,
 '<button id="refresh">重新检测</button><span class="space"></span><button class="primary" id="ok">'+(p&&mac.lookupError?'确认选择':'完成')+'</button>')
 $('#refresh').onclick=async()=>{
  const refresh=$('#refresh')
  refresh.disabled=true;$('#ok').disabled=true
  await detect().catch(()=>{});await lookupProject()
  if(dialog.open&&refresh.isConnected)nativeSettings()
 }
 $('#ok').onclick=async()=>{
  if($('#inOrca')){
   if($('#inOrca').checked&&p.confirm){
    const ok=$('#ok')
    ok.disabled=true;$('#refresh').disabled=true;$('#inOrca').disabled=true
    try{
     const verified=await bridge('confirmMember',{workspace:p.selector})
     if(!dialog.open||!ok.isConnected||p!==mac.project)return
     mac.project=verified
    }catch(e){
     ok.disabled=false;$('#refresh').disabled=false;$('#inOrca').disabled=false
     toast(issue(e));return
    }
   }
   mac.isolated=!$('#inOrca').checked
   if(!mac.isolated)rememberProject()
  }else if($('#localOnly'))mac.isolated=$('#localOnly').checked
  dialog.close();renderPanel();schedule()
 }
}
function contextOptions(){
 if(needsProject())return nativeSettings()
 const p=activeProject()
 const preview=prepare(pendingNotes().length&&!hasChatMaterial()?'batch':'question',draft)
 const refs=selectedPending().reduce((sum,n)=>sum+(n.attachments?.length||0),0)
 modal('共享上下文',`<div class="projectInfo"><strong>${esc(p?.name||'独立会话')} · ${esc(doc.name)}</strong>
 <p>${p?'助手直接读取完整文稿。发给 Orca 的消息只列文件位置和本轮要求。':'独立会话会发送完整正文。'}</p>
 ${draftSkills.length?'<p>本轮技能　'+draftSkills.map(s=>esc('/'+s.name)).join('、')+' · '+esc(skillTransport())+'</p>':''}
 ${draftFiles.length?'<p>本轮文件　'+draftFiles.map(f=>esc(f.name)).join('、')+'</p>':''}
 ${draftImages.length?'<p>本条聊天消息将附上 '+draftImages.length+' 张图片。</p>':''}
 ${refs?'<p>统一处理将带上已勾选批注的 '+refs+' 张参考图，不会附带聊天文件或图片。</p>':''}</div>
 <div class="row"><strong>文档约定</strong><span class="space"></span><button id="addPin">${icon('plus')}添加</button></div>
 <div id="pins">${doc.pins.map((s,i)=>`<div class="row rule"><span>${esc(s)}</span><button data-remove="${i}" aria-label="删除约定">${icon('x')}</button></div>`).join('')}</div>
 <details class="outgoing"><summary>查看本轮要求</summary><textarea class="mono" readonly rows="8">${esc(preview.text)}</textarea></details>`,
 '<button id="settings">项目设置</button><span class="space"></span><button id="ok" class="primary">完成</button>')
 $('#ok').onclick=()=>dialog.close()
 $('#settings').onclick=nativeSettings
 for(const b of $$('[data-remove]'))b.onclick=()=>{doc.pins.splice(+b.dataset.remove,1);renderPanel();contextOptions()}
 $('#addPin').onclick=()=>{
  modal('添加约定','<textarea id="pinText" rows="4" placeholder="写下之后都要遵守的要求"></textarea>','<button id="ok" class="primary">添加</button>')
  $('#pinText').focus();$('#ok').onclick=()=>{const s=$('#pinText').value.trim();if(s)doc.pins.push(s);renderPanel();contextOptions()}
 }
}
function nativeSend(){
 if(chatImports.has(draftImages))return toast('附件正在添加，请稍后发送。')
 if((!draft.trim()&&!draftImages.length&&!draftFiles.length&&!draftSkills.length)||mac.committing||mac.syncing)return
 if(mac.inflight?.next)return toast('已有一条消息在排队，当前输入已保留。')
 if(mac.inflight?.canceled)return toast('正在停止，请稍后发送。')
 if(mac.remote)return syncExternal().then(ok=>{if(ok)return nativeSend()})
 if(mac.lookup)return toast('正在匹配项目，请稍后发送。')
 if(!connected())return nativeSettings()
 if(draftImages.length&&!activeProject()&&agents[who]!=='codex')return toast('当前独立助手无法接收图片。请切换到 Codex 或 Orca 项目，图文已保留。')
 const req=prepare('question',draft)
 if(req.blocked)return toast('本轮内容过长，无法完整发送。请在 Orca 项目中打开文稿。')

 return nativeRun('question',req.text)
}
function sessionControls(){
 const p=activeProject()
 const status=$('#offline')
 status.innerHTML=icon('plus')+'新会话'
 status.classList.remove('found')
 status.title='新会话 · ⌘N';status.disabled=false
 status.onclick=()=>activateThread()
 if(tab!=='talk')return
 const shared=$('#shared')
 const title=p?.title&&!mac.lookup?'Orca · '+p.title:projectLabel()
 const detail=p&&!mac.lookup?[p.memberName,p.branch].filter(Boolean).join(' · '):''
 shared.outerHTML=`<div class="room"><button id="workspace" title="${esc(p?.path||'会话与项目设置')}">${icon('folder')}<span>${esc(title)}${detail?`<small>${esc(detail)}</small>`:''}</span>${icon('down')}</button><div class="space"></div><button id="shared" title="共享上下文" aria-label="共享上下文">${icon('stack')}</button><button id="archives" title="历史会话" aria-label="历史会话">${icon('clock')}</button></div>`
 $('#workspace').disabled=mac.lookup;$('#workspace').onclick=nativeSettings
 $('#shared').onclick=context;$('#archives').onclick=sessionList
 const engine=$('#engine')
 engine.disabled=mac.lookup;showEngineButton()
 sendState();messageActions();updateHistoryStatus()
 if(!doc.chat.length&&doc.log.length){
  $('#flow').innerHTML=`<div class="startMsg"><strong>第 ${doc.rev} 版</strong><p>已更新正文，随时可以继续批注。</p><button id="pastEdits">查看改动 ${icon('arrow')}</button></div>`
  $('#pastEdits').onclick=()=>showTab('review')
 }else if(!doc.chat.length){
  $('#flow').innerHTML=`<div class="startMsg"><strong>${doc.sample?'试读示例稿':'开始审阅'}</strong><p>${doc.sample?'这里有三条示例批注。点「统一处理」直接更新正文。':'点击段落或图片左侧的 ＋ 添加批注，回车保存。'}</p></div>`
 }
}
function reportProgress(nonce,label){
 if(termJob?.nonce===nonce){termJob.status=label;updateExtractButton();return}
 const req=[...mac.jobs.values()].find(job=>job.nonce===nonce)
 if(!req||req.canceled)return
 req.updated=Date.now()
 if(req.steps.at(-1)!==label)req.steps.push(label)
 if(req===mac.inflight)refreshProgress()
}
function refreshProgress(){
 const req=mac.inflight,box=$('#progressText')
 if(!req||!box)return
 const now=Date.now(),elapsed=Math.floor((now-req.start)/1000),gap=Math.floor((now-req.updated)/1000)
 $('#elapsed').textContent=elapsed+' 秒'
 box.textContent=req.canceled?'正在停止等待':req.steps.at(-1)
 if(!req.workspace&&gap>=6&&elapsed%5===0&&!req.canceled){
  bridge('running',{nonce:req.nonce}).then(isUp=>{if(isUp&&req===mac.inflight)req.lastAlive=Date.now()}).catch(()=>{})
 }
 const alive=now-(req.lastAlive||0)<7000
 $('#lastPulse').textContent=gap>=10?(alive?'进程运行中 · ':'')+gap+' 秒无新消息':gap<2?'刚刚更新':gap+' 秒前更新'
 $('#progressTrail').textContent=req.steps.slice(-6).map(s=>'· '+s).join('\n')
}
function progressBox(req){
 bottom.insertAdjacentHTML('afterbegin',`<section class="running live">
 <div class="row"><span class="spin"></span><button id="progressText" aria-expanded="${!!req.expanded}"></button><span class="space"></span><span id="elapsed"></span><button id="stop">${req.workspace?'停止等待':'停止'}</button></div>
 <div class="pulse"><span title="${esc(req.label)}">${esc(names[req.provider])} · ${req.mode==='batch'?req.count+' 条批注':'文档问答'}</span><span id="lastPulse"></span></div>
 <div id="progressTrail" ${req.expanded?'':'hidden'}></div></section>`)
 $('#progressText').onclick=()=>{
  const trail=$('#progressTrail')
  trail.hidden=!trail.hidden;req.expanded=!trail.hidden;$('#progressText').setAttribute('aria-expanded',String(!trail.hidden))
 }
 refreshProgress();mac.tick=setInterval(refreshProgress,1000)
 $('#stop').disabled=req.canceled
 $('#stop').onclick=()=>{
  req.canceled=true;$('#stop').disabled=true;refreshProgress();sendState()
  bridge('cancel',{nonce:req.nonce})
 }
}
