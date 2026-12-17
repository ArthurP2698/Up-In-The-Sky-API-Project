import {nearby} from './rank.js?v=routes-range-1';
import {estimate,mergeReports} from '../public/geo.mjs';
const element = id => document.getElementById(id);
const show = (id,value) => { if(element(id).textContent!==value)element(id).textContent=value; };
const endpoint = location.hostname.endsWith('.github.io')
  ? 'https://skyframe-overhead-radar-qc.spryelm132.chatgpt.site/api/traffic' : '/api/traffic';
let point, generation=0, timer, request, gpsToken=0, reports=[];
let lastRouteFetch=0, radius=25, snapshotTime=0, publishedRoutes={};
const snapshotUrl='https://api.github.com/repos/ArthurP2698/Up-In-The-Sky-API-Project/contents/new-york.json?ref=radar-data';
const worldUrl='https://raw.githubusercontent.com/ArthurP2698/Up-In-The-Sky-API-Project/radar-data/world.json';
let lastScan, failures=0, nextScan=0, area;
const storageKey='skyframe.lastScan.v1';
const timestamp=stamp=>new Date(stamp).toLocaleString();
function valid(data,maxAge){
  return Number.isFinite(data?.stamp) && data.stamp<=Date.now()+10000 &&
    Date.now()-data.stamp<=maxAge && Array.isArray(data.planes) &&
    data.planes.every(p=>p && typeof p.id==='string' && [p.lat,p.lon,p.stamp].every(Number.isFinite));
}
async function fetchScan(url,signal,timeout,maxAge){
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  if(signal.aborted)throw Error('Cancelled');
  signal.addEventListener('abort',cancel);
  const timer=setTimeout(cancel,timeout);
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',
      headers:url===snapshotUrl?{Accept:'application/vnd.github.raw+json'}:{}});
    if(!response.ok)throw Error('Feed unavailable');
    const data=await response.json();
    if(!valid(data,maxAge))throw Error('Invalid scan');
    return data;
  }finally{
    clearTimeout(timer);
    signal.removeEventListener('abort',cancel);
  }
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
  if(snapshotTime){
    show('message','Recorded positions as of '+timestamp(snapshotTime)+'. '+(count?'':'No planes within '+radius+' miles at that time. ')+'Retrying live feed automatically.');
    return;
  }
  show('message',count?'Showing aircraft within '+radius+' miles.':'No recent aircraft reported within '+radius+' miles. Scanning again shortly.');
}
const markers=new Map();
const picker=element('pick');
let pinned='', previousOptions='';
const flightName=plane=>plane.callsign||plane.registration||plane.id;

function selectFlight(id){
  pinned=id;
  draw();
}
picker.onchange=()=>selectFlight(picker.value);
element('follow').onclick=()=>selectFlight('');

function createMarker(id){
  const button=document.createElement('button');
  button.className='marker';
  button.type='button';
  button.onclick=()=>selectFlight(id);
  const icon=document.createElement('i');
  icon.setAttribute('aria-hidden','true');
  button.append(icon,document.createElement('small'));
  element('markers').append(button);
  markers.set(id,button);
  return button;
}

