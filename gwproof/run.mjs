import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import { randomUUID } from 'node:crypto';
import {createInterface} from 'node:readline';
const root=await fs.mkdtemp(path.join(import.meta.dirname,'tmp-'));
const state=path.join(root,'state'), plugin=path.join(root,'plugin'), workspace=path.join(root,'workspace');
const cfgFile=path.join(state,'openclaw.json');
const emit=(o)=>console.log('GWPROOF '+JSON.stringify(o));
for(const k of Object.keys(process.env))if(/^(OPENCLAW|ANTHROPIC|CLAUDE|GITHUB|GH_|OPENAI|AWS_|GEMINI|GOOGLE_|TELEGRAM|SLACK|DISCORD|AZURE)|KEY$|TOKEN$|SECRET$|PASSWORD$/i.test(k))delete process.env[k];
Object.assign(process.env,{OPENCLAW_STATE_DIR:state,OPENCLAW_CONFIG_PATH:cfgFile,OPENCLAW_HOME:root,HOME:root,USERPROFILE:root,APPDATA:root,LOCALAPPDATA:root,OPENCLAW_SKIP_CHANNELS:'1',OPENCLAW_SKIP_CRON:'1',OPENCLAW_SKIP_BROWSER_CONTROL_SERVER:'1',OPENCLAW_DISABLE_BONJOUR:'1',OPENCLAW_SKIP_CANVAS_HOST:'1',OPENCLAW_SKIP_GMAIL_WATCHER:'1',OPENCLAW_SKIP_HEARTBEAT:'1',OPENCLAW_SKIP_UPDATE_CHECK:'1',OPENCLAW_SKIP_MODEL_DISCOVERY:'1',OPENCLAW_SKIP_PROVIDER_USAGE:'1'});
await Promise.all([state,plugin,workspace].map(d=>fs.mkdir(d)));
const id='burst-cli', model=id+'/proof';
const write=async (name,data)=>fs.writeFile(path.join(plugin,name),JSON.stringify(data));
await write('package.json',{name:id,version:'1.0.0',openclaw:{extensions:['./index.cjs']}});
await write('openclaw.plugin.json',{id,cliBackends:[id],activation:{onStartup:true},configSchema:{type:'object',additionalProperties:false}});
await fs.copyFile(path.join(import.meta.dirname,'plugin.cjs'),path.join(plugin,'index.cjs'));
const token=randomUUID();
const cfg={gateway:{mode:'local',bind:'loopback',auth:{mode:'token',token},reload:{mode:'off'},controlUi:{enabled:false}},agents:{defaults:{workspace,skipBootstrap:true,model:{primary:model},modelPolicy:{allow:[model]}}},models:{mode:'replace',providers:{[id]:{baseUrl:'http://127.0.0.1:1/v1',api:'openai-responses',apiKey:'synthetic-local-fixture',models:[{id:'proof',name:'proof',input:['text'],reasoning:false,contextWindow:131072,maxTokens:8192,cost:{input:0,output:0,cacheRead:0,cacheWrite:0}}]}}},plugins:{allow:[id],load:{paths:[plugin]},entries:{[id]:{}},slots:{memory:'none'}},skills:{load:{watch:false}},cron:{enabled:false},update:{checkOnStart:false}};
await fs.writeFile(cfgFile,JSON.stringify(cfg));
const load=file=>import(pathToFileURL(path.resolve(file)).href);
let gw;
async function turn(opts){
 const {client}=gw;
 const sessionKey='agent:main:dashboard:burst-'+randomUUID();
 const count=opts.count??512;
 if (!Number.isSafeInteger(count)||count<1||count>50000)throw Error('bad count');
 process.env.BURST_COUNT=String(count);
 await client.request('sessions.patch',{key:sessionKey,model,agentRuntime:id},{timeoutMs:90000});
 await globalThis.gwBegin?.(opts);
 const {runId}=await client.request('agent',{sessionKey,message:'Emit simulated records.',deliver:false,idempotencyKey:randomUUID()},{timeoutMs:90000});
 const result=await client.request('agent.wait',{runId,timeoutMs:120000},{timeoutMs:130000});
 const measurements=await globalThis.gwEnd?.(opts);
 if(result.status!=='ok')throw Error('agent.wait: '+JSON.stringify(result).slice(0,450));
 const history=await client.request('chat.history',{sessionKey});
 if(!JSON.stringify(history).includes('BURST_PROOF_OK'))throw Error('no reply marker '+JSON.stringify(history).slice(-450));
 emit({status:'ok',count,measurements});
}
try{
 const {createServer}=await import('node:net');
 const tmp=createServer();await new Promise(resolve=>tmp.listen(0,'127.0.0.1',resolve));const port=tmp.address().port;await new Promise(resolve=>tmp.close(resolve));
 const {startGatewayServer}=await load('src/gateway/server.ts');
 const {connectGatewayClient}=await load('src/gateway/test-helpers.e2e.ts');
 const server=await startGatewayServer(port,{bind:'loopback',auth:{mode:'token',token},controlUiEnabled:false});
 gw={port,server};
 gw.client=await connectGatewayClient({url:`ws://127.0.0.1:${port}`,token,scopes:['operator.admin','operator.read','operator.write'],mode:'cli',clientName:'cli',timeoutMs:90000});
 emit({status:'ready',port:gw.port});
 if(process.argv.includes('--once'))await turn({count:512});
 else for await(const line of createInterface({input:process.stdin})){if(line==='quit')break;await turn(JSON.parse(line));}
}catch(e){console.error(e.stack);process.exitCode=1;}
finally{await gw?.client?.stopAndWait();await gw?.server.close();setTimeout(()=>process.exit(process.exitCode??0),1500).unref();}
