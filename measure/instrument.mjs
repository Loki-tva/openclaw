import {registerHooks} from 'node:module';
import {Session} from 'node:inspector/promises';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {isMainThread} from 'node:worker_threads';
import {cpus,freemem} from 'node:os';
const variant=process.env.TAIL_VARIANT;
const base=variant==='base';
let active, session, start, busy, tick, burstStart, cpu, osBefore;
const state={};
const histogram=monitorEventLoopDelay({resolution:1});
const host=()=>cpus().reduce((r,c)=>[r[0]+c.times.idle,r[1]+Object.values(c.times).reduce((a,b)=>a+b,0)],[0,0]);
if(isMainThread){
 if(!['base','head'].includes(variant))throw Error('set TAIL_VARIANT');
 globalThis.tailWork={encode(s){if(active)active.units+=s.length;return Buffer.from(s)},read(t){if(active)active.reads++;return t.text()},record(s){if(active){active.records++;active.input+=s.length;}return s}};
 registerHooks({load(url,ctx,next){
  const file=new URL(url).pathname;
  const runner=file.endsWith('/src/agents/cli-runner/execute-process.ts');
  const result=next(runner&&base?new URL('./src/agents/cli-runner/execute-process.ts',import.meta.url).href:url,ctx);
  if(!runner&&!file.endsWith('/src/agents/cli-runner/diagnostic-tail.ts')&&!file.endsWith('/src/utils/utf8-truncate.ts'))return result;
  let s=String(result.source);
  if(runner){
   if(!s.includes(base?'stdoutTail=truncateUtf8Suffix':'stdoutTail.append('))throw Error('runner mismatch');
   s=s.replace('stdoutHash.update(chunk)','stdoutHash.update(globalThis.tailWork.record(chunk))');
   if(!base)s=s.replace(/(stdoutTail|stderrTail)\.text\(\)/g,'globalThis.tailWork.read($1)');
   state.runner=variant;
  }else if(!base&&file.endsWith('/diagnostic-tail.ts')){
   s=s.replace('Buffer.from(pending?', 'globalThis.tailWork.encode(pending?');
  }else if(base&&file.endsWith('/utf8-truncate.ts')){
   s=s.replace(/Buffer\d?\.from\(Number\.isInteger/, 'globalThis.tailWork.encode(Number.isInteger');
  }else return result;
  if(!s.includes('globalThis.tailWork.'))throw Error('instrumentation mismatch '+file);
  return {...result,source:s};
 }});
 globalThis.gwBegin=async(opts)=>{
   active={variant,units:0,reads:0,input:0,records:0};
   if(opts.profile){session=new Session();session.connect();await session.post('Profiler.enable');await session.post('Profiler.setSamplingInterval',{interval:250});}
   histogram.enable();histogram.reset();osBefore=host();start=performance.now();
 };
 globalThis.gwBurstBegin=async()=>{
   if(session)await session.post('Profiler.start');
   cpu=process.cpuUsage();burstStart=performance.now();
   tick=new Promise(resolve=>setImmediate(()=>resolve(performance.now()-burstStart)));
 };
 globalThis.gwBurstEnd=async()=>{
   active.burstMs=performance.now()-burstStart;
   const cost=process.cpuUsage(cpu);active.cpuMs=(cost.user+cost.system)/1000;
   if(session){const {profile}=await session.post('Profiler.stop');session.disconnect();session=null;writeFileSync(new URL(variant+'.cpuprofile',import.meta.url),JSON.stringify(profile));}
 };
 globalThis.gwEnd=async()=>{
   active.rpcMs=performance.now()-start;active.immediateMs=await tick;
   histogram.disable();active.maxDelayMs=histogram.max/1e6;active.p95DelayMs=histogram.percentile(95)/1e6;
   const after=host();active.hostBusyPct=100*(1-(after[0]-osBefore[0])/(after[1]-osBefore[1]));active.freeMB=Math.round(freemem()/1048576);
   if(!state.runner||!active.records||!active.units||!active.burstMs)throw Error('missing instrumentation '+JSON.stringify(active));
   const m=active;active=null;return m;
 };
}
