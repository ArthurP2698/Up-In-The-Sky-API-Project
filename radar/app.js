import {nearby} from './rank.js?v=routes-range-1';
const element = id => document.getElementById(id);
const show = (id,value) => { element(id).textContent=value; };
const endpoint = location.hostname.endsWith('.github.io')
  ? 'https://skyframe-overhead-radar-qc.spryelm132.chatgpt.site/api/traffic' : '/api/traffic';
let point, generation=0, timer, request, gpsToken=0, reports=[];
let lastRouteFetch=0, radius=25, snapshotTime=0, publishedRoutes={};
const snapshotUrl='https://api.github.com/repos/ArthurP2698/Up-In-The-Sky-API-Project/contents/new-york.json?ref=radar-data';
const worldUrl='https://raw.githubusercontent.com/ArthurP2698/Up-In-The-Sky-API-Project/radar-data/world.json';
let worldCache, worldFetched=0;
async function deviceSnapshot(signal){
  if(!worldCache || Date.now()-worldFetched>60000){
    const result=await fetch(worldUrl,{signal,cache:'no-cache'});
    if(!result.ok)throw Error();
    worldCache=await result.json();worldFetched=Date.now();
  }
  if(!Number.isFinite(worldCache.stamp) || Date.now()-worldCache.stamp>3600000)throw Error();
  return worldCache;
}
const routeCache=new Map();
let selectedCallsign='';
function airportLabel(airport){
  const code=airport?.iata_code || airport?.icao_code;
  const name=airport?.municipality || airport?.name;
  return code && name ? name+' ('+code+')' : name || code;
}
async function lookupRoute(callsign){
  try {
    const response=await fetch('https://api.adsbdb.com/v0/callsign/'+encodeURIComponent(callsign),{
      signal:AbortSignal.timeout(8000),referrerPolicy:'no-referrer'
    });
    if(response.status===404)return 'No reported route available.';
    if(!response.ok)throw Error();
    const route=(await response.json()).response?.flightroute;
    const from=airportLabel(route?.origin), to=airportLabel(route?.destination);
    return from && to ? from+' → '+to : 'No reported route available.';
  }catch{return 'Route lookup temporarily unavailable.'}
}
function updateRoute(plane){
  const callsign=plane?.callsign?.trim().toUpperCase() || '';
  selectedCallsign=callsign;
  const reported=publishedRoutes[callsign];
  if(reported && Date.now()-reported.stamp<86400000){show('route',reported.label);return}
  if(!/^[A-Z0-9]{2,8}$/.test(callsign)){
    show('route',plane?'No reported route available.':'—');return;
  }
  const cached=routeCache.get(callsign);
  if(cached && cached.expires>Date.now()){
    if(element('route').textContent!==cached.label)show('route',cached.label);
    return;
  }
  if(routeCache.size>=128)routeCache.delete(routeCache.keys().next().value);
  const entry={label:'Looking up route…',expires:Date.now()+60000};
  routeCache.set(callsign,entry);show('route',entry.label);
  lookupRoute(callsign).then(label=>{
    entry.label=label;
    entry.expires=Date.now()+(label.startsWith('Route lookup')?60000:600000);
    if(selectedCallsign===callsign && !publishedRoutes[callsign])show('route',label);
  });
}
function rangeMessage(count){
  if(snapshotTime){show('message','Recorded positions. Distances are as of '+new Date(snapshotTime).toLocaleTimeString()+'.');return}
  show('message',count?'Showing the closest reported aircraft within '+radius+' miles.':'No recent aircraft reported within '+radius+' miles. Scanning again shortly.');
}
function draw() {
  const planes=point ? nearby(reports,point,snapshotTime||Date.now(),radius) : [];
  const markers=document.createDocumentFragment();
  for (const [i,p] of planes.entries()) {
    const marker=document.createElement('span'), angle=p.bearing*Math.PI/180;
    marker.className=i===0?'marker near':'marker';
    const icon=document.createElement('i');
    icon.setAttribute('aria-hidden','true');
    icon.style.setProperty('--heading',(p.track??0)+'deg');
    const label=document.createElement('small');
    label.textContent=p.callsign||p.registration||p.id;
    marker.classList.toggle('west-label',p.distance*Math.sin(angle)>radius/2);
    marker.append(icon,label);
    marker.style.left=(50+50*p.distance/radius*Math.sin(angle))+'%';
    marker.style.top=(50-50*p.distance/radius*Math.cos(angle))+'%';
    markers.append(marker);
  }
  element('markers').replaceChildren(markers);
  const p=planes[0];
  updateRoute(p);
  show('flight',p ? p.callsign||p.registration||p.id : point?'No current report':'Waiting for location');
  show('model',p?.model||'—');
  show('distance',p?p.distance.toFixed(1)+' mi':'—');
  show('direction',p?['N','NE','E','SE','S','SW','W','NW'][Math.round(p.bearing/45)%8]+' · '+Math.round(p.bearing)%360+'°':'—');
  show('altitude',Number.isFinite(p?.altitude)?Math.round(p.altitude).toLocaleString()+' ft':'—');
  show('speed',Number.isFinite(p?.speed)?Math.round(p.speed)+' kt':'—');
  return planes.length;
}
async function scan() {
  if(!point || request || document.hidden) return;
  const token=generation, controller=new AbortController(); request=controller;
  const timeout=setTimeout(()=>controller.abort(),25000);
  try {
    const params=new URLSearchParams({lat:point.lat.toFixed(2),lon:point.lon.toFixed(2)});
    let data, fallback=false;
    try{
    const response=await fetch(endpoint+'?'+params,{signal:AbortSignal.timeout(10000),cache:'no-store',credentials:'omit'});
    if(!response.ok)throw Error();
    data=await response.json();
    }catch(err){
      if(token!==generation)throw err;
      if(point.lat!==40.7549 || point.lon!==-73.9840){
        data=await deviceSnapshot(controller.signal);
      }else{try{
      const result=await fetch(snapshotUrl,{headers:{Accept:'application/vnd.github.raw+json'},signal:controller.signal,cache:'no-cache'});
      if(!result.ok)throw Error();
      data=await result.json();
      if(Date.now()-data.stamp>1800000)throw Error();
      }catch{data=await deviceSnapshot(controller.signal)}}
      fallback=true;
    }
    if(token!==generation)return;
    if(!Array.isArray(data.planes)||!Number.isFinite(data.stamp))throw Error();
    snapshotTime=fallback?data.stamp:0;
    if(fallback)publishedRoutes=data.routes||{};
    else if(!lastRouteFetch || Date.now()-lastRouteFetch>300000){
      lastRouteFetch=Date.now();
      fetch(snapshotUrl,{headers:{Accept:'application/vnd.github.raw+json'}}).then(r=>r.ok?r.json():null).then(cache=>{
        if(cache && token===generation){publishedRoutes=cache.routes||{};draw()}
      }).catch(()=>{});
    }
    reports=fallback?nearby(data.planes,point,data.stamp,25):data.planes; const count=draw();
    rangeMessage(count);
    show('report','Last scan '+new Date(data.stamp).toLocaleTimeString());show('source',data.source);
    show('feed',snapshotTime?'Recorded snapshot':'Live radar');element('feed').classList.add('live');
  }catch{
    if(token!==generation)return;
    draw();show('feed','Feed unavailable');element('feed').classList.remove('live');
    show('message','The live feed is unavailable. Retrying in 15 seconds.');
  }finally{
    clearTimeout(timeout);
    if(token===generation){request=null;timer=setTimeout(scan,15000)}
  }
}
function start(lat,lon,label){
  generation++;request?.abort();request=null;clearTimeout(timer);
  point={lat,lon};snapshotTime=0;publishedRoutes={};reports=[];draw();show('point',label);show('feed','Scanning');element('feed').classList.remove('live');
  show('message','Looking for aircraft within '+radius+' miles…');show('source','');show('report','Waiting for first report');scan();
}
function locate(){
  const token=++gpsToken;
  if(!navigator.geolocation){show('message','Location is unavailable. Try the New York radar.');return}
  show('message','Asking your device for its location…');
  navigator.geolocation.getCurrentPosition(p=>{
    if(token===gpsToken)start(p.coords.latitude,p.coords.longitude,'Your device location');
  },e=>{
    if(token===gpsToken)show('message',e.code===1?'Location access is off. Allow it in your browser or try New York.':'Your device could not find its location. Try again or use New York.');
  },{enableHighAccuracy:true,timeout:15000,maximumAge:30000});
}
element('range').onchange=event=>{
  radius=Number(event.target.value);
  element('scope').setAttribute('aria-label','North-up aircraft radar, '+radius+' mile radius');
  const count=draw();
  if(element('feed').classList.contains('live'))rangeMessage(count);
  else if(element('feed').textContent==='Scanning')show('message','Looking for aircraft within '+radius+' miles…');
};
element('locate').onclick=locate;
element('ny').onclick=()=>{gpsToken++;start(40.7549,-73.9840,'Midtown Manhattan, New York')};
document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden){draw();scan()}});
setInterval(()=>{if(!document.hidden && reports.length)draw()},5000);
locate();
