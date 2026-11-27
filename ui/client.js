import {actions, community, homebrew, releases, winget} from './public.js';

const $ = id => document.getElementById(id);
const sources = new Map();
// Providers that accept browser requests are checked from the page itself, so they
// stay current even when GitHub delays the scheduled snapshot. Intervals keep all
// GitHub calls (about 25 an hour) under its anonymous limit of 60 per hour per IP.
const browserChecks = {releases:[releases,10],actions:[actions,10],community:[community,10],winget:[winget,30],brew:[homebrew,360]};
const storeKey = 'parrotia-analytics-live-v1';
let snapshot = {generatedAt:null,sources:[]}, liveFailures = [], lastLiveCheck = null;
const saved = (() => { try { return JSON.parse(localStorage.getItem(storeKey)) || {}; } catch { return {}; } })();
const liveReadings = new Map(Object.entries(saved.readings || {}));
const attempts = new Map(Object.entries(saved.attempts || {}));
function persist() {
  try { localStorage.setItem(storeKey, JSON.stringify({readings:Object.fromEntries(liveReadings),attempts:Object.fromEntries(attempts)})); } catch {}
}
function ago(iso) {
  const ms = Date.now()-Date.parse(iso);
  if (!Number.isFinite(ms)) return 'pending';
  const min = Math.round(ms/60000);
  if (min < 1) return 'just now';
  if (min < 60) return min+' min ago';
  if (min < 48*60) return Math.round(min/60)+' h ago';
  return new Date(iso).toLocaleDateString();
}
const fmt = new Intl.NumberFormat();
const dateFmt = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'UTC'});
const longDate = value => value ? new Date(value).toLocaleString() : 'Pending';
const shortDate = iso => dateFmt.format(new Date(iso+'T00:00:00Z'));
const value = n => typeof n === 'number' ? fmt.format(n) : n ?? '—';
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const signals = {usage:'App activity',installed:'Installed base',unattributed:'Distribution',automation:'Automation',mirror:'Known mirrors',context:'Context'};
const statuses = {loading:'Checking…',snapshot:'Saved reading',stale:'Saved reading',error:'Unavailable',ok:'Available',listing:'Listing only',unreported:'No published row'};
const marks = {pypi:'Py',releases:'GH',actions:'CI',fedora:'Fe',brew:'Hb',piwheels:'Pi',geography:'Sn',community:'GH',winget:'WG'};
let shownSource;
let days=30, running=false, live=true, timer, detailId;
const descriptions={overview:['Distribution overview','Public downloads, known mirrors and automation across ParrotIA’s release channels.'],sources:['Data sources','Inspect each provider’s latest reading, reporting period and access requirements.'],guide:['Metric guide','How to interpret app activity, package transfers and automated traffic.']};

