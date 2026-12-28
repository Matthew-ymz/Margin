nativeReceive(sample)
const check=(ok,why)=>{if(!ok)throw Error(why)}
mac.project={name:'Example',selector:'folder:test',agents}
doc.chat=[{from:-1,text:'从前的闲聊'}]
doc.pins=[]
const long='序言\n\n'+('很长的非目标段落。\n\n'.repeat(9000))+'## 传播\n\n相同的原句。相同的原句。\n\n这里放图。\n\n结尾。\n'
const base=startDocument('示例.md',long)
base.chat=doc.chat;base.next=3
base.notes=[{start:long.lastIndexOf('相同的原句。'),id:1,quote:'相同的原句。',body:'精简这一句。'},{start:long.indexOf('这里放图。'),id:2,quote:'这里放图。',body:'按公式画一张图，替换此处。'}]
doc=base
const prompt=prepare('batch','')
check(prompt.text.length<190&&prompt.drawing&&!prompt.shortened&&!prompt.blocked,'prompt length')
check(!/version|chat|recent|startUTF16|从前的闲聊|很长的非目标/.test(prompt.text)&&prompt.text.includes('第 2 处')&&prompt.text.includes('nature-figure'),'readable message')
const q=prepare('question','这段在说什么？')
check(q.text==='这段在说什么？','brief question')
const version=stamp()
const req={version,provider:1}
const targets=new Set([1,2])
const rejects=async(raw)=>{
 try{await fileChanges(raw,req,targets);return false}catch{return true}
}
check(await rejects(long.replace('这里放图。','```text\n       ^\n---------\n```')),'reject character chart')
check(await rejects(long.replace('这里放图。','![图](figures/missing.png)')),'reject missing PNG')
base.notes.pop()
const rev=long.replace('相同的原句。相同的原句。','相同的原句。第二句。')
const got=await fileChanges(rev,{version:stamp(),provider:1},new Set([1]))
check(got.next.raw===rev&&!got.next.notes.length,'whole draft diff')
check(await rejects(rev),'stale version')
const wide=rev.replace('序言','一并更新的序言')
const expanded=await fileChanges(wide,{version:stamp(),provider:1},new Set([1]))
check(expanded.next.raw===wide&&expanded.edits.length===2,'accept associated changes outside quoted lines')
nativeReceive(sample)
return 'OK, brief, repeated quote, image validation, stale and expanded edits'
