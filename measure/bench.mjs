import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {cpus,platform,arch,totalmem} from 'node:os';
import {appendFileSync} from 'node:fs';
const runner=fileURLToPath(new URL('../gwproof/run.mjs', import.meta.url));
const raw=new URL('results.ndjson',import.meta.url);
const count=Number(process.argv[2]||1500);
const workers=[];
async function start(variant){
 const p=spawn(process.execPath,['--import','tsx','--import',new URL('instrument.mjs',import.meta.url).href,runner],{env:{...process.env,TAIL_VARIANT:variant},stdio:['pipe','pipe','pipe']});
 workers.push(p);
 const lines=createInterface({input:p.stdout})[Symbol.asyncIterator]();
 let err='';p.stderr.on('data',b=>{err=(err+b).slice(-2500)});
 const read=async()=>{for(;;){const {done,value}=await lines.next();if(done)throw Error(variant+' exited '+err.replace(/[A-Za-z0-9_-]{28,}/g,'[redacted]'));if(value.startsWith('GWPROOF '))return JSON.parse(value.slice(8));}};
 const init=await read();if(init.status!=='ready')throw Error('Not ready');console.log(variant,'ready');
 return async(phase,i)=>{p.stdin.write(JSON.stringify({count,profile:phase==='profile'})+'\n');const o=await read();const m=o.measurements;if(o.status!=='ok'||m.variant!==variant||m.records<count||m.reads!==0)throw Error('unexpected run '+JSON.stringify(o));const line=JSON.stringify({phase,i,count,...m});console.log(line);appendFileSync(raw,line+'\n');};
}
const deadline=setTimeout(()=>{for(const p of workers)p.kill();},1100000);
try{
 console.log(process.version,platform(),arch(),cpus()[0].model,cpus().length,totalmem());
 const a=await start('base');await a('warmup',0);const b=await start('head');await b('warmup',0);
 for(let i=1;i<=5;i++){await a('measure',i);await b('measure',i);}
 await a('profile',6);await b('profile',6);
}finally{clearTimeout(deadline);for(const p of workers){if(p.exitCode===null){p.stdin.end('quit\n');const t=setTimeout(()=>p.kill(),30000);p.once('exit',()=>clearTimeout(t));}}}
