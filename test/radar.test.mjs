import test from 'node:test';
import assert from 'node:assert/strict';
import {nearby} from '../radar/rank.js';
test('nearest selection handles the date line, radius and report expiry',()=>{
  const point={lat:0,lon:179.99}, now=100000;
  const plane=(id,lon,stamp=now)=>({id,lon,lat:0,stamp});
  const result=nearby([plane('west',179.8),plane('east',-179.99),plane('stale',179.99,1),plane('far',178)],point,now);
  assert.deepEqual(result.map(p=>p.id),['east','west']);
  assert.equal(Math.round(result[0].bearing),90);
  assert.ok(Math.abs(result[0].distance-1.38)<0.01);
});

test('selected radius includes only reports inside 5, 10 or 25 miles',()=>{
  const now=100000, point={lat:0,lon:0};
  const reports=[.3,.1,.05].map(lon=>({lat:0,lon,stamp:now}));
  for(const [radius,count] of [[5,1],[10,2],[25,3]]){
    const result=nearby(reports,point,now,radius);
    assert.equal(result.length,count);
    assert.equal(result[0].lon,.05);
  }
});
