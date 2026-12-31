const tip=document.createElement('div')
tip.id='termTip';tip.setAttribute('role','dialog');tip.setAttribute('aria-label','术语释义');tip.hidden=true
document.body.append(tip)
let activeWord=null,termCard=null
function clearTip(){
 activeWord?.classList.remove('termActive')
 activeWord?.removeAttribute('aria-expanded')
 activeWord=null;termCard=null;tip.hidden=true;tip.replaceChildren();tip.dispatchEvent(new Event('termclosed'))
}
function positionTermCard(anchor,fromIndex){
 const view=paper.hidden?sourceArea.getBoundingClientRect():paper.getBoundingClientRect()
 const right=Math.min(innerWidth-10,view.right-8)
 const left=Math.max(10,Math.min(anchor.left-12,right-tip.offsetWidth))
 const below=innerHeight-anchor.bottom-17
 const above=anchor.top-17
 const side=fromIndex&&right-anchor.right-12>tip.offsetWidth
 const down=below>=Math.min(175,tip.offsetHeight)||below>=above
 if(!side)tip.style.maxHeight=Math.max(130,Math.min(385,down?below:above))+'px'
 place(tip,side?anchor.right+10:left,side?anchor.top-6:down?anchor.bottom+9:anchor.top-tip.offsetHeight-9)
}
function renderTermMeaning(text){
 return text.split(/\r?\n+/).map(line=>line.trim()).filter(Boolean).map(line=>md.renderInline(line)).join('<br>')
}
function showTermCard(entries,el,box=null,lookup=false,selected=0,editing=false){
 if(!entries.length||dialog.open)return
 clearTip();tools.hidden=pop.hidden=true
 activeWord=el
 el?.classList.add('termActive');el?.setAttribute('aria-expanded','true')
 const entry=entries[selected]
 const anchor=box||el.getBoundingClientRect()
 const fromIndex=!!el?.closest('#termList')
 const meaning=entry.explanation
 const saved=entry.weight===6
 const unsaved=!!entry.unsaved
 const editMode=editing||!meaning
 termCard={entries,entry,anchor,lookup,el,editing:editMode}
 const tabs=entries.length>1?'<div class="symbolChoices">'+entries.map((e,i)=>'<button data-symbol="'+i+'" aria-pressed="'+(selected===i)+'">'+termLabel(e,true)+'</button>').join('')+'</div>':''
 const saveLabel=saved?'更新收录':'收录'
 tip.innerHTML='<div class="termTitle"><strong>'+termLabel(entry)+'</strong><span>'+esc(entry.kind)+'</span><button id="termClose" aria-label="关闭释义">'+icon('x')+'</button></div>'+tabs+
  (!editMode?'<div class="termMeaning">'+renderTermMeaning(meaning)+'</div>':
   '<textarea id="customMeaning" rows="3" placeholder="写一两句简洁释义，或点「AI 释义」生成…" aria-label="自定义释义"></textarea>')+
  '<div class="termActions">'+(!editMode?
   '<button id="termJump">'+(entry.weight>=3&&entry.weight<=5?'跳到定义处':'定位原文')+'</button><button id="ignoreTerm">忽略此词</button><button id="editTerm">编辑</button>'+
   (desktop?'<button id="defineWithAI">AI 简释</button>':'')+
   (desktop?'<button id="askTerm">追问助手</button>':'')+
   ((lookup&&!saved)||unsaved?'<button id="keepTerm">'+saveLabel+'</button>':'')+
   (saved&&!unsaved?'<button id="dropTerm">移除收录</button>':''):
   (desktop?'<button id="defineWithAI">'+(meaning?'AI 简释':'AI 释义')+'</button>':'')+
   (desktop?'<button id="askTerm">追问助手</button>':'')+
   (editing&&meaning?'<button id="cancelEdit">取消</button>':'')+
   '<button id="keepTerm">'+saveLabel+'</button>')+'</div>'
 if(editMode&&meaning)$('#customMeaning').value=meaning
 $('#termClose').onclick=clearTip
 for(const b of tip.querySelectorAll('[data-symbol]'))b.onclick=()=>showTermCard(entries,el,anchor,lookup,+b.dataset.symbol)
 if($('#termJump')){
  $('#termJump').disabled=!entry.where?.isConnected
  $('#termJump').onclick=()=>jumpTerm(entry)
  $('#ignoreTerm').onclick=()=>ignoreTerm(entry,true)
 }
 if($('#editTerm'))$('#editTerm').onclick=()=>showTermCard(entries,el,anchor,lookup,selected,true)
 if($('#cancelEdit'))$('#cancelEdit').onclick=()=>showTermCard(entries,el,anchor,lookup,selected,false)
 if($('#askTerm'))$('#askTerm').onclick=()=>askTerm(entry)
 if($('#defineWithAI')){
  $('#defineWithAI').disabled=!!termJob
  $('#defineWithAI').title=providerName()+' · '+choiceLabel()+' · 只用词语和附近短句生成释义，已有释义时点击可重新生成'
  $('#defineWithAI').onclick=()=>extractTerms(entry)
 }
 if($('#keepTerm'))$('#keepTerm').onclick=()=>{
  const input=$('#customMeaning')
  const value=input?input.value.trim():meaning
  if(!value)return input?.focus()
  storeTerm(entry,value)
 }
 if($('#dropTerm'))$('#dropTerm').onclick=()=>{
  termBook.manual=termBook.manual.filter(r=>entry.id.startsWith('math:')?!r.symbols.some(s=>symbolKey(s)===entry.id):keyOf(r.label)!==keyOf(entry.label))
  updateTermBook()
 }
 tip.style.removeProperty('max-height')
 tip.hidden=false;tip.scrollTop=0
 positionTermCard(anchor,fromIndex)
 if(editing)$('#customMeaning')?.focus()
}
function askTerm(entry){
 const name=entry.id.startsWith('math:')?'$'+entry.symbols[0]+'$':entry.label
 const text=name+(entry.explanation?' — '+entry.explanation:'')
 clearTip()
 ref=ref?ref+'\n'+text:text
 if(!draft)draft='请用通俗简洁的话解释「'+name+'」在一般语义下怎么理解，尽量少用公式和推导；如果本文有特殊用法再简短补充。'
 showTab('talk');$('#prompt').focus();schedule()
}
function explainTerm(el,event){
 if(!el||!el.isConnected||sourceMode||dialog.open||!getSelection().isCollapsed)return
 if(el===activeWord){clearTip();return}
 let entries=el._entries||[definitions.get(el.dataset.term)].filter(Boolean)
 let index=0,rect=el.getBoundingClientRect()
 if(event?.type==='click'){
  const glyph=event.target.closest('.katex-html .mord,.katex-html .mop')
  if(glyph){
   rect=glyph.getBoundingClientRect()
   const letter=glyph.textContent.replace(/[\u200b\s]/g,'')
   if(letter){
    let hit=entries.findIndex(e=>e.symbols.some(x=>symbolKey(x)===symbolKey(letter)))
    if(hit<0)hit=entries.findIndex(e=>e.symbols.some(x=>{
     const base=symbolsOf(x)[0]?.split('_')[0]?.replace(/^\\(?:mathbf|boldsymbol|mathcal|mathit|mathrm)\((.*)\)$/,'$1')
     return base===symbolsOf(letter)[0]
    }))
    if(hit>=0)index=hit
   }
  }else{
   rect=[...el.getClientRects()].find(r=>r.top<=event.clientY&&event.clientY<=r.bottom)||rect
  }
 }
 const at=el.firstChild?._source??el._bounds?.[0]
 if(at!=null)entries=entries.map(e=>({...e,queryStart:at,queryText:el.classList.contains('termWord')?el.textContent:undefined}))
 showTermCard(entries,el,rect,false,index)
}
article.addEventListener('click',e=>{
 const el=e.target.closest('.termWord,.termFormula')
 if(el&&!e.metaKey&&!e.ctrlKey&&!e.altKey)explainTerm(el,e)
})
article.addEventListener('keydown',e=>{
 if(e.target.matches('.termWord,.termFormula')&&['Enter',' '].includes(e.key)){
  e.preventDefault();explainTerm(e.target,e)
  if(!tip.hidden)$('#termClose').focus({preventScroll:true})
 }
})
function lookupSelection(selected,box){
 if(!selected)return
 const word=selected.quote.trim().replace(/^[*\x60]+|[*\x60]+$/g,'')
 if(!word||word.length>120||/[\r\n]/.test(word))return toast('请选中一个较短的术语或符号。')
 const tex=unmath(word),mathLike=tex!==word||/^[a-zA-Z]$/.test(word)||/^(?:\\[a-z]+|[α-ωΑ-Ω])/.test(tex)
 const id=mathLike?symbolKey(tex):keyOf(word)
 const known=definitions.get(id)||definitions.get(symbolKey(tex))
 const found=known?[known]:mathLike?indexSymbols()(tex):[]
 const where=mappedBlocks.find(b=>b.lo<=selected.start&&b.hi>selected.start)?.el||blocks.find(b=>b.a<=selected.start&&b.b>selected.start)?.el
 tools.hidden=true;getSelection().removeAllRanges()
 const start=selected.start+selected.quote.indexOf(word)
 const origin={queryText:word,queryStart:doc.raw.startsWith(word,start)?start:selected.start}
 const item={...origin,id,label:mathLike?'':word,symbols:mathLike?[tex]:[],where,anchor:word,kind:'划词',explanation:''}
 const entries=found.length?found.map(e=>({...e,...origin})):[item]
 if(desktop)for(const entry of entries){
  if(entry.weight===6)continue
  const recent=definitionPreviews.get(previewKey(entry))
  if(recent)Object.assign(entry,{kind:'AI 释义',explanation:recent,unsaved:true})
 }
 showTermCard(entries,null,box,true)
}
$('#lookupWord').onclick=()=>lookupSelection(selection,selection?.box)
$('#sourceLookup').onclick=()=>{
 const {selectionStart:a,selectionEnd:b}=sourceBox
 if(a===b)return toast('先在源码里选中一个术语或符号。')
 const word=sourceBox.value.slice(a,b)
 commitSource(true)
 lookupSelection({start:rawIndex(doc.raw,a),quote:word},$('#sourceLookup').getBoundingClientRect())
}
for(const el of [paper,sourceBox,$('#termList')])el.addEventListener('scroll',clearTip)
document.addEventListener('pointerdown',e=>{if(!tip.contains(e.target)&&!activeWord?.contains(e.target))clearTip()})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!tip.hidden){
  const old=activeWord
  clearTip();old?.focus({preventScroll:true})
 }
})
window.addEventListener('resize',clearTip)
