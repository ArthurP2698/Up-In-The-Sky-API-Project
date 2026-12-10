import {readFile,writeFile} from 'node:fs/promises';
import {openSkyFeed} from '../src/api.mjs';
import {parseFeed} from '../public/geo.mjs';

const file='data/world.json';
let previous;
try { previous=JSON.parse(await readFile(file,'utf8')); }
catch(error){if(error.code!=='ENOENT')throw error;}
if(previous && Date.now()-previous.stamp<20*60000)process.exit(0);
const response=await fetch('https://opensky-network.org/api/states/all',{signal:AbortSignal.timeout(25000)});
if(!response.ok)throw Error('OpenSky HTTP '+response.status);
const feed=openSkyFeed(await response.json());
const planes=parseFeed(feed);
await writeFile(file,JSON.stringify({stamp:feed.now*1000,source:'OpenSky',planes}));
console.log('Published observations:',planes.length);
