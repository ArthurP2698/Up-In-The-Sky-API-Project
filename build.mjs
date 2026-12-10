// Build a standalone Worker from the same API and browser files used by the local server.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const names=['index.html','style.css','geo.mjs','radar.mjs','app.mjs'];
const assets={};
for(const name of names)assets['/'+name]=await read('./public/'+name);
const fonts={};
for(const name of ['Roboto-Regular.ttf','Roboto-Bold.ttf']){
  fonts['/fonts/'+name]=(await readFile(new URL('./public/fonts/'+name,import.meta.url))).toString('base64');
}
const geo=assets['/geo.mjs'].replace(/^export /gm,'');
const api=(await read('./src/api.mjs')).replace(/^import .*;\n/m,'').replace(/^export /gm,'');
const worker='const fonts='+JSON.stringify(fonts)+';\n'+geo+'\n'+api+'\nconst assets='+JSON.stringify(assets)+';\n'+`
export default {
  async fetch(request) {
    const path=new URL(request.url).pathname;
    if (path.startsWith('/api/')) return api(request);
    const key=path==='/'?'/index.html':path;
    if(Object.hasOwn(fonts,key) && ['HEAD','GET'].includes(request.method)){
      const bytes=Uint8Array.from(atob(fonts[key]),c=>c.charCodeAt(0));
      return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':'font/ttf'}});
    }
    if (!Object.hasOwn(assets,key) || !['GET','HEAD'].includes(request.method)) return new Response('Not found',{status:404});
    const ext=key.split('.').pop(),type={html:'text/html',mjs:'text/javascript',css:'text/css'}[ext];
    return new Response(request.method==='HEAD'?null:assets[key],{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-cache'}});
  }
};`;
const out=new URL('./dist/server/',import.meta.url);
await mkdir(out,{recursive:true});
await writeFile(new URL('index.js',out),worker);