function draw(){
  const now=Date.now();
  let planes=point ? nearby(reports,point,snapshotTime||now,Infinity) : [];
  if(!snapshotTime){
    planes=planes.map(plane=>{
      const projected=estimate(plane,now);
      projected.bearing=(projected.bearing+360)%360;
      return projected;
    }).sort((a,b)=>a.distance-b.distance);
  }
  planes=planes.filter(plane=>plane.distance<=radius);
  const visible=new Set(planes.map(plane=>plane.id));
  if(!visible.has(pinned))pinned='';
  const p=planes.find(plane=>plane.id===pinned)||planes[0];
  element('follow').hidden=!pinned;
  const choices=[...planes].sort((a,b)=>flightName(a).localeCompare(flightName(b)));
  const options=choices.map(plane=>plane.id+':'+flightName(plane)).join('|');
  if(options!==previousOptions){
    picker.replaceChildren(new Option('Follow nearest',''),
      ...choices.map(plane=>new Option(flightName(plane),plane.id)));
    previousOptions=options;
  }
  picker.disabled=!planes.length;
  if(picker.value!==pinned)picker.value=pinned;
  for(const [id,marker] of markers){
    if(!visible.has(id)){marker.remove();markers.delete(id)}
  }
  for(const plane of planes){
    const marker=markers.get(plane.id)||createMarker(plane.id);
    const angle=plane.bearing*Math.PI/180;
    const east=plane.distance*Math.sin(angle), north=plane.distance*Math.cos(angle);
    marker.classList.toggle('near',plane===p);
    marker.classList.toggle('west-label',east>radius/2);
    marker.classList.toggle('above',north< -radius*.7);
    marker.setAttribute('aria-pressed',String(plane===p));
    marker.setAttribute('aria-label','Show flight '+flightName(plane));
    marker.firstElementChild.style.setProperty('--heading',(plane.track??0)+'deg');
    marker.lastElementChild.textContent=flightName(plane);
    marker.style.left=(50+50*east/radius)+'%';
    marker.style.top=(50-50*north/radius)+'%';
  }
  element('scope').classList.toggle('crowded',planes.length>12);
  show('hint',!planes.length?'Select a plane to view its flight details.':
    (pinned?'Following '+flightName(p):'Following nearest')+' · '+planes.length+' in range'+
    (snapshotTime?' · Recorded positions':' · Positions estimated between reports'));
  updateRoute(p);
  show('flight',p ? p.callsign||p.registration||p.id : point?'No current report':'Waiting for location');
  show('model',p?.model||'—');
  show('distance',p?p.distance.toFixed(1)+' mi':'—');
  show('direction',p?['N','NE','E','SE','S','SW','W','NW'][Math.round(p.bearing/45)%8]+' · '+Math.round(p.bearing)%360+'°':'—');
  show('altitude',Number.isFinite(p?.altitude)?Math.round(p.altitude).toLocaleString()+' ft':'—');
  show('speed',Number.isFinite(p?.speed)?Math.round(p.speed)+' kt':'—');
  return planes.length;
}
function displayScan(data,recorded){
  const previous=snapshotTime?[]:reports;
  snapshotTime=recorded?data.stamp:0;
  reports=recorded?nearby(data.planes,point,data.stamp,25):mergeReports(previous,data.planes,data.grounded);
  if(data.routes)publishedRoutes=data.routes;
  if(data!==lastScan){
    lastScan={area,stamp:data.stamp,source:data.source,planes:reports,routes:publishedRoutes};
    try{sessionStorage.setItem(storageKey,JSON.stringify(lastScan))}catch{/* Keep the in-memory copy. */}
  }
  show('report','Last successful scan '+timestamp(data.stamp));
  show('source',data.source||'');
  show('feed',recorded?'Saved scan':'Live radar');
  element('feed').classList.toggle('live',!recorded);
  rangeMessage(draw());
}
function schedule(){
  clearTimeout(timer);
  if(point && !document.hidden)timer=setTimeout(scan,Math.max(0,nextScan-Date.now()));
}
async function scan(){
  if(!point || request || document.hidden)return;
  const token=generation, controller=new AbortController();
  request=controller;
  const current=()=>token===generation && !controller.signal.aborted;
  try{
    // The service can spend seven seconds on each of three live providers.
    const data=await fetchScan(endpoint+'?'+area,controller.signal,24000,60000);
    if(!current())return;
    if(lastScan && data.stamp<lastScan.stamp)throw Error('Older scan');
    failures=0;
    displayScan(data,false);
    if(!lastRouteFetch || Date.now()-lastRouteFetch>300000){
      lastRouteFetch=Date.now();
      fetch(snapshotUrl,{headers:{Accept:'application/vnd.github.raw+json'}}).then(r=>r.ok?r.json():null).then(cache=>{
        if(cache && token===generation){publishedRoutes=cache.routes||{};draw()}
      }).catch(()=>{});
    }
  }catch{
    if(!current())return;
    failures++;
    if(lastScan)displayScan(lastScan,true);
    else show('message','Live feed unavailable. Checking saved scans…');
    if(!lastScan || Date.now()-lastScan.stamp>60000){
      const backups=point.lat===40.7549 && point.lon===-73.9840?[snapshotUrl,worldUrl]:[worldUrl];
      for(const url of backups){
        try{
          const data=await fetchScan(url,controller.signal,10000,url===snapshotUrl?1800000:3600000);
          if(!current())return;
          if(lastScan && data.stamp<=lastScan.stamp)continue;
          displayScan(data,true);
          break;
        }catch{if(!current())return}
      }
    }
    if(!lastScan){
      show('feed','Feed unavailable');
      show('message','No saved scan for this location. Retrying live feed automatically.');
    }
  }finally{
    if(current()){
      request=null;
      nextScan=Date.now()+15000*2**Math.min(failures,3);
      schedule();
    }
  }
}
function start(lat,lon,label){
  generation++;request?.abort();request=null;clearTimeout(timer);
  const key=new URLSearchParams({lat:lat.toFixed(2),lon:lon.toFixed(2)}).toString();
  if(key!==area){
    area=key;failures=nextScan=lastRouteFetch=0;lastScan=null;
    try{
      const saved=JSON.parse(sessionStorage.getItem(storageKey));
      if(saved?.area===area && valid(saved,Infinity))lastScan=saved;
    }catch{/* Storage may be disabled. */}
  }
  pinned='';point={lat,lon};snapshotTime=0;publishedRoutes={};reports=[];draw();show('point',label);show('feed','Scanning');element('feed').classList.remove('live');
  show('message','Looking for aircraft within '+radius+' miles…');show('source','');show('report','Waiting for first report');
  if(lastScan)displayScan(lastScan,true);
  nextScan=0;scan();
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
  if(lastScan)rangeMessage(count);
  else if(element('feed').textContent==='Scanning')show('message','Looking for aircraft within '+radius+' miles…');
};
element('locate').onclick=locate;
element('ny').onclick=()=>{gpsToken++;start(40.7549,-73.9840,'Midtown Manhattan, New York')};
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    clearTimeout(timer);request?.abort();request=null;
  }else{
    if(lastScan && Date.now()-lastScan.stamp>60000)displayScan(lastScan,true);
    else draw();
    schedule();
  }
});
setInterval(()=>{
  if(document.hidden || !reports.length || snapshotTime)return;
  const count=draw();
  if(lastScan)rangeMessage(count);
},1000);
locate();
