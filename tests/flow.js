let report=[]
function check(v,s){ if(!v)throw new Error('FAILED '+s);report.push(s) }
const click=s=>{ const e=$(s);if(!e)throw Error('Missing '+s);e.click() }
const sample=startDocument('同步现象.md',demoText,true)
const originalTask=stamp()
function selectText(txt,occurrence=0){
 const walk=document.createTreeWalker(article,NodeFilter.SHOW_TEXT)
 let node
 while(node=walk.nextNode()){
  let offset=-1
  while((offset=node.textContent.indexOf(txt,offset+1))!==-1){
   if(occurrence-->0)continue
   let range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+txt.length)
   const s=getSelection();s.removeAllRanges();s.addRange(range);seeSelection();return
  }
 }
 throw Error('No text: '+txt)
}
check(validate(doc)&&$$('mark').length===3&&$$('.marker').length===3,'sample loaded')
check($$('math').length>3,'mathml output')
check(!$('#panel').scrollLeft,'panel')
click('#engine');click('[data-index="1"]')
check(who===1&&stamp()===originalTask&&doc.chat.length===2,'switch to Codex keeps discussion and version')
click('#engine');click('[data-index="2"]')
check(who===2&&stamp()===originalTask,'switch to WorkBuddy')
click('#shared');check($('#payload').value.includes(seeds[1][0])&&!$('#payload').value.includes(doc.chat[0].text),'context preview')
click('#closeD');click('#batch')
check($$('ins').length===3&&$$('.card').length===3&&doc.raw===demoText,'preview only')
click('[data-choose="2"]')
check($$('ins').length===2,'deselect second')
click('#apply')
check(doc.raw===demoText.replace(seeds[0][0],seeds[0][2]).replace(seeds[2][0],seeds[2][2])&&validate(doc)&&doc.notes[0].id===2&&$$('.marker').length===1,'apply 1 and 3, preserve 2')
click('#undo')
check(doc.raw===demoText&&doc.notes.length===3&&stamp()===originalTask,'restore original')
click('#apply')
check(doc.rev===2&&doc.notes.length===0&&doc.log.length===3&&validate(doc),'apply all')
click('#undoB')
click('[data-tab="talk"]')
selectText('望着对岸的一棵树')
check(selection.valid&&!tools.hidden,'select plain passage')
click('#mark');$('#bodyText').value='这里再具体一点。';click('#ok')
check(doc.notes.length===4&&validate(doc)&&$$('mark').length===4,'annotation only')
click('#batch')
check(chosen.size===3&&$$('.warning').length===1,'annotation without proposal not auto changed')
click('[data-edit="4"]');$('#newText').value='看着河对岸的榕树';click('#ok')
check(chosen.size===4,'write suggested text')
click('#apply');check(doc.raw.includes('看着河对岸的榕树')&&doc.notes.length===0,'manual text applied')
let raw='# 标题\r\n\r\n苹果梨，苹果梨。\r\n\r\n**粗体**文本 *斜体*。\r\n\r\n> 另一段\r\n\r\n<script>alert(1)</script>\r\n\r\n![a](https://example.invalid/abc.png)\r\n\r\n| 左 | 右 |\r\n|---|---|\r\n| 值 | 7 |\r\n'
await loadFile(new File([raw],'test.md'))
click('#ok')
check(doc.raw===raw&&!$('article script')&&!$('article img')&&$('article table')&&$('article strong'),'local Markdown and no external content')
selectText('苹果梨',1);click('#mark');$('#bodyText').value='只改第二个';click('#ok')
check(doc.notes[0].start===raw.lastIndexOf('苹果梨'),'position repeated phrase')
const patch={version:stamp(),changes:[{id:1,before:'苹果梨',after:'菠萝'}]}
const snap=JSON.stringify(doc)
click('#shared');check(!$('#sendFull').checked&&!$('#payload').value.includes('粗体'),'user text excluded by default')
click('#paste');$('#patch').value=JSON.stringify(patch);click('#parse')
check(chosen.has(1)&&doc.raw===raw&&$('ins').textContent==='菠萝','manual patch import and preview')
click('#apply')
check(doc.raw===raw.replace('苹果梨。','菠萝。'),'precise replacement CRLF')
let bad=false;try{readPatch(JSON.stringify(patch))}catch{bad=true}check(bad,'reject old version')
await loadFile(new File([snap],'test.margin.json'));click('#ok')
check(JSON.stringify(doc)===snap&&validate(doc),'session round trip')
bad=false;try{readPatch(JSON.stringify({...patch,changes:patch.changes.concat(patch.changes)}))}catch{bad=true}check(bad,'reject duplicate change')
bad=false;try{readPatch(JSON.stringify({...patch,changes:[{id:1,before:'梨',after:'苹果'}]}))}catch{bad=true}check(bad,'reject mismatched quote')
selectText('粗体');click('#replace');$('#newText').value='黑体';click('#ok')
click('#batch');click('#apply')
check(doc.raw===raw.replace('粗体','黑体')&&validate(doc),'keep Markdown delimiters')
selectText('另一段');click('#quote')
check(ref==='另一段'&&$('#unquote')&&tab==='talk','quote in conversation')
$('#prompt').value='有几条批注？';$('#prompt').dispatchEvent(new Event('input'));click('#send')
check(!ref&&doc.chat.length===2&&doc.chat[0].ref==='另一段','reference transmitted to local mock')
setDocument(sample);who=0;newReview();$('#toast').hidden=true
return report.join(' • ')
