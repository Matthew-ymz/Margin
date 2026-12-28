// Runs in an isolated JSContext on the native index queue. Only the title
// and local link metadata leave the parser. Markdown is always passed as data.
const parser=markdownit({html:false,linkify:false})
const normalLink=parser.validateLink
parser.validateLink=s=>normalLink(s)||/^file:\/\/\/(?!\/)/i.test(s)
function inspectNote(text){
 // For reports without local destinations, parse only the title.
 const body=text.replace(/^\uFEFF?---[ \t]*\r?\n(?=[^\r\n:]+:)[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*\r?\n/,'')
 const hasLinks=body.includes('[')&&/(?:\.|%2e)(?:md|markdown|mdown)\b/i.test(body)
 const tokens=parser.parse(hasLinks?body:(body.match(/^ {0,3}#{1,6}\s+.+$/m)?.[0]||''),{})
 let title=''
 const links=[]
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i]
  if(t.type!=='inline')continue
  if(!title&&tokens[i-1]?.type==='heading_open'){
   title=t.children.map(c=>c.content).join('').trim().slice(0,180)
  }
  let href=null,label=''
  for(const c of t.children){
   if(c.type==='link_open'){href=c.attrGet('href');label=''}
   else if(c.type==='link_close'){
    if(href&&href[0]!=='#'&&!/^(?:https?:|\/\/)/i.test(href))links.push({href,label:label.trim().slice(0,180)})
    href=null
   }else if(href)label+=c.content
  }
 }
 return {title,links}
}

// Only emit source ranges for destinations accepted by markdown-it. Rendered
// labels, code examples, image syntax, HTML and front matter remain untouched.
const linkParser=markdownit({html:true,linkify:false})
linkParser.validateLink=parser.validateLink
function destinationAt(text,pos,limit){
 while(pos<limit&&/[ \t\n]/.test(text[pos]))pos++
 const parsed=linkParser.helpers.parseLinkDestination(text,pos,limit)
 if(!parsed.ok)return
 const angle=text[pos]==='<'?1:0
 return {pos:pos+angle,raw:text.slice(pos+angle,parsed.pos-angle),href:linkParser.normalizeLink(parsed.str)}
}
for(const name of ['link','autolink']){
 const rule=linkParser.inline.ruler.__rules__.find(r=>r.name===name).fn
 linkParser.inline.ruler.at(name,(state,silent)=>{
  const start=state.pos,index=state.tokens.length
  const ok=rule(state,silent)
  if(!ok||silent)return ok
  const token=state.tokens.slice(index).find(c=>c.type==='link_open')
  if(token?.type!=='link_open')return ok
  if(name==='autolink'){
   token.destination={pos:start+1,raw:state.src.slice(start+1,state.pos-1),href:token.attrGet('href')}
  }else{
   const end=state.md.helpers.parseLinkLabel(state,start,true)
   if(end>start&&state.src[end+1]==='('&&state.src[state.pos-1]===')'){
    const d=destinationAt(state.src,end+2,state.pos-1)
    if(d&&d.href===token.attrGet('href'))token.destination=d
   }
  }
  return ok
 })
}
const referenceRule=linkParser.block.ruler.__rules__.find(r=>r.name==='reference').fn
linkParser.block.ruler.at('reference',(state,start,end,silent)=>{
 const ok=referenceRule(state,start,end,silent)
 if(ok&&!silent){
  // Definitions are consumed by the block parser and have no inline token.
  // Use its line offsets, including indentation and quote/list prefixes.
  let colon=false
  for(let i=start;i<state.line;i++){
   const lo=state.bMarks[i]+state.tShift[i],hi=state.eMarks[i]
   const line=state.src.slice(lo,hi)
   let pos=0
   if(!colon){
    const label=line.match(/^(?:\\.|[^\\\]])*\]:/)
    if(!label)continue
    pos=label[0].length;colon=true
   }
   const d=destinationAt(line,pos,line.length)
   if(!d)continue
   state.env.defs.push({...d,line:i,column:lo-state.env.starts[i]+d.pos})
   break
  }
 }
 return ok
})
function noteDestinations(raw){
 if(!/(?:\.|%2e)(?:md|markdown|mdown)\b/i.test(raw))return []
 const header=raw.match(/^\uFEFF?---[ \t]*\r?\n(?=[^\r\n:]+:)[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*\r?\n/)?.[0]||raw.match(/^\uFEFF/)?.[0]||''
 const body=raw.slice(header.length),lines=body.split(/\r\n?|\n/),starts=[0],offsets=[header.length]
 for(const m of body.matchAll(/\r\n?|\n/g)){
  starts.push(starts.at(-1)+lines[starts.length-1].length+1)
  offsets.push(header.length+m.index+m[0].length)
 }
 const env={starts,defs:[]},tokens=linkParser.parse(body,env),out=[]
 function add(d,line,column){
  if(!d.raw||/^(?:https?:|\/\/|#)/i.test(d.href))return
  const at=offsets[line]+column
  if(raw.startsWith(d.raw,at))out.push({at,raw:d.raw,href:d.href})
 }
 for(const d of env.defs)add(d,d.line,d.column)
 let row=null,cursor=0
 for(const t of tokens){
  if(t.type==='tr_open'){row=t.map;cursor=0}
  if(t.type==='tr_close')row=null
  if(t.type!=='inline'||!(t.map||row)||!t.content)continue
  const first=(t.map||row)[0]
  const parts=t.content.split('\n')
  const columns=parts.map((part,i)=>(lines[first+i]||'').indexOf(part,row?cursor:0))
  if(row&&columns[0]>=0)cursor=columns[0]+parts[0].length
  let i=0,start=0
  for(const token of t.children){
   const d=token.destination
   if(!d)continue
   while(i+1<parts.length&&start+parts[i].length<d.pos){start+=parts[i].length+1;i++}
   if(columns[i]>=0)add(d,first+i,columns[i]+d.pos-start)
  }
 }
 return out.sort((a,b)=>a.at-b.at)
}
