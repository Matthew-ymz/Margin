const sections=Array.from({length:38},(_,i)=>`## 第 ${i} 节 信号与滤波\n\n这是一段 **带加粗** 和 $\\bar S$ 的正文。${'先看同一个状态，再讨论其他状态。'.repeat(12)}\n\n$$\n\\bar{F}(x, y) = \\int_0^\\infty w(t)F_t(x,y)\\,dt,\\qquad \\bar{\\boldsymbol M}=\\mathbf P\\bar F\\mathbf Q.\\tag{${i}}\n$$\n\n`).join('').replace(/\n/g,'\r\n')
const findL=i=>$$('article h2')[i].getBoundingClientRect().top
setDocument(startDocument('查看公式与定位.md',sections))
await document.fonts.ready
fitMath()
const out=[]
for(const section of [5,19,31]){
 paper.scrollTop+=findL(section)-203
 const anchor=readPosition()
 const orig=paper.scrollTop
 $('#asText').click()
 const cursor=sourceBox.selectionStart
 if(!sourceBox.value.slice(0,cursor).includes('第 '+section+' 节')||sourceBox.value.slice(0,cursor).includes('第 '+(section+1)+' 节'))throw Error('caret '+section)
 const box=sourceBox.getBoundingClientRect()
 const err=Math.abs(center(spanRect(sourceLine(),cursor))-sourceBox.scrollTop+box.top-anchor.y)
 if(err>3)throw Error('vertical offset '+err)
 $('#asPage').click()
 if(Math.abs(orig-paper.scrollTop)>3)throw Error('return drift '+(paper.scrollTop-orig))
 out.push([section,err,paper.scrollTop-orig])
}
$('#asText').click()
sourceBox.scrollTop-=2600
const off=editPosition().offset
$('#asPage').click()
if(Math.abs(readPosition().offset-off)>90)throw Error('return after source scroll '+[readPosition().offset,off])
if($$('.katex-error').length||!document.fonts.check('18px KaTeX_Main'))throw Error('font or formula')
const cases=String.raw`# 公式预览

设 $\bar S=U\setminus S$，并比较 $\bar{A}$、$\bar{F}$、$\bar{\boldsymbol{M}}$ 和 $\overline{ABC}$。

$$
F(x,y)=H(x\mid y),\qquad
\bar F(x,y)=\int_0^\infty w(t)F_t(x,y)\,dt .\tag{4}
$$

> $$
> C_\gamma=\tfrac12\log_2\det(\mathbf I+\gamma\mathbf A),\qquad
> 2\ln 2\left.\frac{\partial\,C_\gamma}{\partial\gamma}\right|_{0^+}=\operatorname{tr}(\mathbf A).
> \tag{3}
> $$

| 记号 | 含义 |
|---|---|
| $\bar S$ | 集合的补集 |
| $2\ln 2\,\partial_\gamma C_\gamma\big|_{0^+}=\operatorname{tr}(\mathbf A)$ | 原点导数 |
| $\|\mathbf A_{12}\|_F^2$ | Frobenius 范数的平方 |

$$
\bar F(x,y)=\int_0^\infty w(t)F_t(x,y)\,dt,\qquad \bar{\boldsymbol M}=\mathbf P\bar F\mathbf Q.
\tag{12}
$$`
setDocument(startDocument('公式.md',cases))
await document.fonts.ready;fitMath()
return {out,formulas:$$('.katex').length,errors:$$('.katex-error').length,display:$$('.formula.display').map(el=>[el.scrollWidth,el.clientWidth]),fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family)}
