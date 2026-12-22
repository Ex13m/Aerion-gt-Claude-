import {chromium} from 'playwright-core';import http from 'http';import fs from 'fs';import path from 'path';
const root='/home/claude/ours/site',mt={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.mp3':'audio/mpeg'};
const srv=http.createServer((q,s)=>{fs.readFile(path.join(root,decodeURIComponent(q.url.split('?')[0])),(e,b)=>{if(e){s.writeHead(404);s.end();return}s.writeHead(200,{'content-type':mt[path.extname(q.url.split('?')[0])]||'application/octet-stream'});s.end(b)})}).listen(8124);
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
for(const a of process.argv.slice(2)){const [name,qs]=a.split('::'),u=new URLSearchParams(qs),p=await b.newPage({viewport:{width:+u.get('w')||1100,height:+u.get('h')||620}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{const x=m.text();if(!/GL_CLOSE|404/.test(x))console.log(name,x.slice(0,1500))});
await p.goto('http://localhost:8124/t.html?'+qs);try{await p.waitForFunction(()=>document.title=='ok',null,{timeout:120000});await p.screenshot({path:`/home/claude/${name}.jpg`,type:'jpeg',quality:84,timeout:60000})}catch(e){console.log(name,'FAIL',e.message.slice(0,100))}await p.close()}
await b.close();srv.close();
