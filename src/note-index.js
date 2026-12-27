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
