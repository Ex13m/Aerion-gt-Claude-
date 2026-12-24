import {chromium} from 'playwright-core';import http from 'http';import fs from 'fs';import path from 'path';
fs.mkdirSync('shots',{recursive:true});const root=new URL('../../site',import.meta.url).pathname,mt={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.mp3':'audio/mpeg','.woff':'font/woff'};
const srv=http.createServer((q,s)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u=='/')u='/index.html';fs.readFile(path.join(root,u),(e,b)=>{if(e){s.writeHead(404);s.end();return}s.writeHead(200,{'content-type':mt[path.extname(u)]||'application/octet-stream'});s.end(b)})}).listen(8125);
const mob=process.argv[2]=='m',[W,H]=mob?[390,800]:[1200,700];
const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required']});
const c=await b.newContext({viewport:{width:W,height:H},hasTouch:mob,isMobile:mob,reducedMotion:'no-preference'}),p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').split('\n')[1]));p.on('console',m=>{const x=m.text();if(!/GL_CLOSE|404|open-meteo|ERR_/.test(x))console.log('>',x.slice(0,900))});
await p.goto(`http://localhost:8125/?dev&dpr=${mob?1:1}&tier=${mob?0:1}`+(process.env.Q||''));await p.waitForFunction(()=>document.documentElement.dataset.ready,null,{timeout:120000}).catch(e=>console.log('not ready'));
// ручной шаг кадров: останавливаем rAF и рендерим по требованию
for(const a of process.argv.slice(3)){const [n,js,wait]=a.split('::');try{await p.evaluate(js||'0');await p.waitForTimeout(+(wait||2500));await p.screenshot({path:`shots/${n}.jpg`,type:'jpeg',quality:82,timeout:90000})}catch(e){console.log(n,'FAIL',e.message.slice(0,200))}}
await b.close();srv.close();
