import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,NEW_YORK,rank,geometry,estimate,mergeReports,parseFeed} from '../public/geo.mjs';
import {api} from '../src/api.mjs';
const now=Date.now(), base={hex:'ab1234',flight:'TEST12  ',r:'N1234',t:'A320',alt_baro:4200,lat:40.74,lon:-73.82,seen_pos:3,gs:0,track:0};
test('feed parsing keeps zero values, rejects ground and stale reports, and supports both timestamp units',()=>{
  const rows=[base,{...base,alt_baro:'ground',alt_geom:0},{...base,seen_pos:61},{...base,lat:null},{...base,alt_baro:null},{...base,seen_pos:null}];
  for(const stamp of [now, now/1000]){
    const clean=parseFeed({ac:rows,now:stamp},now);
    assert.equal(clean.length,1);assert.equal(clean[0].callsign,'TEST12');assert.equal(clean[0].speed,0);assert.equal(clean[0].track,0);
    assert.equal(clean[0].model,'Airbus A320');assert.equal(clean[0].stamp,now-3000);
  }
  assert.throws(()=>parseFeed({ac:[base],now:now-90000},now));
});
test('nearest-first radar distinguishes overhead and in-range flights',()=>{
  const d=demo(now), near=rank(d,NEW_YORK,5,now), all=rank(d,NEW_YORK,10,now);
  assert.deepEqual(near.map(x=>x.id),['JBU482','DAL1268']);assert.equal(all.length,6);
  assert(near[0].distance<1);assert(near[1].distance>1);assert.equal(rank(d,NEW_YORK,25,now+61000).length,0);
  const across=geometry({lat:0,lon:179.99},{lat:0,lon:-179.99});
  assert(across.distance>1 && across.distance<2);assert.equal(across.bearing,90);
});
test('traffic endpoint validates rounded coordinates, falls back and coalesces parallel lookups',async t=>{
  const urls=[];
  t.mock.method(globalThis,'fetch',async raw=>{
    urls.push(String(raw));
    if(!String(raw).includes('adsb.lol'))return new Response('offline',{status:503});
    return Response.json({ac:[base],now:Date.now()});
  });
  const url='https://sky.test/api/traffic?lat=40.7389&lon=-73.82';
  const [a,b]=await Promise.all([api(new Request(url)),api(new Request(url))]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.equal((await a.json()).source,'adsb.lol');
  assert.equal(urls.length,3);assert(urls[0].includes('/states/all?'));assert(urls.slice(1).every(u=>u.includes('/40.74/lon/-73.82/dist/23')));
  await api(new Request(url));assert.equal(urls.length,3);
  for(const q of ['','?lat=91&lon=0','?lat=&lon=0','?lat=1&lon=-181','?lat=NaN&lon=0'])
    assert.equal((await api(new Request('https://sky.test/api/traffic'+q))).status,400);
});

test('estimates use report age and course, stop after 30 seconds, and require speed and track',()=>{
  const report={distance:1,bearing:90,stamp:now,track:270,speed:360};
  const after=ms=>estimate(report,now+ms).distance;
  assert(Math.abs(after(5000)-(1-0.575389724))<1e-7);
  assert.equal(after(31000),after(30000));
  for(const missing of [{speed:null},{track:null}])
    assert.equal(estimate({...report,...missing},now+5000).distance,1);
});

test('missed scans retain the latest position until expiry or a ground report',()=>{
  const [flight]=parseFeed({ac:[base],now},now);
  const retained=mergeReports([flight],[],[],now+15000);
  assert.deepEqual(retained,[flight]);
  assert.deepEqual(mergeReports(retained,[{...flight,stamp:flight.stamp-1000}],[],now+30000),[flight]);
  assert.deepEqual(mergeReports(retained,[],[],flight.stamp+60001),[]);
  const grounded=[];
  const airborne=parseFeed({ac:[{...base,alt_baro:'ground'}],now},now,grounded);
  assert.deepEqual(mergeReports(retained,airborne,grounded,now),[]);
});

test('OpenSky supplies fresh airborne states in feet and knots',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()+5000});
  const seconds=Math.floor(Date.now()/1000);
  const row=['aa1234',' SKY1 ',null,seconds-2,seconds,-73.8,40.7,3048,false,185.2,90];
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).hostname,'opensky-network.org');
    return Response.json({time:seconds,states:[row,[...row.slice(0,8),true]]});
  });
  const data=await (await api(new Request('http://local/api/traffic?lat=40.7&lon=-73.8'))).json();
  assert.equal(data.source,'OpenSky');assert.equal(data.planes.length,1);
  assert.equal(data.planes[0].altitude,10000);assert.equal(data.planes[0].speed,360);
  assert.equal(data.planes[0].stamp,(seconds-2)*1000);
});
