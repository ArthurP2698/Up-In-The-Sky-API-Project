import { parseFeed } from '../public/geo.mjs';

const trafficCache = new Map(), pending = new Map();
const limits = new Map();
const providers = [
  {name:'OpenSky',base:'https://opensky-network.org/api/states/all'},
  {name:'adsb.fi', homepage:'https://adsb.fi/', base:'https://opendata.adsb.fi/api/v3'},
  {name:'adsb.lol', homepage:'https://www.adsb.lol/', base:'https://api.adsb.lol/v2'}
];
function json(data, status=200, extra={}) {
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://arthurp2698.github.io',...extra}});
}
function trafficUrl(provider,lat,lon) {
  if(provider.name!=='OpenSky')return provider.base+'/lat/'+lat+'/lon/'+lon+'/dist/23';
  const south=Math.max(-90,Number(lat)-0.4), north=Math.min(90,Number(lat)+0.4);
  const width=0.4/Math.cos(Math.max(Math.abs(north),Math.abs(south))*Math.PI/180);
  const west=Number(lon)-width,east=Number(lon)+width;
  // A point-radius provider can cover regions that wrap across the antimeridian.
  if(west < -180 || east > 180)return null;
  return provider.base+'?'+new URLSearchParams({lamin:south,lomin:west,lamax:north,lomax:east});
}
export function openSkyFeed(data){
  if(!Number.isFinite(data.time) || !(data.states===null || Array.isArray(data.states)))throw Error('Invalid OpenSky response');
  const ac=(data.states||[]).filter(Array.isArray).map(row=>({
    hex:row[0],flight:row[1],lon:row[5],lat:row[6],on_ground:row[8],
    seen_pos:Number.isFinite(row[3])?data.time-row[3]:null,
    alt_baro:Number.isFinite(row[7])?row[7]/0.3048:null,
    alt_geom:Number.isFinite(row[13])?row[13]/0.3048:null,
    gs:Number.isFinite(row[9])?row[9]*3600/1852:null,track:row[10]
  }));
  return {now:data.time,ac};
}
async function loadTraffic(lat,lon) {
  let tooBusy=false;
  for (const provider of providers) {
    const now=Date.now();
    if (now<(limits.get(provider.name)||0)) {tooBusy=true;continue;}
    limits.set(provider.name,now+1050);
    try {
      // 23 nautical miles covers the 25-statute-mile display plus rounding of the observer point.
      const url=trafficUrl(provider,lat,lon);
      if(!url)continue;
      const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(7000)});
      if (response.status===429) {
        const header=response.headers.get('X-Rate-Limit-Retry-After-Seconds') || response.headers.get('Retry-After');
        const sec=header && Number.isFinite(Number(header))?Number(header):Math.max(60,(Date.parse(header)-Date.now())/1000||60);
        limits.set(provider.name, Date.now()+Math.max(15,sec)*1000);
        tooBusy=true;continue;
      }
      if (!response.ok) continue;
      const raw=await response.json();
      const data=provider.name==='OpenSky'?openSkyFeed(raw):raw;
      const refreshed=Date.now();
      const grounded=[];
      const planes=parseFeed({...data, ac:data?.ac??data?.aircraft},refreshed,grounded);
      return {planes,grounded,source:provider.name, stamp:refreshed};
    } catch { /* An unavailable receiver network can be retried on the next scan. */ }
  }
  return {error:tooBusy?'The live feed is busy. The radar will retry shortly.':'The aircraft networks are unavailable. The radar will retry shortly.',status:tooBusy?429:503};
}
export async function api(request) {
  const url=new URL(request.url);
  if(request.method!=='GET') return json({error:'Use GET.'},405);
  if(url.pathname!=='/api/traffic') return json({error:'Unknown endpoint.'},404);
  const a=url.searchParams.get('lat'), b=url.searchParams.get('lon');
  if(!a?.trim()||!b?.trim()||!Number.isFinite(Number(a))||!Number.isFinite(Number(b))||Math.abs(Number(a))>90||Math.abs(Number(b))>180) return json({error:'Invalid observation point.'},400);
  const lat=Number(a).toFixed(2),lon=Number(b).toFixed(2),key=lat+','+lon;
  let data=trafficCache.get(key);
  if (!data || Date.now()-data.stamp>=10000) {
    if(!pending.has(key)) pending.set(key,loadTraffic(lat,lon).finally(()=>pending.delete(key)));
    data=await pending.get(key);
    if(!data.error){
      if(trafficCache.size>=128)trafficCache.delete(trafficCache.keys().next().value);
      trafficCache.set(key,data);
    }
  }
  return data.error?json({error:data.error},data.status,{'Retry-After':'30'}):json(data);
}
