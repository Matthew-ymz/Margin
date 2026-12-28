// A selection is explicit. Never resolve slash-like text in a manuscript,
// an old message or a pasted path into a new skill attachment.
let skillMenu=null
function skillTransport(){
 return activeProject()||agents[who]==='codex'?'发送所选技能的本地路径':'发送所选技能的 SKILL.md 正文，不含脚本'
}
function skillChips(holder,items,editable=false){
 holder.replaceChildren();holder.hidden=!items.length
 for(const item of items){
  const chip=document.createElement(editable?'button':'span')
  chip.className='skillChip'
  const name=document.createElement('span');name.textContent='/'+item.name
  chip.append(name)
  if(editable){
   chip.insertAdjacentHTML('beforeend',icon('x'))
   chip.title='移除 /'+item.name+' · '+skillTransport()
   chip.setAttribute('aria-label','移除技能 '+item.name)
   chip.onclick=()=>{
    draftSkills=draftSkills.filter(s=>s.id!==item.id)
    renderSkills();sendState();checkpoint();$('#prompt').focus()
   }
  }
  holder.append(chip)
 }
}
function renderSkills(){
 const holder=$('#skillChips')
 if(!holder)return
 skillChips(holder,draftSkills,true)
 for(const bubble of $$('.bubble[data-message]')){
  const items=doc.chat[+bubble.dataset.message]?.skills
  if(!items?.length||bubble.querySelector('.skillChips'))continue
  const row=document.createElement('div');row.className='skillChips'
  bubble.prepend(row);skillChips(row,items)
 }
}
function closeSkills(){
 if($('#skillPicker')){pop.hidden=true;pop.replaceChildren()}
 if(skillMenu){
  skillMenu.input.removeAttribute('aria-activedescendant')
  skillMenu.input.setAttribute('aria-expanded','false')
  skillMenu=null
 }
}
function skillQuery(input){
 const end=input.selectionStart
 if(end!==input.selectionEnd)return null
 const before=input.value.slice(0,end)
 const m=before.match(/(?:^|[\s，。；！？（、]|[\p{Script=Han}])\/([\p{L}\p{N}_:.-]*)$/u)
 if(!m||input.value[end]==='/'||before.split('\n').at(-1).split('`').length%2===0)return null
 return {q:m[1].toLowerCase(),a:end-m[1].length-1,b:end}
}
function drawSkills(menu){
 if(menu!==skillMenu||pop.hidden||!$('#skillPicker')||!menu.input.isConnected)return
 const out=$('#skillResults')
 const q=menu.query.q
 const score=s=>s.name.toLowerCase()===q?0:s.name.toLowerCase().startsWith(q)?1:s.name.toLowerCase().includes(q)?2:3
 const rows=(menu.rows||[]).filter(s=>!draftSkills.some(x=>x.id===s.id)&&
  (score(s)<3||(s.detail+' '+s.source).toLowerCase().includes(q))).sort((a,b)=>score(a)-score(b))
 out.replaceChildren()
 if(!rows.length){
  out.innerHTML='<div class="skillEmpty"></div>'
  out.firstChild.textContent=menu.error||(!menu.rows?'正在读取本机技能…':q?'未找到匹配的技能':'没有更多可选技能')
 }
 menu.matches=rows
 rows.forEach((item,i)=>{
  const button=document.createElement('button')
  button.type='button';button.id='skillOption'+i;button.tabIndex=-1
  button.setAttribute('role','option')
  button.innerHTML='<strong>/'+esc(item.name)+'</strong><small>'+esc(item.source)+'</small>'+(item.detail?'<span>'+esc(item.detail)+'</span>':'')
  button.title=item.name+' · '+item.detail
  button.onmousedown=e=>e.preventDefault()
  button.onmousemove=()=>highlightSkill(menu,i,false)
  button.onclick=()=>selectSkill(menu,i)
  out.append(button)
 })
 const rect=menu.input.closest('.composer').getBoundingClientRect()
 pop.style.removeProperty('top')
 place(pop,rect.right-pop.offsetWidth,rect.top-pop.offsetHeight-5)
 highlightSkill(menu,0,true)
}
function highlightSkill(menu,i,scroll){
 if(!menu.matches?.length)return
 menu.index=(i+menu.matches.length)%menu.matches.length
 const active=$('#skillOption'+menu.index)
 if(!active)return
 $('#skillResults [aria-selected=true]')?.setAttribute('aria-selected','false')
 active.setAttribute('aria-selected','true')
 menu.input.setAttribute('aria-activedescendant',active.id)
 if(scroll)active.scrollIntoView({block:'nearest'})
}
function selectSkill(menu,index){
 const item=menu.matches?.[index],input=menu.input
 if(!item||menu!==skillMenu||!input.isConnected||menu.thread!==mac.thread)return
 const {a,b}=menu.query
 if(!draftSkills.some(s=>s.id===item.id))draftSkills.push({id:item.id,name:item.name})
 input.setRangeText('',a,b,'end')
 draft=input.value
 closeSkills();renderSkills();sendState();checkpoint()
 input.focus({preventScroll:true});reportChatBox()
}
async function filterSkills(input){
 const query=skillQuery(input)
 if(!query){closeSkills();return}
 if(skillMenu?.input===input&&!pop.hidden&&$('#skillPicker')){
  skillMenu.query=query;drawSkills(skillMenu);return
 }
 closeSkills()
 const menu=skillMenu={input,thread:mac.thread,query,index:0}
 pop.innerHTML='<section id="skillPicker"><div class="skillHead"><b>引用技能</b><span>↑↓ 选择　↵ 添加　Esc 关闭</span></div><div id="skillResults" role="listbox" aria-label="已安装的技能"></div><div class="skillFoot">'+esc(skillTransport())+'</div></section>'
 pop.hidden=false
 input.setAttribute('aria-expanded','true')
 drawSkills(menu)
 try{menu.rows=await bridge('skills')}catch(e){menu.error=issue(e)}
 drawSkills(menu)
}
function skillKey(input,e){
 if(e.isComposing||e.keyCode===229||skillMenu?.input!==input||pop.hidden||!$('#skillPicker'))return false
 const menu=skillMenu
 if(e.key==='Escape')closeSkills()
 else if(e.key==='ArrowDown'||e.key==='ArrowUp')highlightSkill(menu,menu.index+(e.key==='ArrowDown'?1:-1),true)
 else if((e.key==='Enter'||e.key==='Tab')&&!e.shiftKey){if(menu.matches?.length)selectSkill(menu,menu.index);else if(menu.rows)closeSkills()}
 else{if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))closeSkills();return false}
 e.preventDefault();e.stopPropagation();return true
}
function bindSkills(){
 const input=$('#prompt'),pick=$('#chatSkills')
 if(skillMenu&&skillMenu.input!==input)closeSkills()
 if(!pick)return
 renderSkills()
 input.setAttribute('aria-autocomplete','list')
 input.setAttribute('aria-controls','skillResults')
 input.onclick=()=>{if(skillMenu?.input===input)filterSkills(input)}
 input.oncompositionend=()=>filterSkills(input)
 pick.onmousedown=e=>e.preventDefault()
 pick.onclick=()=>{
  input.focus()
  if(!skillQuery(input)){
   const at=input.selectionStart
   input.setRangeText((at&&!/\s/u.test(input.value[at-1])?' ':'')+'/',at,at,'end')
   draft=input.value;schedule();sendState()
  }
  filterSkills(input)
 }
}
