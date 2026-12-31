// Reading aids belong to the app, outside the Markdown and exported review.
const definitions=new Map()
let termsEnabled=true,openGlossaries=new Set()
const keyOf=s=>s.trim().replace(/\s+/g,' ').toLowerCase()
const cleanTerm=s=>s.replace(/^[“「『《"'‘]|[”」』》"'’]$/g,'').trim()
const specialWords=/^(?:输入|输出|两组输入|两组输出|定义|例子|说明|简介|结论|注意|本文|证明|目标|问题|条件|方法|方案|意义|背景|结果|参数|计算|实验|其中|这里|分别|此时|这个|同时|因此|此外|例如|比如|第一步|第二步|第三步|第四步|示例|提示|描述|直觉|解释|含义|原文|概念|the|and|note|important|tip|warning|todo|http|https|www|doi|png|svg|pdf|html|url|fig|table|end|not|that|this|our|are|can|but|using|then|only|from|with|what|how|why|where|when|also|these|all|use|used|here|into|for|has|which|true|false|none)$/i
const skipTerms='.noDefinitions,.glossFold,table,.footnotes,.metadataBox,pre,code,.figure,.imgAlt,a,button,ins,del,[data-foot],h1,h2,h3,h4,h5,h6'
const definedRanges=new WeakMap()
let termBook,termTab=false,termJob=null
function resetTerms(saved){
 const state=saved?.termBook
 const valid=list=>Array.isArray(list)?list.filter(r=>r&&typeof r.label==='string'&&typeof r.explanation==='string'&&Array.isArray(r.symbols)&&r.symbols.every(x=>typeof x==='string')):[]
 termBook={manual:valid(state?.manual),ai:valid(state?.ai),ignored:Array.isArray(state?.ignored)?state.ignored:[],version:state?.version||'',thread:state?.thread||''}
 if(state?.lookupThread)termBook.lookupThread=state.lookupThread
 if(desktop)definitionPreviews.clear()
 termTab=!!saved?.termTab
 termJob=null
 $('#termFilter').value=''
 $('#termInfo').textContent=''
 $('#showIgnored').checked=false
 openGlossaries.clear()
 clearTip()
}
function asText(el){
 const copy=el.cloneNode(true)
 for(const x of copy.querySelectorAll('.footJump,.editPoint'))x.remove()
 for(const x of copy.querySelectorAll('.formula'))x.replaceWith('$'+texOf(x)+'$')
 return copy.textContent.replace(/\s+/g,' ').trim()
}
const shortCode=s=>/^[A-Za-z][A-Za-z0-9-]{1,13}$/.test(s)&&/[A-Z].*[A-Z]/.test(s)&&!specialWords.test(s)
function aliases(label){
 const names=new Set()
 const plain=label.replace(/\$[^$]+\$/g,'').replace(/[（(]([^()（）]{2,55})[）)]/g,(_,s)=>{
  for(const a of s.split(/[,，、;/]/))if(shortCode(a.trim()))names.add(a.trim())
  return ''
 }).trim()
 names.add(plain)
 for(const sub of plain.split(/[、/]|与|和|及/))if(sub.trim().length>=2)names.add(sub.trim())
 return [...names].filter(x=>x.length>=2&&x.length<=48&&!specialWords.test(x)&&!/[“”《》；：。！？]|^https?:|^\d+$/.test(x))
}
function defineTerm(label,explanation,kind,weight,where,symbols=[]){
 label=cleanTerm(label.replace(/[*\x60]/g,''))
 explanation=explanation.trim()
 if(!explanation||label.length>120||explanation.length>12000)return
 const words=weight===6&&label?[label,...aliases(label)]:aliases(label)
 symbols=[...new Set(symbols.map(unmath).filter(x=>x&&x.length<=120&&symbolsOf(x).length))]
 const id=words.length?keyOf(label):symbols.length?symbolKey(symbols[0]):''
 if(!id)return
 const shortCodes=new Set(words.filter(shortCode))
 const entry={id,label,explanation,kind,weight,where,symbols,_shortCodes:shortCodes}
 for(const key of [...words.map(keyOf),...symbols.map(symbolKey)]){
  const other=definitions.get(key)
  if(!other||other.weight<weight){
   const symbol=key.startsWith('math:')?symbols.find(s=>symbolKey(s)===key):''
   const word=words.find(t=>keyOf(t)===key)
   const separate=word&&/[、与和]/.test(label)&&label!==word&&!shortCode(word)
   definitions.set(key,symbol?{...entry,id:key,symbols:[symbol]}:separate?{...entry,label:word,id:key,aliasOf:id,symbols:[]}:entry)
  }
 }
 return entry
}
function readGlossaries(){
 const glossaryHead=/(?:术语|名词解释|符号(?:表|速查|说明|含义)|概念速查|glossary|terminology|key terms|definitions and notation|^notation$)/i
 for(const table of article.querySelectorAll('table')){
  const prior=table.previousElementSibling
  const title=prior?.matches('h1,h2,h3,h4,h5,h6')&&glossaryHead.test(prior.textContent)?prior:null
  const heads=[...table.querySelectorAll('thead th')].map(x=>asText(x))
  let name=heads.findIndex(s=>/^(?:术语|名词|概念|词条|术语名称|名称|术语与符号|term|concept|abbreviation|acronym)s?$/i.test(s))
  const sym=heads.findIndex(s=>/^(?:数学符号|符号|记号|标记|变量|notation|symbols?)$/i.test(s))
  let def=heads.findIndex(s=>/定义|含义|解释|释义|说明|definition|meaning|description|explanation/i.test(s))
  if(!title&&(def<0||name<0&&sym<0))continue
  if(name<0&&sym<0)name=0
  if(def<0)def=heads.findIndex((_,i)=>i!==name&&i!==sym)
  const combined=/符号|记号|notation|symbol/i.test(heads[def])
  let count=0
  for(const row of table.querySelectorAll('tbody tr')){
   const cells=[...row.cells]
   if(!cells[def])continue
   const label=!cells[name]?'':asText(cells[name]).replace(/\$[^$]+\$/g,'').replace(/[（(]\s*[）)]/g,'').trim()
   const text=asText(cells[def])
   const symbols=[]
   for(const col of [name,sym,...(combined?[def]:[])]){
    if(!cells[col])continue
    const math=[...cells[col].querySelectorAll('.formula')]
    if(col===sym&&!math.length)symbols.push(...glossarySymbols(asText(cells[col])))
    for(const f of math){
     const tex=texOf(f)
     const candidates=glossarySymbols(tex)
     if(col!==def){symbols.push(...candidates);continue}
     // Mixed 记号与含义 columns also contain examples, exponentials and
     // dummy indices. Keep identifier-like LHSs and named quantities.
     const left=f.previousSibling?.textContent?.trim()||''
     const right=f.nextSibling?.textContent?.trim()||''
     for(const candidate of candidates){
      const parts=symbolsOf(candidate)
      if(!parts.length||parts.length>1&&parts[1]!=='(')continue
      if(/^[a-zA-Z]$/.test(candidate)&&!tex.includes('=')&&
         !/(?:为|是|记作|记为|定义|熵|功|热|能|率|量|数|度)$/.test(left)&&
         !/^(?:代表|定义|表示|是|指|衡量)/.test(right))continue
      symbols.push(candidate)
     }
    }
   }
   if(defineTerm(label,text,'本文术语表',5,row,symbols))count++
  }
  if(count&&termsEnabled)foldGlossary(table,title,count)
 }
 for(const list of article.querySelectorAll('ul,ol')){
  const title=list.previousElementSibling
  if(!title?.matches('h1,h2,h3,h4,h5,h6')||!glossaryHead.test(title.textContent))continue
  let n=0
  for(const li of list.children){
   const pair=asText(li).match(/^(.{1,64}?)(?:[：:]|[—–]|\s-\s)\s*(.{2,})$/)
   if(!pair)continue
   const symbols=[...pair[1].matchAll(/\$([^$]+)\$/g)].flatMap(m=>glossarySymbols(m[1]))
   if(defineTerm(pair[1].replace(/\$[^$]+\$/g,''),pair[2],'本文术语表',5,li,symbols))n++
  }
  if(termsEnabled&&n&&n===list.children.length)foldGlossary(list,title,n)
 }
}
function acronymName(prefix,abbr){
 if(!shortCode(abbr))return ''
 const pre=prefix.trim().split(/[，,。？！；：:、？“”「」]|(?:这里的|在本文中|所谓|通过|引入|借助|我们用|使用|采用|定义为|称为|叫作|指的是|表示|简称|利用|一种|这个|研究|基于|本文|中的|下的|是|与|和|的|用|把|将)/).at(-1).trim()
 if(/^[\u3400-\u9fff]{2,16}$/.test(pre)&&!specialWords.test(pre)&&!/^([在于为对由及或该把按其各]|我们|可以|这是)/.test(pre))return pre
 const words=pre.match(/[a-zA-Z][a-zA-Z-]*/g)||[]
 for(let k=2;k<=Math.min(8,words.length);k++){
  const group=words.slice(-k)
  if(group.map(s=>s[0]).join('').toUpperCase()===abbr.toUpperCase())return group.join(' ')
 }
 return ''
}
function strictDefinition(sentence,el){
 const plain=sentence.trim().replace(/^(?:所谓|这里的|本文中，|这里，|在本文中，|其中，)/,'')
 let found=false
 const match=plain.match(/^[“「"]?([\u3400-\u9fffA-Za-z][\u3400-\u9fffA-Za-z0-9 -]{1,26}?)[”」"]?\s*(?:定义为|是指|指的是|特指|指代|\s+is defined as |\s+refers to )(.{3,})/i)
 if(match&&!/我们|通过|可以|就是|这个|如果|已经|这里|所以|分别|同一|第一|第二|[在了的把这该]/.test(match[1])){
  if(defineTerm(match[1],plain,'正文定义',4,el))found=true
 }
 const named=plain.match(/^(?:我们|本文)?(?:把|将)(.{3,150}?)(?:叫作|称为|定义为|称作)[“「]?([A-Za-z\u3400-\u9fff0-9 -]{2,24})[”」]?[。.\s]*$/)
 if(named&&defineTerm(named[2],named[1],'正文定义',4,el))found=true
 const symbol=plain.match(/^\$([^$]{1,96})\$\s*(?:定义为|是指|指的是|表示|代表| denotes )(.{2,})/i)
 if(symbol&&defineTerm('',symbol[2],'正文定义',4,el,glossarySymbols(symbol[1])))found=true
 for(const m of plain.matchAll(/[（(]([a-zA-Z][a-zA-Z0-9-]{1,13})[)）]/g)){
  const full=acronymName(plain.slice(0,m.index),m[1])
  if(!full)continue
  const rest=plain.slice(m.index+m[0].length).trim()
  const meaning=/^(?:定义为|是指|指的是|表示|是|指|means\b|is\b)/.test(rest)?full+rest:m[1]+' 是“'+full+'”的缩写。'
  if(defineTerm(full+'（'+m[1]+'）',meaning,'括号缩写',3,el))found=true
 }
 return found
}
function readDefinitions(){
 let references=false
 for(const child of article.children){
  if(child.matches('h1,h2,h3,h4,h5,h6'))references=/^(?:[0-9. ]+)?(?:参考文献|主要文献|references|bibliography)\s*$/i.test(child.textContent.trim())
  if(references)child.classList.add('noDefinitions')
 }
 for(const el of article.querySelectorAll('[data-src]')){
  if(el.closest(skipTerms))continue
  const pieces=[]
  let text=''
  function flatten(node){
   if(node.nodeType===3||node.matches?.('.formula')){
    const s=node.nodeType===3?node.data:'$'+texOf(node)+'$'
    pieces.push({node,at:text.length,end:text.length+s.length});text+=s
   }else if(node.matches?.('a,code,button,.imgAlt,.figure'))text+=' '
   else for(const n of node.childNodes)flatten(n)
  }
  flatten(el)
  if(!text||text.length>24000)continue
  // Match sentence boundaries outside math; a decimal or a formula must
  // never be cut in half. Store local ranges to skip the defining sentence.
  const plain=text.replace(/\$[^$]*\$/g,m=>'x'.repeat(m.length))
  let from=0
  for(const stop of plain.matchAll(/[。！？]|[.!?](?=\s|$)|$/g)){
   const end=stop.index+stop[0].length
   const sentence=text.slice(from,end)
   if(sentence&&strictDefinition(sentence,el)){
    for(const {node,at,end:to} of pieces){
     if(at>=end||to<=from)continue
     if(node.nodeType!==3)node.classList.add('definesTerm')
     else{
      if(!definedRanges.has(node))definedRanges.set(node,[])
      definedRanges.get(node).push([from-at,end-at])
     }
    }
   }
   from=end
  }
 }
}
function foldGlossary(el,title,number){
 const where=el.querySelector('[data-src]')?._bounds?.[0]??number
 const id='table'+where
 const fold=document.createElement('details');fold.className='glossFold'
 const header=document.createElement('summary')
 header.textContent='展开术语表 · '+number+' 项'
 el.before(fold);fold.append(header,el)
 if(title)title.classList.add('glossTitle')
 fold.open=openGlossaries.has(id)
 function update(){
  header.textContent=(fold.open?'收起术语表':'展开术语表')+' · '+number+' 项'
  if(fold.open)openGlossaries.add(id);else openGlossaries.delete(id)
 }
 update()
 fold.ontoggle=()=>{if(fold.isConnected){update();markers();trackChapter();queueMath()}}
}
function annotateTerms(){
 clearTip()
 definitions.clear()
 readGlossaries()
 readDefinitions()
 loadTermBook()
 if(!termsEnabled)return
 annotateSymbols()
 const candidates=[...definitions.keys()].filter(id=>!id.startsWith('math:')&&!termBook.ignored.includes(definitions.get(id).id))
 const explicit=new Set(candidates.filter(id=>{
  const e=definitions.get(id)
  return e.weight===6&&(id===keyOf(e.label)||id===keyOf(e.anchor||''))
 }))
 // A large generated index must not push the user's own words out of view.
 const terms=candidates.sort((a,b)=>b.length-a.length).filter((id,i)=>i<600||explicit.has(id))
 if(!terms.length)return
 const re=new RegExp(terms.map(t=>t.replace(/[.*+?^`${}()|[\]\\]/g,'\\$&')).join('|'),'igu')
 const walk=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
 const nodes=[]
 let n
 while(n=walk.nextNode()){
  if(n._source==null||!n.data.trim()||n.parentElement.closest('.formula,.katex,.metadataBox,.figure,.imgAlt,.footnotes,pre,code,a,button,ins,del,.termWord,[data-foot]'))continue
  const explicitOnly=!!n.parentElement.closest('.noDefinitions,.glossFold,table,h1,h2,h3,h4,h5,h6')
  if(!explicitOnly||explicit.size)nodes.push({node:n,explicitOnly})
 }
 const seen=new WeakMap()
 for(const {node,explicitOnly} of nodes){
  const group=node.parentElement.closest('[data-src]')||node.parentElement
  let named=seen.get(group)
  if(!named){named=new Set();seen.set(group,named)}
  const parts=document.createDocumentFragment()
  let offset=0
  function append(x,y,wrap){
   if(y<=x)return
   const value=document.createTextNode(node.data.slice(x,y));value._source=node._source+x
   if(wrap){wrap.append(value);parts.append(wrap)}else parts.append(value)
  }
  for(const match of node.data.matchAll(re)){
   const name=match[0],id=keyOf(name),start=match.index,end=start+name.length
   const entry=definitions.get(id)
   const saved=explicit.has(id)
   if(!entry||(!saved&&(explicitOnly||named.has(id)||definedRanges.get(node)?.some(([a,b])=>start<b&&end>a))))continue
   // An explicit selection can be inside a word. Keep normal word
   // boundaries everywhere else, including unrelated acronyms.
   if(!saved||entry.start!==node._source+start){
    if(/^[a-z\d]/i.test(name)&&/[a-z\d_]/i.test(node.data[start-1]||''))continue
    if(/[a-z\d]$/i.test(name)&&/[a-z\d_]/i.test(node.data[end]||''))continue
   }
   if(/^[a-z0-9-]+$/.test(id)&&entry._shortCodes?.size&&[...entry._shortCodes].some(w=>keyOf(w)===id&&w!==name))continue
   named.add(id)
   append(offset,start)
   const word=document.createElement('span')
   word.className=saved?'termWord savedTerm':'termWord';word.dataset.term=id;word.tabIndex=0;word.setAttribute('role','button');word.setAttribute('aria-haspopup','dialog')
   word.setAttribute('aria-label',name+'，查看释义')
   append(start,end,word);offset=end
  }
  if(offset){append(offset,node.length);node.replaceWith(parts)}
 }
}
