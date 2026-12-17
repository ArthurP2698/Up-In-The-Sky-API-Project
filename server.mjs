import http from 'node:http';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {api} from './src/api.mjs';

const files={'/':'../index.html','/index.html':'../index.html','/app.mjs':'app.mjs','/public/geo.mjs':'geo.mjs','/geo.mjs':'geo.mjs','/radar.mjs':'radar.mjs','/style.css':'style.css'};
for(const font of ['Roboto-Regular.ttf','Roboto-Bold.ttf'])files['/fonts/'+font]='fonts/'+font;
for(const file of ['style.css','app.js','rank.js','title.png'])files['/radar/'+file]='../radar/'+file;
for(const file of ['Roboto-Regular.ttf','Roboto-Bold.ttf'])files['/public/fonts/'+file]='fonts/'+file;
const types={js:'text/javascript',png:'image/png',ttf:'font/ttf',html:'text/html',mjs:'text/javascript',css:'text/css'};
const port=Number(process.env.PORT||4173);
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')){
      const result=await api(new Request(url,{method:req.method}));
      res.writeHead(result.status,Object.fromEntries(result.headers));res.end(await result.text());return;
    }
    const file=Object.hasOwn(files,url.pathname)?files[url.pathname]:null;
    if(!file||req.method!=='GET'){res.writeHead(404);res.end('Not found');return}
    const content=await readFile(new URL('./public/'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':types[file.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-store'});res.end(content);
  } catch {res.writeHead(500);res.end('Unable to process this request');}
});
server.listen(port,'127.0.0.1',()=>{
  const address='http://127.0.0.1:'+server.address().port;
  console.log('Skyframe is running at '+address);
  if(process.env.SKYFRAME_OPEN==='1' && process.platform==='darwin'){
    const browser=spawn('open',[address],{stdio:'ignore'});
    browser.on('error',()=>console.log('Open the address above in your browser.'));
  }
});
