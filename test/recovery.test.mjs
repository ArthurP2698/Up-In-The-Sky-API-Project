import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';

test('radar freezes the newest scan, backs off, recovers and isolates locations',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:Date.now()});
  const stamp=Date.now(), nodes=new Map(), storage=new Map();
  function node(){
    const classes=new Set();
    return {style:{setProperty(){}},classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name),
      remove:name=>classes.delete(name),contains:name=>classes.has(name)},
      append(first,last){this.firstElementChild=first;this.lastElementChild=last},
      remove(){},setAttribute(){},replaceChildren(){}};
  }
  function get(id){
    if(!nodes.has(id))nodes.set(id,node());
    return nodes.get(id);
  }
  let gps;
  Object.assign(globalThis,{
    location:{hostname:'local'},Option:class {},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    document:{getElementById:get,createElement:node,addEventListener(){}}
  });
  Object.defineProperty(globalThis,'navigator',{value:{geolocation:{getCurrentPosition:cb=>gps=cb}},configurable:true});
  const scan=(time,id)=>({source:'OpenSky',stamp:time,planes:[{lat:40.76,lon:-73.98,id,stamp:time}]});
  let live=scan(stamp,'FIRST'), attempts=0;
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.startsWith('/api/traffic')){
      attempts++;
      return live?Response.json(live):new Response('',{status:429});
    }
    return Response.json(scan(stamp-10000,'OLDER'));
  });
  await import('../radar/app.js');
  get('ny').onclick();await flush();
  assert.equal(get('feed').textContent,'Live radar');
  const original=get('report').textContent;
  assert.ok(original.includes(new Date(stamp).toLocaleString()));
  live=null;
  for(const delay of [15000,30000,60000,120000]){
    const before=attempts;
    t.mock.timers.tick(delay-1);await flush();
    assert.equal(attempts,before);
    t.mock.timers.tick(1);await flush();
    assert.equal(attempts,before+1);
    assert.equal(get('feed').textContent,'Saved scan');
    assert.equal(get('report').textContent,original);
    assert.equal(get('flight').textContent,'FIRST');
    assert.equal(get('feed').classList.contains('live'),false);
  }
  t.mock.timers.tick(120000);
  await flush();
  live=scan(Date.now()+120000,'RECOVERED');
  t.mock.timers.tick(120000);await flush();
  assert.equal(get('feed').textContent,'Live radar');
  assert.equal(get('flight').textContent,'RECOVERED');
  live=null;
  await import('../radar/app.js?reload');
  get('ny').onclick();await flush();
  assert.equal(get('flight').textContent,'RECOVERED');
  get('locate').onclick();gps({coords:{latitude:0,longitude:0}});await flush();
  assert.equal(get('flight').textContent,'No current report');
});
