import {OVERHEAD_MI, NEW_YORK, TYPES, compass, demo, rank, estimate, mergeReports} from './geo.mjs';
import {makeRadar} from './radar.mjs';

const $=id=>document.getElementById(id);
const text=(id,value)=>{$(id).textContent=value};
const time=(date,utc=false)=>new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',...(utc?{timeZone:'UTC'}:{})}).format(date);
const numeric=(v,unit)=>Number.isFinite(v)?Math.round(v).toLocaleString('en-US')+' '+unit:'Unavailable';
const distance=p=>p.distance<.05?'<0.1 mi':p.distance.toFixed(1)+' mi';
const name=p=>p.callsign||p.registration||p.id.toUpperCase();
const element=(tag,str,cls)=>{const e=document.createElement(tag);if(str!==undefined)e.textContent=str;if(cls)e.className=cls;return e};
const offlineDemo=document.documentElement.hasAttribute('data-offline-demo');
let mode=offlineDemo?'demo':'location', status=mode, observer={...NEW_YORK}, range=25, planes=[], radarPlanes=[], visible=[], selected='', pinned='', provider='', observed=0;
let generation=0, timer, gpsWatch, geoRequest=0, gpsAccuracy=0, retrieval, failure='', lastRenderKey='', detailKey='';
const sweepMs = 15000;
let sweepStart = performance.now(), sweepDuration = sweepMs, demoStart = Date.now();
let locationMessage='';
const detailsCache=new Map(), ongoing=new Map();
let heading=0, headingSession=0, compassTimer;
const draw=makeRadar($('radar'),choose,()=>heading);
function readHeading(event){
  const rotation=screen.orientation?.angle ?? window.orientation ?? 0;
  let value;
  if(Number.isFinite(event.webkitCompassHeading) && event.webkitCompassHeading>=0 && event.webkitCompassAccuracy!==-1){
    value=event.webkitCompassHeading;
  }else if((event.absolute || event.type==='deviceorientationabsolute') && Number.isFinite(event.alpha)){
    value=360-event.alpha;
  }else return;
  clearTimeout(compassTimer);
  heading=(value+rotation+360)%360;
  const status='Compass · '+compass(heading)+' up';
  if($('heading-status').textContent!==status)text('heading-status',status);
  // The canvas samples heading on every frame, including between traffic scans.
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)draw(radarPlanes,selected,range,sweepStart,sweepDuration);
}
function stopCompass(){
  clearTimeout(compassTimer);
  window.removeEventListener('deviceorientationabsolute',readHeading);
  window.removeEventListener('deviceorientation',readHeading);
}
$('orientation').onchange=async()=>{
  const session=++headingSession, value=$('orientation').value;
  stopCompass();
  heading=value==='auto'?0:Number(value);
  text('heading-status','');
  draw(radarPlanes,selected,range,sweepStart,sweepDuration);
  if(value!=='auto')return;
  const unavailable=message=>{
    stopCompass();heading=0;$('orientation').value='0';
    text('heading-status',message+' Choose a direction manually.');
  };
  if(!window.DeviceOrientationEvent){unavailable('Device compass unavailable.');return;}
  text('heading-status','Waiting for compass…');
  try{
    const sensor=window.DeviceOrientationEvent;
    if(typeof sensor.requestPermission==='function'){
      const permission=await sensor.requestPermission(true);
      if(session!==headingSession)return;
      if(permission!=='granted'){unavailable('Compass access was declined.');return;}
    }
    window.addEventListener('deviceorientationabsolute',readHeading);
    window.addEventListener('deviceorientation',readHeading);
    compassTimer=setTimeout(()=>unavailable('No compass reading received.'),5000);
  }catch{if(session===headingSession)unavailable('Compass access unavailable.');}
};
function choose(id){pinned=id;render();}
function showRoute(p,extra){
  const el=$('route-info');el.replaceChildren();
  const fr=extra?.route;
  const airport=a=>a?.iata_code||a?.icao_code;
  const origin=p.origin||airport(fr?.origin),dest=p.destination||airport(fr?.destination);
  if(!origin||!dest){el.append(element('small',extra?.loading?'Looking up route…':'Route unavailable'));return;}
  const row=element('div',undefined,'route-ports');
  row.append(element('span',origin),element('span','⟶','route-line'),element('span',dest));el.append(row);
  const from=p.from||fr?.origin?.municipality||fr?.origin?.name||'',to=p.to||fr?.destination?.municipality||fr?.destination?.name||'';
  if(from&&to)el.append(element('small',from+' to '+to));
}
async function lookup(kind,value) {
  const key=kind+'/'+value;
  const cached=detailsCache.get(key);
  if(cached && cached.until>Date.now())return cached.data;
  if(ongoing.has(key))return ongoing.get(key);
  const task=(async()=>{
    let data=null, ttl=60000;
    try{
      const response=await fetch('https://api.adsbdb.com/v0/'+kind+'/'+encodeURIComponent(value),{signal:AbortSignal.timeout(6500),referrerPolicy:'no-referrer'});
      if(response.ok){const body=await response.json();data=body.response?.[kind==='aircraft'?'aircraft':'flightroute']||null;ttl=600000;}
      else if(response.status===404)ttl=600000;
    }catch{}
    if(detailsCache.size>=120)detailsCache.delete(detailsCache.keys().next().value);
    detailsCache.set(key,{data,until:Date.now()+ttl});return data;
  })();
  ongoing.set(key,task);
  try{return await task}finally{ongoing.delete(key)}
}
let currentDetail={};
function flightDetails(p) {
  const key=mode+'|'+p.id+'|'+p.callsign;
  if(key!==detailKey){
    detailKey=key;currentDetail={};
    if(mode!=='demo'){
      currentDetail.loading=true;
      const enrich=async()=>{
        const [aircraft,route]=await Promise.all([/^[a-f0-9]{6}$/i.test(p.id)?lookup('aircraft',p.id):null,/^[a-z0-9]{2,8}$/i.test(p.callsign)?lookup('callsign',p.callsign):null]);
        if(detailKey!==key)return;
        currentDetail={aircraft,route};render();
      };
      void enrich();
    }
  }
  const extra=currentDetail;
  const aircraft=extra.aircraft;
  const bearing=(Math.round(p.bearing)+360)%360;
  text('look-label',mode==='gps'?'Where to look · estimated':mode==='demo'?'Simulated direction from New York':'Direction from Midtown Manhattan · estimated');
  text('look-direction',p.distance<0.05?'Nearly straight up':compass(bearing)+' · '+bearing+'° true');
  let model=aircraft?.type;
  if(model&&aircraft.manufacturer&&!model.toLowerCase().includes(aircraft.manufacturer.toLowerCase()))model=aircraft.manufacturer+' '+model;
  text('callsign',name(p));text('airline',p.airline||extra.route?.airline?.name||p.registration||'Operator unavailable');
  text('model-name',model||p.model||TYPES[p.code]||p.code||(extra.loading?'Looking up aircraft…':'Type unavailable'));
  text('alt',numeric(p.altitude,'ft'));text('speed',numeric(p.speed,'kt'));text('distance',distance(p));
  text('track',p.track==null?'Unavailable':(Math.round(p.track)%360)+'° '+compass(p.track));showRoute(p,extra);
}
function renderList(){
  const key=JSON.stringify([selected,visible.map(p=>[p.id,name(p),p.model,p.altitude,distance(p),p.track])]);
  if(key===lastRenderKey)return;
  lastRenderKey=key;
  const focused=document.activeElement?.dataset?.flight;
  const frag=document.createDocumentFragment();
  for(const p of visible){
    const row=element('tr');if(p.id===selected)row.className='selected';
    const first=element('td'),btn=element('button',undefined,'flight-link'),icon=element('span','✈','plane-icon');
    icon.setAttribute('aria-hidden','true');btn.append(icon,document.createTextNode(name(p)));btn.dataset.flight=p.id;
    btn.setAttribute('aria-label','Show flight details for '+name(p));btn.setAttribute('aria-pressed',String(p.id===selected));
    first.append(btn);row.append(first,element('td',p.model||p.code||'Unavailable'),element('td',numeric(p.altitude,'ft'),'number'),element('td',distance(p),'number'));
    row.addEventListener('click',()=>choose(p.id));frag.append(row);
  }
  $('rows').replaceChildren(frag);
  if(focused)Array.from($('rows').querySelectorAll('button')).find(b=>b.dataset.flight===focused)?.focus({preventScroll:true});
}
function render(){
  const isDemo=mode==='demo';
  const now=Date.now();
  const sample=demoStart + Math.floor((now-demoStart)/sweepMs)*sweepMs;
  const reports=isDemo?demo(sample,(sample-demoStart)/1000):planes;
  radarPlanes=rank(reports,observer,Infinity,now).map(p=>estimate(p,now));
  visible=radarPlanes.filter(p=>p.distance<=range).sort((a,b)=>a.distance-b.distance);
  if(!visible.some(p=>p.id===pinned))pinned='';
  const p=visible.find(p=>p.id===pinned)||visible[0], nearest=visible[0];
  selected=p?.id||'';
  $('detail-empty').hidden=!!p;$('detail-body').hidden=!p;$('proximity').hidden=!p;
  $('follow').hidden=!pinned;
  const emptiness=mode==='location'?'Allow location access or choose the New York radar.':status==='loading'?'Scanning this airspace…':status==='error'?'Waiting for the live feed.':'No recent aircraft in this radius.';
  if(p){
    const overhead=p.distance<=OVERHEAD_MI;
    text('proximity',overhead?'Overhead':p.id===nearest.id?'Nearest':'In range');$('proximity').classList.toggle('over',overhead);
    flightDetails(p);
  }else{detailKey='';text('detail-empty',emptiness)}
  text('scope-title',mode==='location'||mode==='gps'?'Your location':'New York, NY');
  text('mode-chip',mode==='location'?'Location needed':isDemo?'Demo radar':status==='ready'?'Live radar':status==='error'?'Feed offline':'Connecting');
  $('mode-chip').classList.toggle('live',status==='ready');
  text('scope-count',visible.length+' in range');text('list-count',visible.length);text('empty-list',emptiness);$('empty-list').hidden=!!visible.length;
  const overhead=nearest?.distance<=OVERHEAD_MI;
  let message=isDemo?'These flights are simulated. Choose Use my location to see aircraft near you.':'';
  if(!isDemo && status==='ready')message=overhead?name(nearest)+' is overhead · '+distance(nearest)+' from the observation point.':'No aircraft reported within one mile of the observation point.';
  if(!isDemo && status==='error')message=failure;
  if(mode==='gps' && gpsAccuracy>1609)message+=' Your location estimate is wider than one mile.';
  if(locationMessage)message=locationMessage+(message?' '+message:'');
  if($('notice').textContent!==message)text('notice',message);
  $('notice').hidden=!message;
  text('data-note',mode==='location'?'Waiting for an observation point':isDemo?'Illustrative demo flights over New York, NY':status==='ready'?'Last scan '+time(observed)+' local · Refreshes every 15 s':status==='error'?'Live data unavailable · Retrying':'Contacting the aircraft network…');
  const source=$('data-note').nextElementSibling.firstElementChild;
  source.textContent=provider||'OpenSky';source.href=(!provider || provider==='OpenSky')?'https://opensky-network.org/':provider==='adsb.lol'?'https://www.adsb.lol/':'https://adsb.fi/';
  text('switch-mode',isDemo||mode==='location'?'Try live in New York':'Back to demo');
  if(!$('locate').disabled)text('locate-text',mode==='gps'?'Update my location':'Use my location');
  renderList();draw(radarPlanes,selected,range,sweepStart,sweepDuration);
}
function cancelScan(){
  generation++;clearTimeout(timer);retrieval?.abort();retrieval=null;
}
function removeWatch(){
  if(gpsWatch!=null){navigator.geolocation?.clearWatch(gpsWatch);gpsWatch=null;}
}
function schedule(ms){clearTimeout(timer);if(!document.hidden&&mode!=='demo')timer=setTimeout(scan,ms)}
async function scan(){
  if(mode==='location'||mode==='demo'||document.hidden||retrieval)return;
  sweepStart=performance.now();sweepDuration=sweepMs;render();
  const own=generation, request=new AbortController();retrieval=request;
  const timeout=setTimeout(()=>request.abort(),24000);
  let delay=sweepMs;
  try{
    const url='/api/traffic?'+new URLSearchParams({lat:observer.lat.toFixed(2),lon:observer.lon.toFixed(2)});
    const response=await fetch(url,{signal:request.signal,cache:'no-store'});
    const data=await response.json();
    if(own!==generation)return;
    if(!response.ok){delay=30000;throw Error(data.error||'Live feed unavailable. Retrying shortly.')}
    if(!Array.isArray(data.planes)||!Number.isFinite(data.stamp))throw Error('The live feed was unreadable. Retrying shortly.');
    planes=mergeReports(planes,data.planes,data.grounded);provider=data.source;observed=data.stamp;status='ready';failure='';
  }catch(e){
    if(own!==generation)return;
    status='error';delay=30000;
    failure=e.message?.startsWith('The ')?e.message:'The live feed could not be reached. Retrying shortly.';
  }finally{
    clearTimeout(timeout);
    if(own===generation){retrieval=null;sweepDuration=delay;render();schedule(Math.max(0,delay-(performance.now()-sweepStart)));}
  }
}
function begin(next,point){
  cancelScan();removeWatch();mode=next;observer={...point};status=next==='demo'?'demo':'loading';
  demoStart=Date.now();sweepStart=performance.now();sweepDuration=sweepMs;
  pinned='';planes=[];provider='';observed=0;locationMessage='';failure='';detailKey='';render();
  if(next!=='demo')void scan();
}
function locate(){
  if(!navigator.geolocation){locationMessage='Location is unavailable here. Try live in New York or open this page in a browser.';render();return;}
  const token=++geoRequest;
  $('locate').disabled=true;text('locate-text','Finding location…');
  navigator.geolocation.getCurrentPosition(pos=>{
    if(token!==geoRequest)return;
    $('locate').disabled=false;gpsAccuracy=pos.coords.accuracy;
    begin('gps',{lat:pos.coords.latitude,lon:pos.coords.longitude});
    gpsWatch=navigator.geolocation.watchPosition(update=>{
      if(mode!=='gps'||token!==geoRequest)return;
      observer={lat:update.coords.latitude,lon:update.coords.longitude};gpsAccuracy=update.coords.accuracy;render();
    },error=>{if(mode==='gps'&&token===geoRequest){locationMessage=error.code===1?'Location access ended. Showing the last observation point.':'Using your last available location.';render()}},{maximumAge:15000,timeout:20000});
  },error=>{
    if(token!==geoRequest)return;
    $('locate').disabled=false;
    locationMessage=error.code===1?'Location access was declined. Enable it in your browser, or try the New York radar.':'Couldn’t find your location. Try again or use the New York radar.';render();
  },{timeout:12000,maximumAge:30000,enableHighAccuracy:true});
}
$('range').onchange=()=>{range=Number($('range').value);render()};
$('follow').onclick=()=>{pinned='';render()};$('locate').onclick=locate;
$('switch-mode').onclick=()=>{geoRequest++;$('locate').disabled=false;begin(mode==='demo'||mode==='location'?'new-york':'demo',NEW_YORK)};
$('help').onclick=()=>$('about').showModal();$('close').onclick=()=>$('about').close();
document.addEventListener('visibilitychange',()=>{if(mode==='demo')return;cancelScan();if(!document.hidden){render();void scan()}});
function tick(){text('clock',time(Date.now(),true)+' UTC');if(!document.hidden)render()}
tick();setInterval(tick,1000);render();
if(!offlineDemo)locate();
