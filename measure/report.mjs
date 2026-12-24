import {readFileSync,writeFileSync} from 'node:fs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const rows=read('results.ndjson').trim().split('\n').map(s=>JSON.parse(s));
for(const v of ['base','head']){
 const data=rows.filter(r=>r.variant===v&&r.phase==='measure');
 if(data.length!==5)throw Error('expected five samples');
 console.log(v);
 for(const k of ['records','input','units','reads','burstMs','immediateMs','cpuMs','maxDelayMs','p95DelayMs','rpcMs','hostBusyPct','freeMB']){
  const a=data.map(r=>r[k]).sort((x,y)=>x-y);console.log(k,'median / p95 [min..max]',...[a[2],a[4],a[0],a[4]].map(x=>Number(x.toFixed(3))));
 }
 const profile=JSON.parse(read(v+'.cpuprofile'));
 const calls=new Map();const nodes=new Map(profile.nodes.map(n=>[n.id,n]));
 const parents=new Map();for(const n of profile.nodes){for(const c of n.children||[])parents.set(c,n.id);n.callFrame.url=n.callFrame.url.replace(/\\/g,'/').split('/').pop().split('?')[0];if(n.callFrame.url.startsWith('data:')||n.callFrame.url.length>100)n.callFrame.url='other';}
 for(let id of profile.samples){const seen=new Set();for(;id;id=parents.get(id)){const f=nodes.get(id).callFrame;const k=f.functionName+'@'+f.url;if(!seen.has(k))calls.set(k,(calls.get(k)||0)+1);seen.add(k);}}
 console.log('samples',profile.samples.length,'inclusive');console.log([...calls].filter(([s])=>/truncateUtf8Suffix|diagnostic-tail|consumeStdout|execute-plugin|execute-process|utf8-truncate/.test(s)).sort((a,b)=>b[1]-a[1]).slice(0,12));
 writeFileSync(new URL(v+'.redacted.cpuprofile',import.meta.url),JSON.stringify(profile));
}
