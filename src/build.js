// node src/build.js
const fs = require('fs')
const read = f => fs.readFileSync(__dirname + '/' + f, 'utf8')
const libs = ['markdown-it','katex','diff'].map(f=>'/* '+read('vendor/'+f+'.LICENSE')+' */\n'+read('vendor/'+f+'.min.js')).join(';\n')
const mathStyle=read("vendor/katex.min.css").replace(/src:url\((fonts\/[^)]+\.woff2)\)[^}]+/g,(_,path)=>{
 const blob=fs.readFileSync(__dirname+'/vendor/'+path).toString('base64')
 return 'src:url(data:font/woff2;base64,'+blob+') format("woff2")'
})
const native=process.argv.includes('--mac')
if(native)fs.writeFileSync(__dirname+'/../.build/NoteIndex.js',read('vendor/markdown-it.min.js')+';\n'+read('note-index.js'))
const app = 'const desktop='+native+';\n'+(native?'const includedModels='+JSON.stringify(JSON.parse(read('provider-models.json')))+';\n':'')+['art.js','reader.js','academic.js','blocks.js','position.js','symbols.js','terms.js','termbook.js','termcard.js','appendices.js','reading.js','comment-images.js','chat-files.js','ui.js','sidebar.js','images.js',...(native?['skills.js','sessions.js','models.js','project.js','legacy-review.js','outcomes.js','auto.js','storage.js','print.js','external.js','review.js','chat-edit.js','jobs.js','term-ai.js','note-links.js','recovery.js','native.js']:[])].map(read).join('\n')
const html=read('page.html').replace('/*STYLES*/',()=>mathStyle+'\n'+read('style.css')+read('math.css')+read('blocks.css')+(native?read('native.css')+read('models.css')+read('note-links.css'):'')+read('reading.css')+read('terms.css')+read('images.css')+read('comment-images.css')+read('chat-files.css')+(native?read('skills.css'):'')+read('sidebar.css')+read('print.css')).replace('/*VENDOR*/',()=>libs.replace(/<\/script/gi,'<\\/script')).replace('/*APP*/',()=>app.replace(/<\/script/gi,'<\\/script'))
fs.writeFileSync(__dirname+(native?'/../.build/Margin.html':'/../Margin.html'),html)

