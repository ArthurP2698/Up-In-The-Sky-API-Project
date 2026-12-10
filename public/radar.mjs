import {motion} from './geo.mjs';
const TAU=Math.PI*2, RAD=Math.PI/180;
const jet = new Path2D('M0 -12 Q1 -12 1.4 -9 L2 -2 L10 3 L10 5 L2 3 L1.3 8 L4.4 10 L4.4 11 L0 10 L-4.4 11 L-4.4 10 L-1.3 8 L-2 3 L-10 5 L-10 3 L-2 -2 L-1.4 -9 Q-1 -12 0 -12Z');
export function makeRadar(canvas, select, getHeading=()=>0) {
  const ctx=canvas.getContext('2d');
  let flights=[], selected='', range=10, hits=[];
  let start=performance.now(), duration=15000, lastFrame=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let offsets=new Map(), positions=new Map();
  function point(p,now){
    const delta=motion(p,now,p.reportStamp);
    const base=motion(p,p.stamp,p.reportStamp);
    return {east:p.distance*Math.sin(p.bearing*RAD)+delta.east-base.east,
      north:p.distance*Math.cos(p.bearing*RAD)+delta.north-base.north};
  }
  function render() {
    const now=Date.now(), frame=performance.now();
    const box=canvas.getBoundingClientRect(), w=box.width,h=box.height;
    if (!w || !h || !ctx) return;
    const dpr=Math.min(2,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const cx=w/2,cy=h/2, r=Math.max(10,Math.min(w/2-33,h/2-20));
    const heading=getHeading()*RAD, cos=Math.cos(heading), sin=Math.sin(heading);
    const line=(x,y,X,Y,color,width=1)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()};
    const ring=(size,color,thick=1)=>{ctx.beginPath();ctx.arc(cx,cy,size,0,TAU);ctx.strokeStyle=color;ctx.lineWidth=thick;ctx.stroke()};
    const label=(str,x,y,color,size=11,align='center')=>{ctx.fillStyle=color;ctx.font='500 '+size+'px ui-monospace,Menlo,monospace';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(str,x,y)};
    ctx.fillStyle='#68828a45';
    for(let x=cx%16;x<w;x+=16) for(let y=cy%16;y<h;y+=16)ctx.fillRect(x,y,1.1,1.1);
    const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,r);
    glow.addColorStop(0,'#5bada916');glow.addColorStop(1,'#61bbbc06');
    ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.fillStyle=glow;ctx.fill();
    for(let n=1;n<=4;n++)ring(r*n/4,n===4?'#63828a':'#385361');
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4-heading;
      ctx.setLineDash(j%2?[2,7]:[3,4]);line(cx,cy,cx+r*Math.cos(a),cy+r*Math.sin(a),'#415a66');
    }
    ctx.setLineDash([]);
    for(let i=0;i<120;i++){const a=i*TAU/120-heading,major=i%10===0;
      const outer=r+(major?5:2);line(cx+r*Math.cos(a),cy+r*Math.sin(a),cx+outer*Math.cos(a),cy+outer*Math.sin(a),major?'#8aa2aa':'#526974');}
    ['N','E','S','W'].forEach((name,index)=>{
      const angle=index*Math.PI/2-heading;
      label(name,cx+(r+13)*Math.sin(angle),cy-(r+13)*Math.cos(angle),index?'#97aeb6':'#dee6e5');
    });
    const sweep=reduced.matches?-.57:((frame-start)%duration)/duration*TAU-Math.PI/2;
    for(let j=0;j<34;j++){const a=sweep-j*.015;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r-1,a-.015,a);ctx.closePath();ctx.fillStyle='rgba(127,210,190,'+(.11*(1-j/34))+')';ctx.fill()}
    line(cx,cy,cx+r*Math.cos(sweep),cy+r*Math.sin(sweep),'#95ddc843');
    ring(Math.min(r, r/range),'#86cbb84d');ring(6,'#9ee0d5',1);ctx.beginPath();ctx.arc(cx,cy,2.5,0,TAU);ctx.fillStyle='#aeecda';ctx.fill();
    if(w>490){label('RADIUS',19,h-37,'#839ba7',10,'left');label(range+' MI',19,h-21,'#c1ced2',12,'left');}
    hits=[];const painted=[];
    ctx.save();ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.clip();
    const inRangeCount=flights.filter(p=>p.distance<=range).length;
    const order=[...flights.filter(p=>p.id===selected),...flights.filter(p=>p.id!==selected)];
    for(const p of order){
      const loc=point(p,now), offset=offsets.get(p.id);
      if(offset && !reduced.matches){
        const weight=Math.max(0,1-(frame-offset.start)/900);
        loc.east+=offset.east*weight;loc.north+=offset.north*weight;
      }
      positions.set(p.id,{...loc,stamp:p.reportStamp});
      const x=cx+(loc.east*cos-loc.north*sin)*r/range,y=cy-(loc.north*cos+loc.east*sin)*r/range,active=p.id===selected;
      const fromCenter=Math.hypot(x-cx,y-cy);
      if(fromCenter>r+13)continue;
      if(fromCenter<=r)hits.push({id:p.id,x,y});ctx.save();ctx.translate(x,y);
      ctx.fillStyle=active?'#ffa26d':'#acdbd4';
      if(Number.isFinite(p.track)){ctx.rotate(p.track*RAD-heading);ctx.scale(active?1.02:.79,active?1.02:.79);ctx.fill(jet);}
      else {ctx.beginPath();ctx.arc(0,0,4,0,TAU);ctx.fill()}
      ctx.restore();
      if(fromCenter>r || (!active && (inRangeCount>12 || w<360))) continue;
      const name=p.callsign||p.registration||p.id.toUpperCase(), tw=name.length*6.4+10;
      const right=x+14+tw<w-2;
      const tx=right?x+14:x-14-tw,ty=Math.max(9,Math.min(h-9,y+(active?-15:14)));
      if(painted.some(b=>tx<b.x+b.w && tx+tw>b.x && Math.abs(ty-b.y)<16)) continue;
      painted.push({x:tx,w:tw,y:ty});
      ctx.fillStyle=active?'#624738':'#132733';ctx.fillRect(tx,ty-8,tw,16);
      label(name,tx+5,ty,active?'#ffc59a':'#bbd0d1',10,'left');
      hits.push({id:p.id,x:tx+tw/2,y:ty,label:true,w:tw});
    }
    ctx.restore();
  }
  function pick(e){const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
    return hits.filter(p=>p.label?Math.abs(p.x-x)<=p.w/2 && Math.abs(p.y-y)<10:Math.hypot(p.x-x,p.y-y)<13).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];}
  canvas.addEventListener('click',e=>{const hit=pick(e);if(hit)select(hit.id)});
  canvas.addEventListener('pointermove',e=>canvas.style.cursor=pick(e)?'pointer':'default');
  new ResizeObserver(render).observe(canvas.parentElement);
  let animation;
  function animate(frame){
    if(!document.hidden && !reduced.matches && frame-lastFrame>=32){render();lastFrame=frame;}
    animation=requestAnimationFrame(animate);
  }
  function syncAnimation(){
    cancelAnimationFrame(animation);
    if(!document.hidden && !reduced.matches)animation=requestAnimationFrame(animate);
    render();
  }
  reduced.addEventListener('change',syncAnimation);
  document.addEventListener('visibilitychange',syncAnimation);
  syncAnimation();
  return (planes,id,radius,sweepStart,sweepDuration)=>{
    for(const p of planes){
      const old=positions.get(p.id);
      if(old && old.stamp!==p.reportStamp){
        const next=point(p,Date.now());
        offsets.set(p.id,{east:old.east-next.east,north:old.north-next.north,start:performance.now()});
      }
    }
    const ids=new Set(planes.map(p=>p.id));
    for(const key of positions.keys())if(!ids.has(key)){positions.delete(key);offsets.delete(key);}
    flights=planes;selected=id;range=radius;start=sweepStart;duration=sweepDuration;render();
  };
}
