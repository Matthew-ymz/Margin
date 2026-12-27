// Match TeX atoms, not substrings of commands or KaTeX's duplicated HTML.
// Keep case and accents (xi/Xi, J/bar J) distinct.
const greekNames='alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho varsigma sigma tau upsilon phi chi psi omega'.split(' ')
const greekLetters='αβγδεζηθικλμνξοπρςστυφχψω'
function unmath(s){
 return s.trim().replace(/^\${1,2}([\s\S]+?)\${1,2}$|^\\\(([\s\S]+)\\\)$|^\\\[([\s\S]+)\\\]$/,(_,a,b,c)=>a||b||c).trim()
}
const symbolCache=new Map()
function symbolsOf(s){
 const cached=symbolCache.get(s)
 if(cached)return cached
 const units=unmath(s).replace(/\\(?:text|operatorname|begin|end|tag|label)\s*\{[^{}]*\}/g,' ')
  .replace(/\\(?:left|right|big|Big|quad|qquad|,|;|!|:| )(?=[^a-zA-Z]|$)/g,'')
  .replace(/[α-ωΑ-Ω]/g,v=>{
   const name=greekNames[greekLetters.indexOf(v.toLowerCase())]
   return name?'\\'+(v===v.toUpperCase()?name[0].toUpperCase()+name.slice(1):name)+' ':v
  })
  .match(/\\[a-zA-Z]+|\\.|[^\s]/gu)||[]
 // Parse simple groups, font changes and scripts into atomic keys. Never
 // flatten the argument of a fraction or a function name into an identifier.
 let i=0
 const styles=/^\\(?:mathbf|boldsymbol|mathit|mathcal|mathbb|mathsf|mathrm|bm|bar|overline|hat|tilde|vec|widehat|mathscr)$/
 function atom(level){
  const x=units[i++]
  if(x==='{'&&level<36){
   const inner=[]
   while(i<units.length&&units[i]!=='}')inner.push(atom(level+1))
   if(units[i]==='}')i++
   return inner.length===1?inner[0]:'{'+inner.join(' ')+'}'
  }
  if(styles.test(x)&&i<units.length&&level<36)return x+'('+atom(level+1)+')'
  return x
 }
 const tokens=[]
 while(i<units.length){
  if(units[i]==='{'||units[i]==='}'){i++;continue}
  const value=atom(0)
  if(value==='_'&&tokens.length&&i<units.length)tokens[tokens.length-1]+='_'+atom(0)
  else tokens.push(value)
 }
 if(symbolCache.size>=4000)symbolCache.clear()
 symbolCache.set(s,tokens)
 return tokens
}
const symbolKey=tex=>'math:'+symbolsOf(tex).join(' ')
function glossarySymbols(tex){
 // For a defining equation, index only the left-hand symbol(s).
 const lhs=unmath(tex).split(/:=|=|\\(?:equiv|coloneqq|triangleq|in)\b/)[0].trim()
 if(!lhs||lhs.length>120)return []
 let depth=0,from=0
 const out=[]
 for(let i=0;i<=lhs.length;i++){
  if('({['.includes(lhs[i]))depth++
  if(')}]'.includes(lhs[i]))depth--
  if(i===lhs.length||(!depth&&/[,，、]/.test(lhs[i]))){
   const part=lhs.slice(from,i).trim()
   if(part&&/[A-Za-zα-ωΑ-Ω]/.test(part)&&!/[=<>+&]|\\(?:frac|sum|int|partial|prod|begin|end|tag)\b/.test(part))out.push(part)
   from=i+1
  }
 }
 return out
}
function indexSymbols(){
 const leads=new Map()
 for(const [id,entry] of definitions){
  if(!id.startsWith('math:')||termBook.ignored.includes(entry.id))continue
  const parts=id.slice(5).split(' ')
  if(!leads.has(parts[0]))leads.set(parts[0],[])
  leads.get(parts[0]).push({parts,entry})
 }
 for(const items of leads.values())items.sort((a,b)=>b.parts.length-a.parts.length)
 return tex=>{
  const matches=new Set(),parts=symbolsOf(tex)
  for(let i=0;i<parts.length;i++){
   const key=parts[i]
   const choices=leads.get(key)
   const hit=choices?.find(x=>x.parts.every((v,k)=>parts[i+k]===v))
   if(hit){matches.add(hit.entry);i+=hit.parts.length-1}
   else if(key.includes('_')){
    const base=leads.get(key.split('_')[0])?.find(x=>x.parts.length===1)
    if(base)matches.add(base.entry)
   }
  }
  return [...matches]
 }
}
function texOf(el){return el.querySelector('annotation')?.textContent||el.querySelector('.katex-error')?.textContent||''}
function annotateSymbols(){
 const match=indexSymbols()
 for(const formula of article.querySelectorAll('.formula')){
  if(formula.closest(skipTerms)||formula.classList.contains('definesTerm'))continue
  const entries=match(texOf(formula))
  if(!entries.length)continue
  formula._entries=entries
  formula.tabIndex=0
  formula.classList.add('termFormula')
  formula.setAttribute('aria-haspopup','dialog')
  formula.setAttribute('aria-description','点击查阅符号含义')
 }
}
