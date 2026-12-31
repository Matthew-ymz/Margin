// Local notes store only user choices and AI results. DOM references and
// document-derived definitions are rebuilt for the current rendering.
function termVersion(raw){
 let a=0,b=0
 for(let i=0;i<raw.length;i++){
  a=(Math.imul(a,31)+raw.charCodeAt(i))|0
  b=(Math.imul(b,131)+raw.charCodeAt(i))|0
 }
 return [raw.length,a,b].join('/')
}
function locateTerm(record){
 for(const query of [record.anchor,record.label,...record.symbols]){
  if(!query)continue
  const offset=Number.isInteger(record.start)&&record.start>=0&&doc.raw.startsWith(query,record.start)?record.start:doc.raw.indexOf(query)
  if(offset<0)continue
  const block=mappedBlocks.find(b=>b.lo<=offset&&b.hi>offset)||blocks.find(b=>b.a<=offset&&b.b>offset)
  if(block)return block.el
 }
 return null
}
function loadTermBook(){
 const current=termBook.ai.length&&termBook.version===termVersion(doc.raw)
 for(const [list,kind,weight] of [[current?termBook.ai:[],'AI 提取',2],[termBook.manual,'已收录',6]]){
  for(const record of list){
   const where=locateTerm(record)
   const entry=defineTerm(record.label,record.explanation,kind,weight,where,record.symbols)
   if(entry&&weight===6){
    entry.anchor=typeof record.anchor==='string'?record.anchor:''
    if(Number.isInteger(record.start)&&record.start>=0&&record.anchor&&doc.raw.startsWith(record.anchor,record.start))entry.start=record.start
   }
  }
 }
}
function updateTermBook(){
 const pos=sourceMode?null:readPosition()
 renderSource()
 if(pos)alignReader(pos)
 if(desktop)checkpoint()
}
function ignoreTerm(entry,ignore){
 const next=new Set(termBook.ignored)
 if(ignore)next.add(entry.id);else next.delete(entry.id)
 termBook.ignored=[...next]
 updateTermBook()
}
function storeTerm(entry,meaning=entry.explanation){
 const original=entry.where
 const offset=original?._bounds?.[0]??original?.querySelector('[data-src]')?._bounds?.[0]
 const where=offset==null?'':doc.raw.slice(offset,offset+80)
 const symbol=entry.id.startsWith('math:')
 const record={label:symbol?'':entry.label,symbols:symbol?entry.symbols:[],explanation:meaning.trim(),anchor:entry.anchor||where}
 const start=entry.queryStart??entry.start
 const anchor=entry.queryText||entry.anchor
 if(Number.isInteger(start)&&start>=0&&anchor&&doc.raw.startsWith(anchor,start)){
  record.start=start;record.anchor=anchor
 }
 if(meaning.length>12000)return toast('释义太长，请精简后再收录。')
 const id=entry.id
 termBook.manual=termBook.manual.filter(r=>r.label!==record.label||r.symbols.join()!==record.symbols.join())
 termBook.manual.unshift(record)
 termBook.ignored=termBook.ignored.filter(k=>k!==id)
 updateTermBook()
 if(!termsEnabled)return toast('已收录。可在 Aa 中开启术语注解。')
 if(!symbol&&!article.querySelector('.termWord[data-term="'+CSS.escape(id)+'"]'))return toast('已收录。当前没有可标注的匹配，请在「术语与符号」里查看。')
 toast('已收录到本文的术语与符号')
}
function termLabel(entry,compact=false){
 const tex=entry.symbols[0]
 const formula=tex&&entry.id.startsWith('math:')?'<span class="formula">'+math(tex,false)+'</span>':''
 if(entry.id.startsWith('math:'))return formula+(!compact&&entry.label?' '+esc(entry.label):'')
 return esc(entry.label)
}
function jumpTerm(entry){
 const saved=entry.start!=null&&[...article.querySelectorAll('.savedTerm')].find(w=>w.firstChild?._source===entry.start&&w.textContent===entry.anchor)
 const el=saved||entry.where
 if(!el?.isConnected)return toast('原文位置已变化。')
 clearTip();readingLock=null
 const pos=entry.start??el._bounds?.[0]??el.querySelector('[data-src]')?._bounds?.[0]
 if(sourceMode&&pos!=null){
  alignEditor({offset:pos,y:sourceBox.getBoundingClientRect().top+48});sourcePosition()
  return
 }
 if(sourceMode)changeView(false)
 revealTarget(el)
 el.scrollIntoView({block:'center',inline:'nearest'})
 el.animate?.([{backgroundColor:'var(--select)'},{backgroundColor:'transparent'}],{duration:1800})
}
function changeTermTab(on){
 clearTip()
 termTab=on;drawTOC()
 if(desktop)schedule()
}
$('#tocChapters').onclick=()=>changeTermTab(false)
$('#tocTerms').onclick=()=>changeTermTab(true)
$('#termFilter').oninput=()=>{clearTip();drawTermBook()}
$('#showIgnored').onchange=()=>{clearTip();drawTermBook()}
function drawTermBook(){
 const list=$('#termList')
 const y=list.scrollTop
 list.replaceChildren()
 if(!termBook)return
 const ignored=new Set(termBook.ignored)
 $('#ignoredTerms').hidden=!ignored.size
 if(!ignored.size)$('#showIgnored').checked=false
 const restore=$('#showIgnored').checked
 const search=keyOf($('#termFilter').value)
 const all=[...new Set(definitions.values())]
 // The same symbol can have multiple TeX spellings; list each key once.
 const rows=[...new Map(all.map(e=>[e.id,e])).values()]
 const isSymbol=e=>e.id.startsWith('math:')
 const querySymbol=search?symbolKey($('#termFilter').value):''
 const filtered=rows.filter(e=>{
  if(ignored.has(e.id)!==restore)return false
  if(e.aliasOf&&!restore&&!search&&!ignored.has(e.aliasOf))return false
  if(!search)return true
  if(isSymbol(e)&&querySymbol===e.id)return true
  if(search.startsWith('\\\\')||/^[α-ωΑ-Ω]$/.test(search))return false
  return keyOf([e.label,...e.symbols,e.explanation].join(' ')).includes(search)
 })
 $('#termCount').textContent=filtered.length+' 项'
 if(desktop)updateExtractButton()
 for(const [label,include] of [['已收录',e=>e.weight===6],['术语',e=>e.weight!==6&&!isSymbol(e)],['符号',e=>e.weight!==6&&isSymbol(e)]]){
  const items=filtered.filter(include)
  if(!items.length)continue
  const heading=document.createElement('div');heading.className='termGroup';heading.textContent=label
  list.append(heading)
  for(const entry of items){
   const row=document.createElement('button')
   row.className='termRow'
   row.innerHTML='<span>'+termLabel(entry,true)+'</span>'
   if(restore)row.innerHTML+='<small>恢复</small>'
   else if(isSymbol(entry)&&entry.label)row.innerHTML+='<small>'+esc(entry.label)+'</small>'
   else if(entry.kind==='AI 提取')row.innerHTML+='<small>AI</small>'
   row.onclick=()=>restore?ignoreTerm(entry,false):showTermCard([entry],row)
   list.append(row)
  }
 }
 if(!filtered.length){
  const msg=document.createElement('p');msg.className='termEmpty'
  msg.textContent=search?'未找到匹配的词条':restore?'没有已忽略的词条':'划选正文并点「查词」，即可收录到这里。'
  list.append(msg)
 }
 list.scrollTop=y
}
function toggleTerms(){
 const pos=readPosition()
 termsEnabled=!termsEnabled
 renderSource();if(pos)alignReader(pos);storeReading()
}
