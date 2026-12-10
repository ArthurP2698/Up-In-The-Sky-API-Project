import {nearby} from './rank.js';
const element = id => document.getElementById(id);
const show = (id,value) => { element(id).textContent=value; };
const endpoint = location.hostname.endsWith('.github.io')
  ? 'https://skyframe-overhead-radar-qc.spryelm132.chatgpt.site/api/traffic' : '/api/traffic';
let point, generation=0, timer, request, gpsToken=0, reports=[];
function draw() {
  const planes=point ? nearby(reports,point) : [];
  const markers=document.createDocumentFragment();
  for (const [i,p] of planes.entries()) {
    const marker=document.createElement('span'), angle=p.bearing*Math.PI/180;
    marker.className=i===0?'marker near':'marker';
    const icon=document.createElement('i');
    icon.textContent='✈︎';
    icon.style.setProperty('--heading',((p.track??90)-90)+'deg');
    const label=document.createElement('small');
    label.textContent=p.callsign||p.registration||p.id;
    marker.classList.toggle('west-label',p.distance*Math.sin(angle)>12);
    marker.append(icon,label);
    marker.style.left=(50+50*p.distance/25*Math.sin(angle))+'%';
    marker.style.top=(50-50*p.distance/25*Math.cos(angle))+'%';
    markers.append(marker);
  }
  element('markers').replaceChildren(markers);
  const p=planes[0];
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
    const response=await fetch(endpoint+'?'+params,{signal:controller.signal,cache:'no-store',credentials:'omit'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(token!==generation)return;
    if(!Array.isArray(data.planes)||!Number.isFinite(data.stamp))throw Error();
    reports=data.planes; const count=draw();
    show('message',count?'Showing the closest reported aircraft within 25 miles.':'No recent aircraft reported within 25 miles. Scanning again shortly.');
    show('report','Last scan '+new Date(data.stamp).toLocaleTimeString());show('source',data.source);
    show('feed','Live radar');element('feed').classList.add('live');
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
  point={lat,lon};reports=[];draw();show('point',label);show('feed','Scanning');element('feed').classList.remove('live');
  show('message','Looking for aircraft within 25 miles…');show('source','');show('report','Waiting for first report');scan();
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
element('locate').onclick=locate;
element('ny').onclick=()=>{gpsToken++;start(40.7549,-73.9840,'Midtown Manhattan, New York')};
document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden){draw();scan()}});
setInterval(()=>{if(!document.hidden && reports.length)draw()},5000);
locate();
