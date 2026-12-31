const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const express=require('express');
const {createImportTailorController}=require(path.join(process.env.IMPORT_BUILD||path.join(__dirname,'../dist'),'controllers/cvImportTailorController.js'));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
async function fixture(extract,generate,importOnly=false){
 const app=express();let file;
 app.post(importOnly?'/cv/import':'/import',(req,res,next)=>{file={buffer:Buffer.from('Synthetic CV only')};req.file=file;req.body=importOnly?{jobTitle:'',jobDescription:''}:{jobTitle:'Developer',jobDescription:'React'};res.locals.importExtension='.txt';res.locals.tailoringAllowance={allowed:true,remaining:3};next();},createImportTailorController(extract,generate));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 return {url:`http://127.0.0.1:${server.address().port}${importOnly?'/cv/import':'/import'}`,close:()=>new Promise(resolve=>server.close(resolve)),getBuffer:()=>file.buffer};
}
test('stream emits real checkpoints before delayed work finishes and only then sends the result',async()=>{
 const extraction=deferred(),generation=deferred();const f=await fixture(()=>extraction.promise,()=>generation.promise);
 try{
  const response=await fetch(f.url,{method:'POST',headers:{Accept:'application/x-ndjson'}});assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/ndjson/);
  const reader=response.body.getReader();const decode=new TextDecoder();let text=decode.decode((await reader.read()).value);assert.match(text,/"percent":25/);assert.doesNotMatch(text,/"result"/);
  extraction.resolve('React developer');text+=decode.decode((await reader.read()).value);assert.match(text,/"percent":50/);assert.doesNotMatch(text,/"result"/);
  generation.resolve({cvData:{summary:'React developer'},summary:'Original facts, clearer wording',suggestions:[]});
  for(;;){const chunk=await reader.read();if(chunk.done)break;text+=decode.decode(chunk.value);}
  const events=text.trim().split('\n').map(JSON.parse);assert.deepEqual(events.filter(e=>e.type==='progress').map(e=>e.percent),[25,50,75]);assert.equal(events.at(-1).type,'result');assert.equal(events.at(-1).body.cvData.summary,'React developer');assert.equal(events.at(-1).body.allowance.remaining,3);assert.equal(f.getBuffer().length,0);
 }finally{await f.close();}
});
test('streamed failure never emits completion or raw provider errors',async()=>{
 const f=await fixture(async()=>{throw new Error('secret provider detail');},async()=>assert.fail());
 try{const response=await fetch(f.url,{method:'POST',headers:{Accept:'application/x-ndjson'}});const text=await response.text();const events=text.trim().split('\n').map(JSON.parse);assert.equal(events.at(-1).type,'error');assert.match(events.at(-1).body.message,/unchanged/);assert.doesNotMatch(text,/secret provider detail/);assert.ok(!events.some(e=>e.type==='result'||e.percent===100));}finally{await f.close();}
});
test('successful upload tailoring logs routing separately from the JSON response',async t=>{
 const info=t.mock.method(console,'info',()=>{});
 const f=await fixture(async()=>'React developer',async()=>({
  cvData:{summary:'React developer'},summary:'React developer',suggestions:[],
  routing:{provider:'groq',model:'openai/gpt-oss-120b'},
 }));
 try{
  const response=await fetch(f.url,{method:'POST'});
  assert.match(response.headers.get('content-type'),/application\/json/);
  const body=await response.json();
  assert.equal(body.cvData.summary,'React developer');
  assert.equal(body.routing,undefined);
  assert.deepEqual(info.mock.calls.map(call=>call.arguments),[
   ['[tailoring] completed','{"provider":"groq","model":"openai/gpt-oss-120b"}'],
  ]);
 }finally{await f.close();}
});

test('successful import logs only routing and leaves the response unchanged',async t=>{
 const info=t.mock.method(console,'info',()=>{});
 const f=await fixture(async()=>'Original CV text for a React developer',async(_text,title,description)=>{assert.equal(title,'');assert.equal(description,'');return {cvData:{summary:'Original CV'},summary:'Unwanted rewrite',suggestions:[],routing:{provider:'groq',model:'openai/gpt-oss-120b',privateText:'secret'}};},true);
 try{
  const response=await fetch(f.url,{method:'POST',headers:{Accept:'application/x-ndjson'}});
  const events=(await response.text()).trim().split('\n').map(JSON.parse);
  const body=events.at(-1).body;
  assert.equal(body.cvData.summary,'Original CV');assert.equal(body.summary,'');assert.deepEqual(body.suggestions,[]);
  assert.equal(body.routing,undefined);assert.ok(events.some(e=>e.stage==='Extracting your CV details'));
  assert.deepEqual(info.mock.calls.map(call=>call.arguments),[['[cv-import] completed','{"provider":"groq","model":"openai/gpt-oss-120b"}']]);
 }finally{await f.close();}
});

test('a busy AI service is reported as busy, not as an unreadable CV',async()=>{
 const {AIBusyError}=require('../dist/utils/aiClient.js');
 const f=await fixture(async()=>'text',async()=>{throw new AIBusyError();});
 try{const response=await fetch(f.url,{method:'POST'});assert.equal(response.status,503);assert.match((await response.json()).message,/busy right now.*draft is unchanged/);}finally{await f.close();}
});
