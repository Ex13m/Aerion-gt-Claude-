import {chromium} from 'playwright-core';import http from 'http';import fs from 'fs';import path from 'path';
const root='/home/claude/ours';const mt={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.svg':'image/svg+xml','.mp3':'audio/mpeg'};
const srv=http.createServer((q,s)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));fs.readFile(f,(e,b)=>{if(e){s.writeHead(404);s.end();return}s.writeHead(200,{'content-type':mt[path.extname(f)]||'application/octet-stream'});s.end(b)})}).listen(8123);
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
for(const a of process.argv.slice(2)){const [name,qs]=a.split('::');const u=new URLSearchParams(qs);const p=await b.newPage({viewport:{width:+u.get('w')||1200,height:+u.get('h')||700}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(m.type()=='error'||m.type()=='warning')console.log(m.text().slice(0,400))});
await p.goto('http://localhost:8123/view.html?'+qs);await p.waitForFunction(()=>document.title=='ok',null,{timeout:90000});await p.screenshot({path:`/home/claude/${name}.jpg`,type:'jpeg',quality:82});await p.close()}
await b.close();srv.close();
