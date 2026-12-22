import {chromium} from 'playwright-core';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:760}});
p.on('pageerror',e=>console.log('ERR',e.message.slice(0,200)));
await p.goto('http://localhost:8099/',{waitUntil:'load',timeout:60000});
await p.waitForTimeout(15000);
const ids=await p.evaluate(()=>[...document.querySelectorAll('section,[id]')].filter(e=>e.tagName==='SECTION').map(e=>[e.id,Math.round(e.getBoundingClientRect().top+scrollY),Math.round(e.offsetHeight)]));
console.log(JSON.stringify(ids));
const H=await p.evaluate(()=>document.documentElement.scrollHeight);console.log(H);
await p.screenshot({path:'/home/claude/o_0.jpg',type:'jpeg',quality:70,timeout:90000});
let i=1;for(const [id,top] of ids.slice(1)){await p.evaluate(y=>scrollTo(0,y),top);await p.waitForTimeout(2500);try{await p.screenshot({path:`/home/claude/o_${i}.jpg`,type:'jpeg',quality:60,timeout:60000})}catch(e){console.log('fail',id)}i++}
await b.close();
