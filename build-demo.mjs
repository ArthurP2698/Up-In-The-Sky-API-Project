// Inline the same browser modules to make the New York demo work from a downloaded folder.
import {readFile,writeFile} from 'node:fs/promises';
const read=name=>readFile(new URL('./public/'+name,import.meta.url),'utf8');
const moduleBody=async name=>(await read(name)).replace(/^import .+;$/gm,'').replace(/^export /gm,'');
const geo='const {OVERHEAD_MI, NEW_YORK, TYPES, compass, demo, rank, estimate, mergeReports, motion} = (()=>{'+await moduleBody('geo.mjs')+';return {OVERHEAD_MI, NEW_YORK, TYPES, compass, demo, rank, estimate, mergeReports, motion}})();';
const radar='const {makeRadar} = (()=>{'+await moduleBody('radar.mjs')+';return {makeRadar}})();';
const app=await moduleBody('app.mjs');
let css=await read('style.css');
for(const name of ['Roboto-Regular.ttf','Roboto-Bold.ttf']){
  const font=await readFile(new URL('./public/fonts/'+name,import.meta.url));
  css=css.replace('fonts/'+name,'data:font/ttf;base64,'+font.toString('base64'));
}
const offline=`
const launch=()=>{locationMessage='To use live radar, open Start-Skyframe.command on a Mac, or run node server.mjs from the project folder.';render()};
$('locate').onclick=launch;$('switch-mode').onclick=launch;
`;
const html=(await read('index.html')).replace('<html lang="en">','<html lang="en" data-offline-demo>').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>').replace('<script type="module" src="app.mjs"></script>',()=>'<script type="module">'+geo+radar+app+offline+'</script>');
await writeFile(new URL('./Open-Demo.html',import.meta.url),html);
