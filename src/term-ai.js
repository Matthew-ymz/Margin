// A read-only request, isolated from chat history. No assistant is called by
// opening, selecting text, switching chapters, or reloading a draft.
function updateExtractButton(){
 const b=$('#extractTerms')
 b.hidden=false
 b.disabled=!!termJob?.canceled
 b.textContent=termJob?(termJob.canceled?'正在停止':'停止等待'):termBook?.ai.length?'重新提取':'AI 提取'
 b.title=termJob?'停止本次术语查询':providerName()+' · '+choiceLabel()+' · 读取当前全文，为术语、前置概念和符号生成简洁释义'
 const info=$('#termInfo')
 if(termJob)info.textContent=termJob.status
 else if(termBook?.ai.length&&termVersion(doc.raw)!==termBook.version)info.textContent='正文已修改，旧的 AI 释义已隐藏。'
 else info.textContent=''
}
function responseTerms(text,raw){
 const results=[],keys=new Set()
 const present=new Set([...article.querySelectorAll('.formula')].map(f=>symbolKey(texOf(f))))
 for(const line of text.split(/\r?\n/)){
  if(line.length>1800)continue
  const pieces=line.replace(/^\s*(?:[-*•]|\d+[.、)])\s+/,'').split(/[｜\t]/).map(s=>s.trim())
  if(pieces.length!==4)continue
  let [label,tex,explanation,anchor]=pieces
  if(!explanation||explanation.length>1000||/^(含义|释义|一句话解释|解释)$/.test(explanation))continue
  if(/^[-—无]$/.test(label)||label.length>50||!raw.includes(label)||!aliases(label).length)label=''
  tex=unmath(tex)
  const symbols=[]
  if(tex&&!/^[-—无]$/.test(tex)&&tex.length<=96&&/[A-Za-zα-ωΑ-Ω]/.test(tex)){
   const id=symbolKey(tex)
   if(present.has(id)||[...present].some(k=>(' '+k.slice(5)+' ').includes(' '+id.slice(5)+' ')))symbols.push(tex)
  }
  if(!label&&!symbols.length)continue
  if(!anchor||anchor.length>140||!raw.includes(anchor))anchor=label||tex
  const id=label?keyOf(label):symbolKey(tex)
  if(keys.has(id))continue
  keys.add(id);results.push({label,symbols,explanation,anchor})
  if(results.length>=60)break
 }
 return results
}
function cleanTermExplanation(text){
 return text.trim()
  .replace(/^```[a-z]*\s*|\s*```$/gi,'')
  .replace(/^(?:#{1,6}\s+[^\n]+\n+)+/,'')
  .replace(/^(?:释义|解释|简称|含义|说明)[：:]\s*/,'')
  .replace(/^\s*[-*•]\s+/gm,'')
  .replace(/\n{3,}/g,'\n\n')
  .trim()
}
function stopExtraction(){
 if(!termJob)return
 termJob.canceled=true
 updateExtractButton()
 bridge('cancel',{nonce:termJob.nonce}).catch(()=>{})
}
async function extractTerms(entry=null){
 if(termJob||mac.syncing||mac.committing)return
 if(mac.lookup)return toast('正在匹配项目，请稍后再试。')
 if(mac.remote)return toast('请先同步外部修改，再提取术语。')
 if(!connected()){clearTip();return nativeSettings()}
 const name=entry?.label||(entry?'$'+entry.symbols[0]+'$':'')
 const ask=entry?
  '用简洁直白的话解释「'+name+'」，最多 2 句、不超过 80 字，直击要点。先说明它在一般语义下怎么理解（帮助缺少前置知识的读者看懂），只有当本文用法与常规不同或属于本文自定义记号时，再用半句补充文中的含义。尽量用自然语言讲直觉，不要展开数学公式和推导过程；不要标题、列表或多余前缀。':
  '提取本文中值得注解的重要术语、缩写、前置概念和关键符号，最多 40 项。每行四列，用全角竖线分隔：原文术语｜LaTeX 记号｜简洁释义｜首次出现或定义处原文短语。前两列缺项填 —。释义用 1 到 2 句通俗短语直击要点（约 20 到 70 字），不要数学推导，尽量不用公式（若必须写极简符号则用 $ 包裹）。对通用概念先说明一般语义下怎么理解，不必硬扯本文语境；仅当本文用法特殊或为自定义记号时再简短补充文中含义。词条必须出自原文，不要标题或表格。'
 const workspace=activeProject()?.selector||''
 // A dedicated per-document thread reuses the existing provider/model
 // routing but does not put extraction output in the main conversation.
 if(!termBook.thread)termBook.thread=freshID()
 const request={...selectedModel(),thread:termBook.thread,nonce:freshID(),agent:agents[who],workspace,batch:false,
  markdown:workspace?doc.raw:'',text:workspace?ask:ask+'\n\n文稿《'+doc.name+'》\n'+doc.raw}
 const job={nonce:request.nonce,raw:doc.raw,key:mac.key,status:providerName()+' · 正在读取文稿',canceled:false}
 const card=termCard
 termJob=job;updateExtractButton()
 if(entry&&$('#defineWithAI')){
  $('#defineWithAI').textContent='停止等待';$('#defineWithAI').onclick=stopExtraction
 }
 try{
  if(!workspace&&!mac.isolated&&!doc.sample){
   await lookupProject()
   if(mac.lookup||mac.project||mac.lookupError)throw Error('项目状态已变化，请确认项目后再提取。')
  }
  if(job.canceled||job!==termJob||mac.key!==job.key)return
  if(doc.raw!==job.raw||mac.remote)throw Error('正文已变，请重新提取。')
  const res=await bridge('ask',request)
  if(job!==termJob||mac.key!==job.key||job.canceled)return
  if(job.raw!==doc.raw||mac.remote)throw Error('正文已变，本轮结果未收录。')
  if(entry){
   const explanation=cleanTermExplanation(res.text)
   if(!explanation||explanation.length>12000)throw Error('未收到简短的释义。')
   const typed=$('#customMeaning')?.value?.trim()
   const untouched=!typed||typed===entry.explanation?.trim()
   if(card===termCard&&card?.entry===entry&&untouched){
    showTermCard([{...entry,explanation,kind:'AI 简释',unsaved:true}],card.el,card.anchor,true)
   }else{
    // The reader may have scrolled away or started writing a definition.
    termBook.lookedUp={label:entry.label,symbols:entry.symbols,anchor:entry.anchor,explanation,version:termVersion(job.raw)}
    toast('释义已就绪，重新查词即可查看。')
   }
   return
  }
  const records=responseTerms(res.text,job.raw)
  if(!records.length)throw Error('没有提取到可核对的词条，已保留原有释义。')
  termBook.ai=records;termBook.version=termVersion(job.raw)
  if(!tip.hidden&&$('#customMeaning')?.value){
   await checkpoint()
   tip.addEventListener('termclosed',()=>queueMicrotask(()=>{if(mac.key===job.key)updateTermBook()}),{once:true})
  }else updateTermBook()
  toast('已缓存 '+records.length+' 条 AI 释义')
 }catch(e){
  if(!job.canceled&&termJob===job)toast(issue(e))
 }finally{
  if(termJob===job){
   termJob=null;updateExtractButton()
   if($('#defineWithAI')){
    $('#defineWithAI').disabled=false
    $('#defineWithAI').textContent=termCard?.entry?.explanation?'AI 简释':'AI 释义'
    $('#defineWithAI').onclick=()=>extractTerms(termCard?.entry)
   }
  }
 }
}
$('#extractTerms').onclick=()=>termJob?stopExtraction():extractTerms()
