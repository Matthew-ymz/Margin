const log=[]
function ok(s,msg){if(!s)throw Error(msg);log.push(msg)}
const phrases=Array.from({length:30},(_,i)=>'第'+(i+1)+'段的原句')
const file=phrases.map(p=>'这里是**'+p+'**。').join('\n\n')
setDocument(startDocument('长草稿.md',file))
function pick(el){
 const r=document.createRange();r.selectNodeContents(el.firstChild)
 const sel=getSelection();sel.removeAllRanges();sel.addRange(r)
 document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}))
}
for(const i of [1,0,2]){
 $('#engine').click();$(`[data-index="${i}"]`).click()
 for(let j=0;j<10;j++){
  const k=doc.notes.length
  pick($$('strong')[k])
  if(!dialog.open||!selection.valid)throw Error('select failed '+k)
  $('#bodyText').value='精简这句话'
  $('#has').click()
  $('#newText').value='新句'+(k+1)
  $('#newText').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',metaKey:true,bubbles:true}))
 }
}
ok(doc.raw===file&&validate(doc)&&doc.notes.length===30&&$$('mark').length===30,'30 comments via keyboard, three assistant selections, original retained')
const t=JSON.parse(taskText(false,false,true).split('\n\n').pop())
ok(t.notes.length===30&&t.notes[29].id===30&&!t.markdown,'single batch includes all notes')
$('#batch').click()
ok(chosen.size===30&&$$('ins').length===30,'30 inline previews')
for(let j=2;j<=30;j+=2)$(`[data-choose="${j}"]`).click()
$('#apply').click()
ok(doc.notes.length===15&&validate(doc)&&$$('mark').length===15&&doc.raw===phrases.map((s,i)=>'这里是**'+(i%2?s:'新句'+(i+1))+'**。').join('\n\n'),'odd 15 applied, even 15 reanchored')
$('#batch').click();$('#apply').click()
ok(doc.notes.length===0&&doc.rev===3&&doc.raw===phrases.map((s,i)=>'这里是**新句'+(i+1)+'**。').join('\n\n'),'all 30 merged in two batches')
$('#undo').click();$('#undo').click()
ok(doc.raw===file&&doc.notes.length===30&&doc.rev===1,'two undos recover all original comments')
setDocument(startDocument('test.md','[abc](foo)foo\n\n$x$x\n\n![a](a)a'))
for(const el of $$('[data-src]')){
 const tail=el.lastChild
 if(tail._source!=null&&tail._source!==doc.raw.indexOf(el.parentElement.textContent==='abcfoo'?'foo\n':tail.data==='x'?'x\n':'a',tail.data==='a'?doc.raw.length-1:0))throw Error('wrong repeated offset')
}
ok(true,'ambiguous hidden text excluded')
setDocument(startDocument('同步现象.md',demoText,true));who=2;renderPanel();context()
$('#toast').hidden=true
return log.join(' • ')
