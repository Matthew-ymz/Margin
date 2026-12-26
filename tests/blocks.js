const out=[]
function check(v,s){if(!v)throw Error(s);out.push(s)}
function sel(first,a,last,b){
 const r=document.createRange();r.setStart(first,a);r.setEnd(last,b)
 const s=getSelection();s.removeAllRanges();s.addRange(r);seeSelection()
 check(!tools.hidden&&selection.valid,'mapped selection')
 $('#mark').click()
}
function enter(text){
 $('#bodyText').value=text
 for(const args of [{isComposing:true},{shiftKey:true}]){
  $('#bodyText').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,...args}))
  if(!dialog.open)throw Error('premature submit')
 }
 $('#bodyText').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
 check(!dialog.open,'Return saves, Shift and IME preserved')
}
const mdText='# 示例\r\n\r\n现在看 **粗体** 和 *斜体*、[链接](a.md) 以及 `代码` 和 $x+y$ 一段文字。\r\n\r\n![光点](img.png)\r\n\r\n另一段，原样保留。\r\n\r\n- 第一项\r\n- 第二项\r\n'
setDocument(startDocument('跨格式.md',mdText))
const p=$('article p [data-src]')
sel(p.firstChild,2,p.lastChild,3)
enter('同时修改多种格式')
check(doc.notes[0].quote==='看 **粗体** 和 *斜体*、[链接](a.md) 以及 `代码` 和 $x+y$ 一段','strong emphasis link code math')
check($$('article mark').length>5&&$$('.marker').length===1,'multisegment annotation single marker')
const img=$('[aria-label="给图片添加批注"]')
check(img&&$$('.addHere').length===6,'buttons for heading, paragraph, image, list')
img.click();enter('换图注')
check(doc.notes[1].quote==='![光点](img.png)'&&$('.pictureMark'),'image Markdown')
$$('[aria-label="给段落添加批注"]')[1].click();enter('检查这一段')
check(doc.notes[2].quote==='另一段，原样保留。','paragraph anchor')
$('#asText').click()
check(sourceMode&&sourceBox.value.includes('**粗体**')&&sourceBox.value.includes('![光点]'),'source display')
sourceBox.value='导语\n\n'+sourceBox.value;sourceBox.dispatchEvent(new Event('input'))
$('#asPage').click()
check(!sourceMode&&doc.raw==='导语\r\n\r\n'+mdText&&validate(doc)&&doc.notes.length===3,'source edit rebases 3 anchors preserves CRLF')
const plus=$$('button[aria-label="给段落添加批注"]')[1]
plus.click();enter('整段也要改')
check(doc.notes[3].quote.startsWith('现在看')&&validate(doc),'overlapping paragraph')
doc.notes[3].after='修改过的段落。';doc.notes[0].after='不同的内容';newReview();accept()
check(doc.notes.length===4,'overlap prevents unsafe apply')
chosen.delete(4);accept()
check(doc.notes.length===3&&validate(doc)&&doc.notes[2].quote.includes('不同的内容'),'rebase parent')
undo()
check(validate(doc)&&doc.notes.length===4,'restore nested')
setDocument(startDocument('段落.md',mdText))
const a=$('article strong').firstChild,b=$$('article p [data-src]')[2].firstChild
sel(a,0,b,3);enter('跨段落')
check(doc.notes[0].quote.startsWith('**粗体**')&&doc.notes[0].quote.endsWith('另一段')&&doc.notes[0].quote.includes('img.png'),'cross-paragraph Markdown')
$('#toast').hidden=true
return out.join(' · ')
