const sections=Array.from({length:38},(_,i)=>`## 第 ${i} 节 传播与读出\n\n这是一段 **带加粗** 和 $\\bar J$ 的正文。${'先看同一个节点，再讨论其他节点。'.repeat(12)}\n\n$$\n\\bar{\\Phi}(A, J) = \\int_0^\\infty w(t)\\Phi_t(A,J)\\,dt,\\qquad \\bar{\\boldsymbol\\Pi}=D_XD_Y\\bar\\Phi.\\tag{${i}}\n$$\n\n`).join('').replace(/\n/g,'\r\n')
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

设 $\bar J=V\setminus J$，并比较 $\bar{A}$、$\bar{\Phi}$、$\bar{\boldsymbol{\Pi}}$ 和 $\overline{ABC}$。

$$
\Phi(A,J)=I_q(\boldsymbol{x}_A;\boldsymbol{y}_J\mid\boldsymbol{y}_{\bar J}),\qquad
\bar\Phi(A,J)=\int_0^\infty w(t)\Phi_t(A,J)\,dt .\tag{4}
$$

> $$
> \mathrm{EI}_{t,\gamma}=\tfrac12\log_2\det(\mathbf I+\gamma\mathbf K_{2t}),\qquad
> 2\ln 2\left.\frac{\partial\,\mathrm{EI}_{t,\gamma}}{\partial\gamma}\right|_{0^+}=Z(2t).
> \tag{3}
> $$

| 记号 | 含义 |
|---|---|
| $\bar J$ | 目标集合的补集 |
| $2\ln 2\,\partial_\gamma\mathrm{EI}_{t,\gamma}\big|_{0^+}=Z(2t)$ | 原点导数 |
| $\|(\mathbf K_{2t})_{LR}\|_F^2$ | Frobenius 范数的平方 |

$$
\bar\Phi(A,J)=\int_0^\infty w(t)\Phi_t(A,J)\,dt,\qquad \bar{\boldsymbol\Pi}=D_XD_Y\bar\Phi.
\tag{12}
$$`
setDocument(startDocument('公式.md',cases))
await document.fonts.ready;fitMath()
return {out,formulas:$$('.katex').length,errors:$$('.katex-error').length,display:$$('.formula.display').map(el=>[el.scrollWidth,el.clientWidth]),fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family)}
