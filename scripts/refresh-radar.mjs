import {readFile,writeFile} from 'node:fs/promises';
import {api} from '../src/api.mjs';
import {nearby} from '../radar/rank.js';
const file='data/new-york.json';
const response=await api(new Request('https://localhost/api/traffic?lat=40.75&lon=-73.98'));
if(!response.ok)throw Error('Position providers unavailable');
const data=await response.json();
const nearest=nearby(data.planes,{lat:40.7549,lon:-73.984})[0];
let previous={};
try{previous=JSON.parse(await readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
const now=Date.now();
const month=new Date().toISOString().slice(0,7);
const routes=Object.fromEntries(Object.entries(previous.routes??{}).filter(([,r])=>now-r.stamp<86400000));
let used=previous.month===month?previous.used:0;
let lastAttempt=previous.lastAttempt??0;
const key=process.env.AVIATIONSTACK_API_KEY;
const call=nearest?.callsign;
if(key && /^[A-Z0-9]{2,8}$/.test(call??'') && !routes[call] && used<90 && now-lastAttempt>8*3600000){
  used++;lastAttempt=now;
  try{
    const url=new URL('https://api.aviationstack.com/v1/flights');
    url.search=new URLSearchParams({access_key:key,flight_icao:call,flight_status:'active',limit:'10'});
    const res=await fetch(url,{signal:AbortSignal.timeout(10000)});
    const body=await res.json();
    const flight=body.data?.find(f=>f.flight?.icao===call && f.departure?.iata && f.arrival?.iata);
    if(flight)routes[call]={stamp:now,label:flight.departure.iata+' → '+flight.arrival.iata+' · Aviationstack'};
    console.log(flight?'Aviationstack route matched':'Aviationstack returned no matching route (HTTP '+res.status+')');
  }catch{console.log('Aviationstack route request unavailable')}
}
await writeFile(file,JSON.stringify({...data,month,used,lastAttempt,routes}));
console.log('Position source:',data.source,'Nearest:',call??'none',nearest?.distance?.toFixed(1)??'—','mi');
