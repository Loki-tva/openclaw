module.exports = {id:'burst-cli',register(api){api.registerCliBackend({
 id:'burst-cli',modelProvider:'burst-cli',bundleMcp:false,
 config:{command:process.execPath,args:['--version'],input:'arg',output:'jsonl',jsonlDialect:'claude-stream-json',sessionMode:'none'},
 prepareExecution(){return {executeV2:async function*(){
 const count=Number(process.env.BURST_COUNT??512);
 const record={type:'system',subtype:'status',status:'я'.repeat(153)};
 console.log('BURST_BEGIN '+count);
 await globalThis.gwBurstBegin?.();
 for(let i=0;i<count;i++)yield record;
 await globalThis.gwBurstEnd?.();
 console.log('BURST_END '+count);
 yield {type:'result',subtype:'success',result:'BURST_PROOF_OK',is_error:false,session_id:'burst-proof'};
 }}}});}};
