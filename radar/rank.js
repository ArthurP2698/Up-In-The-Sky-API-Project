const radians = Math.PI / 180;
export function nearby(reports, point, now = Date.now(), radius = 25) {
  const result = [];
  for (const p of reports) {
    if (![p.lat,p.lon,p.stamp].every(Number.isFinite) || now-p.stamp>60000 || p.stamp>now+5000) continue;
    const origin = point.lat*radians, target = p.lat*radians;
    const longitude = (p.lon-point.lon)*radians;
    const a = Math.sin((target-origin)/2)**2 + Math.cos(origin)*Math.cos(target)*Math.sin(longitude/2)**2;
    const distance = 2*3958.76*Math.asin(Math.sqrt(Math.min(1,a)));
    if (distance>radius) continue;
    const y = Math.sin(longitude)*Math.cos(target);
    const x = Math.cos(origin)*Math.sin(target)-Math.sin(origin)*Math.cos(target)*Math.cos(longitude);
    result.push({...p,distance,bearing:(Math.atan2(y,x)/radians+360)%360});
  }
  return result.sort((a,b)=>a.distance-b.distance);
}
