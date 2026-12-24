// Собирает data/ из модели и исходных данных долины (репозиторий aerion-gt-2045).
import fs from 'fs';import zlib from 'zlib';import path from 'path';import {pathToFileURL} from 'url';
const src=process.argv[2]||'../aerion-gt-2045/dist',out='site/data',M=src+'/media/';
const js=(f,o)=>{fs.writeFileSync(`${out}/${f}`,JSON.stringify(o));console.log(f,(fs.statSync(`${out}/${f}`).size/1024|0)+' KB')};
const z=b=>zlib.deflateSync(b,{level:9}).toString('base64');
// модель
js('gt.json',{z:z(fs.readFileSync('model/pack.glb'))});fs.copyFileSync('model/aerion-gt.glb','site/aerion-gt.glb');
js('gt-lite.json',{z:z(fs.readFileSync('model/lite.glb'))});
js('glb.json',{z:z(fs.readFileSync('model/aerion-gt.glb'))});
const fj=JSON.parse(fs.readFileSync('model/fit.json'));js('fit.json',{...fj.fit,cage:fj.cage,door:fj.door,size:fj.size});
// рельеф: разности по двум осям, зигзаг, байты по плоскостям
const N=1025,d=new Uint16Array(fs.readFileSync(M+'campiglio.bin').buffer.slice(0)),h=new Uint16Array(fs.readFileSync(M+'campiglio.bin').buffer.slice(0,0));
const raw=fs.readFileSync(M+'campiglio.bin'),H=new Uint16Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)),b=Buffer.alloc(N*N*2);
const at=(r,c)=>r<0||c<0?0:H[r*N+c],p=(r,c)=>at(r,c)-at(r,c-1);
for(let r=0,i=0;r<N;r++)for(let c=0;c<N;c++,i++){const q=(r?p(r,c)-p(r-1,c):p(r,c)),u=(q<<1^q>>31)&65535;b[i]=u&255;b[i+N*N]=u>>8}
js('dem.json',{z:z(b)});
const g=JSON.parse(fs.readFileSync(M+'campiglio.json')),runs=JSON.parse(fs.readFileSync(M+'runs.json'));
js('valley.json',{buildings:g.buildings.map(([h,p])=>[h,p.flat()]),roads:g.roads.map(([k,p])=>[k,p.flat()]),lifts:g.lifts.map(([n,k,p])=>[n,k,p.flat()]),runs:runs.map(([l,k,n,p])=>[l,k,n,p.flat()]),pois:g.pois.map(o=>[...o])});
// экскурсии
const t=JSON.parse(fs.readFileSync(M+'tour.json')),gv=fs.readFileSync(src+'/guide-voice.js','utf8');
const s=gv.indexOf('const english={'),e=gv.indexOf('\n};',s),en=eval('('+gv.slice(s+14,e+2)+')');
const ids=[107,108,109,110,111,113,120,118,119,66,17,14,121,13,122,123,124,112,0,1,2,3,4,5,6,7,8,9];
const names=['Biancaneve','Boch','Pozza vecia','Belvedere','Azzurra','Orso Bruno'];
const blue=names.map(n=>t.findIndex((r,i)=>i>9&&r[0]===n)).filter(i=>i>0);
const tr={};for(const i of [...new Set([...ids,...blue])]){const ru=fs.existsSync(M+`guide-${i}.mp3`),eu=fs.existsSync(M+`guide-en-${i}.mp3`);tr[i]={n:t[i][0],d:t[i][2],ru:t[i][3],en:en[i]||null,a:+ru|eu<<1};
 if(ru)fs.copyFileSync(M+`guide-${i}.mp3`,`site/audio/ru-${i}.mp3`);if(eu)fs.copyFileSync(M+`guide-en-${i}.mp3`,`site/audio/en-${i}.mp3`)}
const sd=await import(pathToFileURL(src+'/short-director.js').href).catch(e=>(console.log(e.message),null));
const st=await import(pathToFileURL(src+'/showtiming.js').href),se=await import(pathToFileURL(src+'/showtiming-en.js').href);
js('tours.json',{tracks:tr,blue,lakes:sd&&{stops:sd.stops,cues:sd.cues,en:en.campiglio}});
js('show.json',{ru:st.chapters,en:se.chapters||Object.values(se)[0]});
for(const [a,c] of [['presentation.mp3','show-ru.mp3'],['presentation-en.mp3','show-en.mp3'],['campiglio-flight.mp3','lakes-ru.mp3'],['guide-en-campiglio.mp3','lakes-en.mp3'],['Golden-Dolomites.mp3','music.mp3']])fs.copyFileSync(M+a,'site/audio/'+c);
const i18=JSON.parse(fs.readFileSync(src+'/i18n-en.json'));js('en-base.json',i18);
