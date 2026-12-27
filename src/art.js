'use strict'
const paths={
 clipFile:'M20 11.2 11.5 20A6 6 0 0 1 3 11.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L14 6.3',
 picture:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 17l6-6 5 5 3-3 4 4M16 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 chain:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.8 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.8-1.8',
 folder:'M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v2M3 7v12h17l2-9H6l-3 9',
 file:'M5 3h9l5 5v13H5z M14 3v6h5M9 13h6M9 17h5',down:'m7 10 5 5 5-5',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.4M3 12h.4M3 18h.4',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',side:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM15 4v16',
 undo:'m9 5-6 6 6 6M3 11h11q6 0 7 8',note:'M5 4h14q2 0 2 2v10q0 2-2 2h-9l-6 4v-4q-1 0-1-2V6q0-2 2-2ZM8 9h8M8 13h5',
 pen:'m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4',quote:'M4 14c0-5 2-7 6-8v3q-3 1-3 4h3v5H4ZM14 14c0-5 2-7 6-8v3q-3 1-3 4h3v5h-6Z',
 x:'m6 6 12 12M18 6 6 18',ok:'m5 12 5 5L20 6',send:'M12 20V4m-7 7 7-7 7 7',arrow:'M4 12h16m-6-6 6 6-6 6',jump:'M6 18 18 6M6 6h12v12',
 stack:'m12 3 10 5-10 5L2 8zM3 12l9 5 9-5M3 16l9 5 9-5',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
 lock:'M7 10V8a5 5 0 1 1 10 0v2M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM12 14v3',
 copy:'M9 9h11v12H9zM15 6V3H4v13h2',pin:'m15 3 6 6-3 1-4 5-1 4-8-8 4-1 5-4zM9 15l-6 6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 restore:'M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v6l4 1',focus:'M4 9V4h5M15 4h5v5M4 15v5h5m6 0h5v-5',
}
const icon=k=>`<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
const names=['Antigravity','Codex','WorkBuddy']
function avatar(id){
 const art=[
  '<path d="M4 19C8 19 9 5 12 5s4 14 8 14" fill="none" stroke="currentColor" stroke-width="3.3" stroke-linecap="round"/>',
  '<path d="m5 7 5 5-5 5m7 0h7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  '<path d="m4 6 4 12 4-8 4 8 4-12" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
 ]
 return `<span class="avatar a${id}"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">${art[id]}</svg></span>`
}
// Original phase-wheel illustration. Identical radii on each side, different angles.
function wheels(){
 let rng=133;
 const random=()=>((rng=(48271*rng)%2147483647)/2147483647)
 let s=`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="196" viewBox="0 0 720 196" role="img" aria-label="十二只萤火虫的相位示意。左图散布在一圈中，右图集中在接近十二点的位置。">
 <defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#101f3d"/><stop offset="1" stop-color="#204554"/></linearGradient>
 <radialGradient id="glow"><stop stop-color="#ffffcb"/><stop offset=".18" stop-color="#ffe574" stop-opacity=".8"/><stop offset=".56" stop-color="#ffc842" stop-opacity=".18"/><stop offset="1" stop-color="#ffc935" stop-opacity="0"/></radialGradient>
 </defs><rect width="720" height="196" fill="url(#sky)"/>`
 for(let i=0;i<145;i++) s+=`<circle cx="${(random()*720).toFixed(1)}" cy="${(random()*166).toFixed(1)}" r="${(.25+random()*.65).toFixed(1)}" opacity="${(.1+random()*.43).toFixed(2)}" fill="#c3e6f6"/>`
 for(let j=0;j<3;j++){
  let y=165+j*11
  let d=`M0 196`
  for(let x=0;x<=720;x+=6) d+=`L${x} ${(y-10*Math.sin(x*.017+j)-random()*(7+(j===0?16:8)*Math.cos(x*.017)**2)).toFixed(1)}`
  s+=`<path d="${d}L720 196Z" fill="${['#183546','#132d40','#10243a'][j]}"/>`
 }
 for(let i=0;i<56;i++){
  const x=random()*720, y=110+random()*80
  if(Math.abs(x-180)<96||Math.abs(x-540)<96) continue
  s+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(random()*4+1.5).toFixed(1)}" fill="url(#glow)" opacity=".65"/>`
 }
 s+='<path stroke="#ceeeff" opacity=".25" stroke-dasharray="2 5" d="M360 28v140"/>'
 for(const side of [0,1]){
  s+=`<g transform="translate(${side?540:180} 83)"><circle r="59" fill="none" stroke="#aec8e6" opacity=".55"/><circle r="37" fill="none" stroke="#c2deed" stroke-dasharray="2 5" opacity=".35"/>`
  for(let i=0;i<60;i++) s+=`<path d="M0 -64v${i%5?2:5}" transform="rotate(${i*6})" stroke="#bfd7f5" opacity="${i%5?.35:.85}"/>`
  const angles=side?[-35,-27,-21,-16,-9,-1,5,11,17,20,28,35]:[-163,-129,-104,-85,-42,-15,20,51,79,103,134,168]
  angles.forEach((a,i)=>{
   let r=side?[55,46,62,52,57,48,61,51,43,61,52,58][i]:[53,57,47,56,51,57,49,52,56,51,58,48][i]
   s+=`<g transform="rotate(${a})"><path d="M0 0V-${r}" stroke="#fbde91" opacity=".25"/><circle cy="-${r}" r="13" fill="url(#glow)"/><circle cy="-${r}" r="2.45" fill="#fff9b5"/></g>`
  })
  s+=`<circle r="2" fill="#dcf1fe"/><text text-anchor="middle" fill="#e5efff" y="90" font-size="13" letter-spacing="2" font-family="sans-serif">${side?'相位集中':'相位分散'}</text></g>`
 }
 return s+'</svg>'
}
const figure = wheels()
const demoText=String.raw`# 萤火虫怎样对上节拍？

想象你站在河边，望着对岸的一棵树。起初，枝叶间的光点零零落落。过了一会儿，整棵树一起亮了，又一起暗了。一定有一只萤火虫在领着大家闪。

## 先看两只萤火虫

把每只萤火虫想成一只小钟。指针走完一圈，它就闪一次。只要两只钟走得一样快，它们就会同时闪光。

![图 1　每个光点代表一只萤火虫，角度表示它在一个闪光周期中的位置。](phase.svg)

## 从两只到一群

现在，让每只萤火虫在看见伙伴闪光时，稍稍调整自己的节拍。走得快的等一等，走得慢的赶一赶。只要彼此有影响，最后就能对上节拍。

## 怎样量出同步程度？

我们可以把每根指针看成一支长度为 1 的箭头。把这些箭头相加，再除以萤火虫的数量 $N$，就得到一支平均箭头。它的长度 $R$ 是衡量相位集中程度的一种办法。

$$
R = \left| \frac{1}{N}\sum_{j=1}^{N} e^{i\theta_j} \right|
$$

这里，$\theta_j$ 是第 $j$ 只萤火虫的相位。所有指针同向时，$R=1$。如果一半指针朝上、一半朝下，两组恰好抵消，$R=0$。这个例子也提醒我们，平均箭头很短，群体内部仍可能有各自同步的小群。

> 回到河边。仅凭整棵树同时亮起的那一刻，我们能知道这些萤火虫是怎样协调的吗？
`
const seeds=[
 ['一定有一只萤火虫在领着大家闪。','改成问句，先别假定有领头者。','是谁在给它们打拍子呢？'],
 ['只要两只钟走得一样快，它们就会同时闪光。','同频不等于同相，补个反例。','两只钟即使走得一样快，指针也可能始终相差半圈。这样，两只萤火虫就会轮流闪光。'],
 ['只要彼此有影响，最后就能对上节拍。','说清楚调整太弱时会怎样。','如果调整的幅度太小，抵不过它们天生的快慢差异，彼此的节拍就会再次错开。']
]
