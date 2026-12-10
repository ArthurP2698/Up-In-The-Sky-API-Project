const RAD = Math.PI / 180;
const EARTH_MI = 3958.7613;
export const OVERHEAD_MI = 1;
export const FRESH_SECONDS = 60;
export const NEW_YORK = {lat: 40.754, lon: -73.984};
export const TYPES = {A319:'Airbus A319', A320:'Airbus A320', A20N:'Airbus A320neo', A321:'Airbus A321', A21N:'Airbus A321neo', A359:'Airbus A350-900', A333:'Airbus A330-300', B737:'Boeing 737-700', B738:'Boeing 737-800', B739:'Boeing 737-900', B38M:'Boeing 737 MAX 8', B39M:'Boeing 737 MAX 9', B752:'Boeing 757-200', B763:'Boeing 767-300', B77W:'Boeing 777-300ER', B788:'Boeing 787-8', B789:'Boeing 787-9', E75L:'Embraer 175', E75S:'Embraer 175', E190:'Embraer 190', CRJ9:'Bombardier CRJ900', C172:'Cessna 172', C208:'Cessna 208', SR22:'Cirrus SR22'};
export function geometry(observer, plane) {
  const a = observer.lat * RAD, b = plane.lat * RAD;
  const dLat = b - a, dLon = (plane.lon - observer.lon) * RAD;
  const h = Math.sin(dLat / 2)**2 + Math.cos(a)*Math.cos(b)*Math.sin(dLon/2)**2;
  const distance = EARTH_MI * 2 * Math.asin(Math.sqrt(Math.min(1,h)));
  const direction = Math.atan2(Math.sin(dLon)*Math.cos(b), Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dLon));
  return {distance, bearing: (direction / RAD + 360) % 360};
}
export function rank(planes, observer, range, now = Date.now()) {
  return planes.filter(p => Number.isFinite(p.lat) && Math.abs(p.lat)<=90 && Number.isFinite(p.lon) && Math.abs(p.lon)<=180 && Number.isFinite(p.stamp) && now-p.stamp <= FRESH_SECONDS*1000 && p.stamp <= now+10000)
    .map(p => ({...p, ...geometry(observer,p)})).filter(p => p.distance <= range).sort((a,b) => a.distance - b.distance);
}
// Radar coordinates in statute miles, east and north of the observer.
export function motion(p, now, stamp=p.stamp) {
  const seconds = Math.max(0, Math.min(30, (now - stamp) / 1000));
  const miles = Number.isFinite(p.track) && Number.isFinite(p.speed)
    ? Math.max(0, p.speed) * 1.150779448 * seconds / 3600 : 0;
  const course = (p.track || 0) * RAD;
  return {east: miles * Math.sin(course), north: miles * Math.cos(course)};
}
export function estimate(p, now) {
  const {east, north} = motion(p, now);
  const x = p.distance * Math.sin(p.bearing * RAD) + east;
  const y = p.distance * Math.cos(p.bearing * RAD) + north;
  return {...p, distance: Math.hypot(x,y), bearing: Math.atan2(x,y) / RAD, stamp: now, reportStamp: p.stamp};
}
export function compass(deg){return ['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45)%8]}
export function mergeReports(previous, incoming, grounded=[], now=Date.now()) {
  const reports=new Map();
  for(const p of [...previous,...incoming]){
    if(now-p.stamp<=FRESH_SECONDS*1000 && !(reports.get(p.id)?.stamp>p.stamp))reports.set(p.id,p);
  }
  for(const id of grounded)reports.delete(id);
  return [...reports.values()];
}
export function parseFeed(body, received = Date.now(), grounded = []) {
  if (!Array.isArray(body?.ac) || !Number.isFinite(body.now)) throw Error('Unreadable aircraft feed');
  const stamp = body.now > 1e12 ? body.now : body.now * 1000;
  if (Math.abs(stamp - received) > FRESH_SECONDS*1000) throw Error('The provider returned an old observation');
  const planes = [];
  for (const a of body.ac) {
    if (!a || typeof a.hex !== 'string') continue;
    if (a.alt_baro === 'ground' || a.airground === 1 || a.on_ground === true || /^C[1-3]$/.test(a.category)){
      grounded.push(a.hex);continue;
    }
    if (!Number.isFinite(a.lat) || !Number.isFinite(a.lon) || !Number.isFinite(a.seen_pos) || a.seen_pos<0 || a.seen_pos>FRESH_SECONDS) continue;
    const altitude = Number.isFinite(a.alt_baro) ? a.alt_baro : a.alt_geom;
    if (!Number.isFinite(altitude)) continue;
    planes.push({id:a.hex, callsign:String(a.flight || '').trim(), registration:a.r || '', model:a.desc || TYPES[a.t] || a.t || '', code:a.t || '', lat:a.lat, lon:a.lon, altitude, speed:Number.isFinite(a.gs)?a.gs:null, track:Number.isFinite(a.track)?(a.track%360+360)%360:null, stamp:stamp-a.seen_pos*1000});
  }
  return planes;
}
const TAU_DEMO = 2 * Math.PI;
const demoRows = [
  ['JBU482','JetBlue Airways','Airbus A320-200',0.7,55,3200,182,218,'BOS','JFK','Boston','New York'],
  ['DAL1268','Delta Air Lines','Boeing 737-800',3.8,308,6450,241,125,'ATL','LGA','Atlanta','New York'],
  ['UAL913','United Airlines','Boeing 787-9',5.7,107,14900,333,45,'EWR','LHR','Newark','London'],
  ['AAL823','American Airlines','Airbus A321',6.9,215,8700,270,305,'DFW','LGA','Dallas–Fort Worth','New York'],
  ['RPA4586','Republic Airways','Embraer 175',7.8,26,5800,208,194,'DCA','LGA','Washington','New York'],
  ['N528SF','General aviation','Cessna 172',8.6,264,2000,104,30,'','','','']
];
export function demo(now, elapsedSeconds = 0) {
  return demoRows.map(([callsign,airline,model,dist,az,altitude,speed,track,origin,destination,from,to])=>{
    // Fly a repeatable circular course, starting at the original demo position.
    const turn = elapsedSeconds * TAU_DEMO / 180;
    const radius = speed * 1.150779448 / 3600 * 180 / TAU_DEMO;
    const start = track * RAD, end = start + turn;
    const east = dist*Math.sin(az*RAD) + radius*(Math.cos(start)-Math.cos(end));
    const north = dist*Math.cos(az*RAD) + radius*(Math.sin(end)-Math.sin(start));
    return {
    id:callsign,callsign,airline,model,altitude,speed,track:(end/RAD)%360,origin,destination,from,to,stamp:now,
    lat:NEW_YORK.lat+north/69.09, lon:NEW_YORK.lon+east/(69.09*Math.cos(NEW_YORK.lat*RAD))
  };});
}
