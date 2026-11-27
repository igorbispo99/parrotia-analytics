import {copyFile, mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {sources} from './sources.mjs';

const ids = ['pypi','releases','actions','fedora','brew','piwheels','geography','community','winget'];
const assets = ['index.html','client.js','style.css','parrotia.png'];
assert.deepEqual(sources.map(source => source.id), ids);
const stamp = new Date().toISOString();
async function previousSnapshot() {
  for (const file of ['.cache/data.json', 'seed.json']) {
    try { return JSON.parse(await readFile(file,'utf8')).sources; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return [];
}

// Only provider-derived display fields enter the published JSON, including when reusing an old observation.
function displayFields(data) {
  const out = {metrics: data.metrics.map(({label,value,period,kind}) => ({label,value,period,kind})), note:data.note};
  if (data.summary) out.summary=data.summary;
  if (data.series) out.series=data.series.map(({date,other,mirrors}) => ({date,other,mirrors}));
  for (const key of ['details','breakdown']) {
    if (data[key]) out[key]=data[key].map(({label,value})=>({label,value}));
  }
  return out;
}
const previous = new Map((await previousSnapshot()).map(s=>[s.id,s]));
const reports = await Promise.all(sources.map(async ({load, ...source}) => {
  const prior = previous.get(source.id);
  if (prior && ['ok','listing','unreported'].includes(prior.status) && Date.now()-Date.parse(prior.fetchedAt)<source.minutes*60000) {
    return {...source,...displayFields(prior),status:prior.status,fetchedAt:prior.fetchedAt,checkedAt:prior.checkedAt};
  }
  try {
    const fresh=await load();
    console.log(source.name, fresh.status || 'ok');
    return {...source,...displayFields(fresh),status:fresh.status || 'ok',fetchedAt:stamp,checkedAt:stamp};
  } catch {
    console.warn(source.name,'unavailable');
    if (prior?.fetchedAt) return {...source,...displayFields(prior),status:'stale',problem:'Provider unavailable.',fetchedAt:prior.fetchedAt,checkedAt:stamp};
    return {...source,status:'error',metrics:[],note:'Provider unavailable.',checkedAt:stamp};
  }
}));
assert(reports.some(row=>row.fetchedAt), 'No public readings available.');
const data=JSON.stringify({generatedAt:stamp,sources:reports})+'\n';
await mkdir('dist',{recursive:true});
for(const asset of assets) await copyFile('ui/'+asset,'dist/'+asset);
await writeFile('dist/data.json',data);
// The page reuses the anonymous collectors for providers that accept browser requests.
await copyFile('public.mjs','dist/public.js');
assert.deepEqual((await readdir('dist')).sort(),[...assets,'data.json','public.js'].sort());
await mkdir('.cache',{recursive:true});
await writeFile('.cache/data.json',data);
