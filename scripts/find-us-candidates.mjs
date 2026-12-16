/**
 * Nationwide scan of public utility layers, step 1 of 2: lists candidate services from the ArcGIS Hub catalog for every
 * state and the 50 largest cities. Output goes to a temporary folder; nothing is saved in the project.
 *   node scripts/find-us-candidates.mjs <folder> [other]  writes <folder>/cands.json
 *   npx tsx scripts/scan-us-utilities.mts <folder>/cands.json <folder>/out
 *   npx tsx scripts/build-us-catalog.mts <folder>/out.jsonl
 */
import fs from 'node:fs';
const S=process.argv[2];
const src=fs.readFileSync(new URL('../api/_lib/engine/states.ts', import.meta.url),'utf8');
const states=[...src.matchAll(/abbr: "(\w\w)".*?bbox: \[([^\]]+)\]/g)].map(m=>({k:m[1],b:m[2].replace(/ /g,'')}));
// 50 largest cities: centre points, searched in a 0.5 degree box as well
const C=`New York,-73.98,40.73;Los Angeles,-118.3,34.05;Chicago,-87.68,41.84;Houston,-95.39,29.76;Phoenix,-112.07,33.5;Philadelphia,-75.15,39.99;San Antonio,-98.5,29.45;San Diego,-117.13,32.8;Dallas,-96.79,32.8;Jacksonville,-81.66,30.33;Austin,-97.75,30.3;Fort Worth,-97.33,32.77;San Jose,-121.88,37.31;Columbus,-82.99,39.98;Charlotte,-80.84,35.22;Indianapolis,-86.15,39.78;San Francisco,-122.43,37.76;Seattle,-122.33,47.61;Denver,-104.94,39.74;Oklahoma City,-97.51,35.48;Nashville,-86.78,36.16;Washington,-77.02,38.9;El Paso,-106.43,31.8;Las Vegas,-115.17,36.17;Boston,-71.08,42.33;Detroit,-83.08,42.38;Portland,-122.65,45.53;Louisville,-85.72,38.21;Memphis,-89.97,35.12;Baltimore,-76.61,39.3;Milwaukee,-87.95,43.06;Albuquerque,-106.63,35.11;Tucson,-110.92,32.2;Fresno,-119.78,36.77;Sacramento,-121.47,38.57;Mesa,-111.75,33.4;Atlanta,-84.4,33.76;Kansas City,-94.56,39.09;Colorado Springs,-104.78,38.86;Omaha,-96.02,41.26;Raleigh,-78.64,35.82;Virginia Beach,-76.04,36.8;Long Beach,-118.17,33.8;Miami,-80.21,25.78;Oakland,-122.22,37.79;Minneapolis,-93.27,44.97;Tulsa,-95.93,36.12;Bakersfield,-119.02,35.36;Tampa,-82.46,27.97;Arlington,-97.12,32.71`.split(';').map(s=>{const[n,x,y]=s.split(',');return{k:'city:'+n,b:[+x-.25,+y-.25,+x+.25,+y+.25].map(v=>v.toFixed(2)).join(',')}});
// Two sets of terms: "pipes" (default) and "other" for the remaining utilities contractors meet.
const PIPES=['water main','water line','water distribution','hydrant','water valve','sewer main','gravity main','force main','sanitary sewer','sewer line','storm sewer','storm drain','stormwater pipe','storm inlet','catch basin','manhole','storm main','utilities'];
const OTHER=['electric line','electric distribution','underground electric','overhead electric','primary conductor','transformer','utility pole','street light','pull box','conduit','gas main','gas line','natural gas distribution','gas valve','reclaimed water','recycled water','raw water main','water service line','chilled water','steam line','traffic signal conduit','irrigation main','utility lines'];
const T=process.argv[3]==='other'?OTHER:PIPES;
const out=new Map(); const errs=[]; let n=0;
const jobs=[]; for(const a of [...states,...C]) for(const t of T) jobs.push({a,t,s:1});
async function run(j){
  const u='https://hub.arcgis.com/api/search/v1/collections/dataset/items?'+new URLSearchParams({limit:'100',startindex:String(j.s),bbox:j.a.b,q:j.t});
  for(let i=0;i<4;i++){ try{
    const r=await fetch(u,{signal:AbortSignal.timeout(40000)}); if(!r.ok) throw new Error('http '+r.status);
    const d=await r.json(); const fs_=d.features??[];
    for(const f of fs_){const p=f.properties;const url=(p.url??'').replace(/\/$/,'').replace(/^http:/,'https:');
      if(!/^https:\/\/[^/]+\/.*\/(FeatureServer|MapServer)(\/\d+)?$/i.test(url))continue;
      const k=url.toLowerCase(); const o=out.get(k);
      if(o){if(!o.at.includes(j.a.k))o.at.push(j.a.k);continue;}
      out.set(k,{url,id:p.id,title:p.title??'',owner:p.owner??'',orgId:p.orgId??null,source:p.source??'',license:p.license??'',licenseInfo:String(p.licenseInfo??'').replace(/<[^>]+>/g,' ').slice(0,1500),snippet:String(p.snippet??'').slice(0,300),type:p.type,access:p.access,created:p.created,modified:p.modified,ext:f.geometry?.coordinates?.[0]??null,at:[j.a.k]});}
    if(fs_.length===100&&j.s<(j.a.k.startsWith('city')?201:401)) jobs.push({...j,s:j.s+100});
    return;
  }catch(e){ if(i===3)errs.push([j.a.k,j.t,j.s,String(e)]); await new Promise(r=>setTimeout(r,2000*(i+1)));} }
}
let i=0; await Promise.all(Array.from({length:8},async()=>{while(i<jobs.length){await run(jobs[i++]);if(++n%200===0)console.log(n,'/',jobs.length,out.size,'errs',errs.length);}}));
fs.writeFileSync(S+'/cands.json',JSON.stringify([...out.values()]));
console.log('done',n,out.size,'errs',errs.length,JSON.stringify(errs.slice(0,5)));
