// IDs and effort values stay separate until launch. Native Orca chats are
// indexed per configuration rather than changing a live session behind the UI.
const modelCache=new Map(),catalogJobs=new Map()
const effortName={low:'低',medium:'中',high:'高',xhigh:'超高',minimal:'极低',max:'最高',ultra:'Ultra',persistent:'持续',none:'无',enabled:'开启',disabled:'关闭'}
function menuKey(i=who){return (activeProject()?.selector||'local')+'|'+agents[i]}
function selectedModel(i=who){
 const value=mac.choices?.[menuKey(i)]
 if(value)return value
 if(!activeProject()&&i===0){
  const [model,effort]=[['gemini-4-hydrogen','low'],['gemini-helium','medium'],['gemini-4-neon','high']][mac.model||0]
  return {model,effort}
 }
 return {model:'',effort:''}
}
function sessionKey(i=who,choice=selectedModel(i)){
 return choice.model?[i,choice.model,choice.effort].join('|'):String(i)
}
function catalog(i=who){
 const key=menuKey(i)
 return modelCache.get(key)?.rows||includedModels[agents[i]]||[]
}
function choiceLabel(i=who){
 const {model,effort}=selectedModel(i)
 const row=catalog(i).find(x=>x.id===model)
 const label=row?.label||model
 if(!model)return activeProject()?'项目默认':'CLI 默认'
 return label+(effort?' · '+(effortName[effort]||effort):'')
}
function showEngineButton(){
 const el=$('#engine')
 if(!el)return
 el.title=providerName()+' · '+choiceLabel()
 el.innerHTML=avatar(who)+`<span class="engineName">${names[who]}</span><span class="choiceLabel">${esc(choiceLabel())}</span>`+icon('down')
 el.onclick=()=>selectEngine(el)
}
function pickConfig(model,effort){
 mac.choices[menuKey()]={model,effort}
 showEngineButton();schedule()
}
function selectEngine(el,force=false){
 if(mac.lookup)return
 const key=menuKey(),agent=agents[who],workspace=activeProject()?.selector||''
 const entry=modelCache.get(key)
 const loading=force||!entry||Date.now()-entry.time>5*60*1000
 const rows=catalog()
 const choice=selectedModel()
 const render=()=>{
  const group=$('#choicePane')
  if(!group||group.dataset.key!==key||pop.hidden)return
  const current=catalog()
  const row=current.find(r=>r.id===choice.model)
  const preset=current.find(r=>r.preferred)
  const now=modelCache.get(key)
  const available=row||(!choice.model&&workspace?preset:null)
  const levels=available?.levels||[]
  const defaultLabel=workspace?'跟随项目':'使用 CLI 默认'
  const baseline=!choice.model&&preset?.initial?('默认 · '+(effortName[preset.initial]||preset.initial)):'默认'
  const noValue=!!choice.model&&!row
  const effortChoices=!workspace&&who===0&&levels.length?levels:['',...levels]
  group.innerHTML=`<div class="engineGroup">${names.map((nm,i)=>`<button data-index="${i}" aria-pressed="${i===who}" title="${providerName(i)}">${avatar(i)}${nm}</button>`).join('')}</div>
  <div class="modelRow"><label for="chooseModel">模型</label><button id="refreshModels" title="刷新可用模型" aria-label="刷新模型">${icon('restore')}</button></div>
  <select id="chooseModel" aria-label="模型">
  <option value="">${defaultLabel}${preset?' · '+esc(preset.label):''}</option>
  ${noValue?`<option value="${esc(choice.model)}">${esc(choice.model)}（当前列表未返回）</option>`:''}
  ${current.map(x=>`<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select>
  <div class="modelRow">推理强度</div>
  <div class="effortButtons${effortChoices.length>6?' dense':''}">${effortChoices.map(level=>`<button data-level="${esc(level)}" title="${esc(level||'默认')}" aria-pressed="${level===choice.effort}">${esc(level?effortName[level]||level:baseline)}</button>`).join('')}</div>
  <div class="modelFoot">${now?.failed?'离线参考列表':catalogJobs.has(key)?'正在读取模型…':workspace?'Orca 项目会话':'本机 CLI'}${!levels.length?(choice.model?' · 该模型未提供可调档位':' · 指定模型后可选强度'):''}</div>`
  $('#chooseModel').value=choice.model
  for(const b of group.querySelectorAll('[data-index]'))b.onclick=()=>{
   who=+b.dataset.index;renderPanel();selectEngine($('#engine'))
  }
  $('#chooseModel').onchange=e=>{
   const id=e.target.value,r=current.find(m=>m.id===id)
   const first=r?.levels.includes(r.initial)?r.initial:r?.levels.includes('medium')?'medium':r?.levels[0]||''
   pickConfig(id,id&&(!workspace&&who===0)?first:'')
   selectEngine($('#engine'))
  }
  for(const b of group.querySelectorAll('[data-level]'))b.onclick=()=>{
   pickConfig(choice.model||(b.dataset.level?preset?.id:'')||'',b.dataset.level)
   selectEngine($('#engine'))
  }
  $('#refreshModels').onclick=()=>selectEngine($('#engine'),true)
  const r=el.getBoundingClientRect()
  place(pop,r.left,r.top-pop.offsetHeight-8)
 }
 pop.innerHTML=`<div id="choicePane" data-key="${esc(key)}"></div>`
 pop.hidden=false
 if(loading&&!catalogJobs.has(key)){
  const job=bridge('models',{agent,workspace}).then(items=>{
   if(!items?.length)throw Error('no catalog')
   modelCache.set(key,{rows:items,time:Date.now()})
  }).catch(()=>modelCache.set(key,{rows,failed:true,time:Date.now()})).finally(()=>{
   catalogJobs.delete(key)
   if($('#engine')&&menuKey()===key&&!pop.hidden&&$('#choicePane')?.dataset.key===key&&document.activeElement?.id!=='chooseModel'){
    showEngineButton();selectEngine($('#engine'))
   }
  })
  catalogJobs.set(key,job)
 }
 render()
}