function nav() {
  const tab=Object.hasOwn(descriptions,location.hash.slice(1))?location.hash.slice(1):'overview';
  for (const name of Object.keys(descriptions)) $(name).hidden=tab!==name;
  [$('heading').textContent,$('subtitle').textContent]=descriptions[tab];
  document.querySelectorAll('nav a').forEach(a=>{if (a.hash==='#'+tab) a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
}
function kpi(id,title,icon,style,index,hint) {
  const s=sources.get(id),metric=s?.metrics?.[index];
  const n=metric?.value;
  const note=s?.status==='error'?'Source unavailable':hint;
  const saved=s?.status==='stale'||s?.status==='snapshot'?' · saved':'';
  return '<button class="kpi '+style+'" data-open="'+id+'"><span class="kphead"><span class="icon" aria-hidden="true">'+icon+'</span>'+title+'</span><span class="big">'+value(n)+'</span><span class="sub">'+esc(note)+saved+'</span></button>';
}
function chart() {
  const s=sources.get('pypi');
  if (!s?.series?.length) { $('chart').innerHTML='<p class="empty">Daily download history is unavailable.</p>';return; }
  const end=s.series.at(-1).date,day=86400000,start=Date.parse(end)-(days-1)*day;
  const byDay=new Map(s.series.map(row=>[row.date,row]));
  const rows=Array.from({length:days},(_,i)=>{const date=new Date(start+i*day).toISOString().slice(0,10);return byDay.get(date) || {date,other:null,mirrors:null};});
  const width=Math.max(270,$('chart').clientWidth),left=40,top=16,bottom=173,right=width-12,step=(right-left)/days,bw=Math.min(48,step*.76);
  const max=Math.max(1,...rows.map(r=>(r.other??0)+(r.mirrors??0)));
  const unit=10**Math.floor(Math.log10(max));
  const ceiling=Math.ceil(max/unit*2)/2*unit;
  const y=n=>bottom-(bottom-top)*n/ceiling;
  let svg='<svg class="trend" viewBox="0 0 '+width+' 204" role="img" aria-label="Daily PyPI package downloads, stacked by unattributed traffic and known mirrors">';
  for (let i=0;i<=4;i++) {
    const n=Math.round(ceiling*i/4),h=y(n);
    svg+='<path d="M'+left+' '+h+'H'+right+'" stroke="#dce5dd" stroke-dasharray="3 4"/><text class="axis" x="'+(left-7)+'" y="'+(h+4)+'" text-anchor="end">'+value(n)+'</text>';
  }
  rows.forEach((r,i)=>{
    const x=left+i*step+(step-bw)/2,other=r.other??0,m=r.mirrors??0;
    const label=shortDate(r.date)+' · Unattributed '+value(r.other)+' · Mirrors '+value(r.mirrors);
    svg+='<g data-tip="'+esc(label)+'"><title>'+esc(label)+'</title><rect x="'+(left+i*step)+'" y="'+top+'" width="'+step+'" height="'+(bottom-top)+'" fill="transparent"/>';
    if (r.other!==null) svg+='<rect x="'+x+'" y="'+y(other)+'" width="'+bw+'" height="'+(bottom-y(other))+'" fill="#287354"/>';
    if (m) svg+='<rect x="'+x+'" y="'+y(other+m)+'" width="'+bw+'" height="'+(y(other)-y(other+m))+'" fill="#b6a6dc"/>';
    if (r.other===null||r.mirrors===null) svg+='<circle cx="'+(x+bw/2)+'" cy="'+(bottom+4)+'" r="1.4" fill="#66776a"/>';
    svg+='</g>';
  });
  [0,Math.round((days-1)/3),Math.round((days-1)*2/3),days-1].forEach((i,j)=>{
    svg+='<text class="axis" text-anchor="'+(j===0?'start':j===3?'end':'middle')+'" x="'+(j===0?left:j===3?right:left+(i+.5)*step)+'" y="197">'+shortDate(rows[i].date)+'</text>';
  });
  const missing=rows.filter(r=>r.other===null||r.mirrors===null).length;
  $('chart').innerHTML=svg+'</svg><div class="chartnote">'+esc((days-missing)+' of '+days+' days fully reported · through '+shortDate(end))+'</div>';
  const note=$('chart').querySelector('.chartnote'),defaultText=note.textContent;
  $('chart').onpointermove=e=>{note.textContent=e.target.closest('[data-tip]')?.dataset.tip||defaultText;};
  $('chart').onpointerleave=()=>{note.textContent=defaultText;};
}
function platforms() {
  const rows=sources.get('releases')?.breakdown||[],max=Math.max(1,...rows.map(r=>r.value));
  $('platforms').innerHTML=rows.length?'<div class="bars">'+rows.map(r=>'<div><div class="barlabel"><span>'+esc(r.label)+'</span><strong>'+value(r.value)+'</strong></div><div class="track"><div style="width:'+100*r.value/max+'%"></div></div></div>').join('')+'</div>':'<p class="empty">Platform totals are unavailable.</p>';
}
function directory(id,list) {
  const head='<div class="tablehead"><span>Source</span><span>Signal</span><span>Latest reading</span><span>Status</span><span></span></div>';
  $(id).innerHTML=head+list.map(s=>{
    const m=s.metrics[0], desc=(m?.label??s.summary??statuses[s.status])+(s.fetchedAt?' · '+ago(s.fetchedAt):'');
    const status=statuses[s.status]+(s.origin==='browser'?' · live':'');
    return '<button class="sourcebtn sourcerow" data-open="'+s.id+'"><span class="sourceidentity"><span class="sourceicon" aria-hidden="true">'+marks[s.id]+'</span><span><strong>'+esc(s.name)+'</strong><small>'+esc(s.group)+'</small></span></span><span class="badge '+s.kind+'">'+signals[s.kind]+'</span><span class="reading">'+(m?value(m.value)+'<small>'+esc(desc)+'</small>':esc(desc))+'</span><span class="status">'+esc(status)+'</span><span class="chev" aria-hidden="true">›</span></button>';
  }).join('');
}
function render() {
  $('kpis').innerHTML=kpi('pypi','Non-mirror downloads','↓','primary',0,'PyPI · 30-day window')+kpi('pypi','Known mirrors','⧉','purple',1,'PyPI · 30-day window')+kpi('actions','Workflow runs','⚙','amber',0,'GitHub Actions · 30 days')+kpi('releases','Release downloads','↓','',0,'GitHub assets · lifetime');
  chart();platforms();
  const all=[...sources.values()];
  directory('previewrows',all.slice(0,5));
  directory('allrows',all.filter(s=>$('filter').value==='all'||s.kind===$('filter').value));
  if ($('detail').open && sources.get(detailId)!==shownSource) fillDetail(detailId);
}
function row(label,v) { return '<div class="detailrow"><span>'+esc(label)+'</span><b>'+esc(value(v))+'</b></div>'; }
function fillDetail(id) {
  const s=sources.get(id);if (!s) return;
  shownSource=s;
  const expanded = new Set([...$('detailbody').querySelectorAll('details[open] summary')].map(el=>el.textContent));
  $('detailtitle').textContent=s.name;
  const metrics=s.metrics.map(m=>'<li><span>'+esc(m.label)+'<small>'+esc(m.period)+'</small></span><strong>'+value(m.value)+'</strong></li>').join('');
  const detail=s.details?.length?'<details><summary>'+ (id==='releases'?'Release assets':'Breakdown')+' ('+s.details.length+')</summary>'+s.details.map(r=>row(r.label,r.value)).join('')+'</details>':'';
  const daily=s.series?'<details><summary>Daily observations ('+s.series.length+')</summary>'+s.series.slice().reverse().map(r=>row(r.date,value(r.other)+' unattributed / '+value(r.mirrors)+' mirrors')).join('')+'</details>':'';
  $('detailbody').innerHTML='<span class="badge '+s.kind+'">'+signals[s.kind]+'</span><p>'+esc(s.note??'Checking this provider…')+'</p>'+
    (s.problem?'<p class="notice">'+esc(s.problem)+' Showing the last successful reading.</p>':'')+
    (s.summary?'<strong>'+esc(s.summary)+'</strong>':'')+'<ul class="dmetrics">'+metrics+'</ul>'+detail+daily+
    '<p class="stamp">'+esc(statuses[s.status])+' · '+(browserChecks[id]?'Checked from this browser every '+browserChecks[id][1]+' min':'From the scheduled snapshot (hourly when GitHub runs it on time)')+(s.fetchedAt?'<br>Retrieved '+esc(longDate(s.fetchedAt))+' ('+esc(ago(s.fetchedAt))+')':'')+'</p><a class="reference" href="'+esc(s.url)+'" target="_blank" rel="noreferrer">Open provider source</a>';
  $('detailbody').querySelectorAll('details').forEach(el=>{el.open=expanded.has(el.querySelector('summary').textContent);});
}
function show(id) {
  if (!sources.has(id)) return;
  detailId=id;fillDetail(id);$('detail').showModal();
}
async function read(path){
  const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(45000)});
  if (!response.ok) throw new Error('Dashboard server returned '+response.status);
  return response.json();
}
// A browser reading replaces the snapshot's only when it is newer.
function merge() {
  for (const s of snapshot.sources) {
    const l=liveReadings.get(s.id);
    sources.set(s.id, l && !(Date.parse(s.fetchedAt)>=Date.parse(l.fetchedAt)) ? {...s,...l,problem:undefined} : s);
  }
}
async function checkBrowserSources(force) {
  const now=Date.now();
  const due=Object.entries(browserChecks).filter(([id,[,minutes]])=>{
    const s=sources.get(id);
    if (!s) return false;
    const last=Math.max(Date.parse(s.fetchedAt)||0, attempts.get(id)||0);
    return now-last >= (force ? 60000 : minutes*60000);
  });
  if (!due.length) return;
  liveFailures=liveFailures.filter(name=>!due.some(([id])=>sources.get(id).name===name));
  await Promise.all(due.map(async ([id,[load]])=>{
    attempts.set(id,now);
    try {
      const {metrics=[],note,summary,breakdown,details,status='ok'}=await load();
      const at=new Date().toISOString();
      liveReadings.set(id,JSON.parse(JSON.stringify({metrics,note,summary,breakdown,details,status,fetchedAt:at,checkedAt:at,origin:'browser'})));
    } catch {
      liveFailures.push(sources.get(id).name);
    }
  }));
  lastLiveCheck=new Date().toISOString();
  persist();
}
function showStatus() {
  const age=snapshot.generatedAt?ago(snapshot.generatedAt):'unavailable';
  $('checked').textContent=(lastLiveCheck?'Live check '+new Date(lastLiveCheck).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+' · ':'')+'Snapshot '+age;
  const notices=[];
  const snapshotOnly=snapshot.sources.filter(s=>!browserChecks[s.id]).map(s=>s.name);
  if (snapshot.generatedAt && Date.now()-Date.parse(snapshot.generatedAt)>3*3600000) notices.push('The scheduled snapshot ('+snapshotOnly.join(', ')+') was published '+age+'; GitHub has delayed its hourly run.');
  const problems=[...sources.values()].filter(s=>s.status==='stale'||s.status==='error').map(s=>s.name);
  const failed=[...new Set([...problems,...liveFailures])];
  if (failed.length) notices.push('Latest check unavailable for '+failed.join(', ')+'. Showing each source’s last dated reading.');
  $('alert').textContent=notices.join(' ');
  $('alert').hidden=!notices.length;
}
async function refresh(force=false) {
  if (running) return;
  running=true;$('refresh').disabled=true;$('checked').textContent='Checking sources…';
  try {
    try { snapshot=await read('./data.json'); }
    catch (error) { if (!snapshot.sources.length) throw error; }
    merge();render();
    await checkBrowserSources(force);
    merge();render();showStatus();
  } catch {
    $('checked').textContent='Update failed';$('alert').hidden=false;$('alert').textContent='The dashboard could not be reached. Use Refresh to try again.';
  } finally {running=false;$('refresh').disabled=false;}
}
$('refresh').onclick=()=>refresh(true);
$('period').onclick=e=>{const b=e.target.closest('[data-days]');if(!b)return;days=Number(b.dataset.days);$('period').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));chart();};
$('live').onclick=()=>{live=!live;$('live').setAttribute('aria-pressed',String(live));$('live').querySelector('span').textContent=live?'Auto-refresh on':'Auto-refresh off';if(live)refresh();};
$('filter').onchange=render;
document.addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b)show(b.dataset.open);});
$('close').onclick=()=>$('detail').close();
$('detail').onclick=e=>{if(e.target===$('detail')&&!e.target.matches(':hover'))$('detail').close();};
window.addEventListener('hashchange',nav);
function schedule(){clearInterval(timer);if(!document.hidden)timer=setInterval(()=>{if(live)refresh();},60000);}
document.addEventListener('visibilitychange',()=>{schedule();if(live&&!document.hidden)refresh();});
new ResizeObserver(()=>{if (!$('overview').hidden) chart();}).observe($('chart'));
nav();schedule();refresh();
