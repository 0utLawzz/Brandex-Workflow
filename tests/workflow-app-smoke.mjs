import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const base={app_type:'SOLE PROPRIETOR',father_name:'TEST PARENT',cnic:'12345-1234567-1',trading_as:'FIXTURE BUSINESS',address:'FIXTURE ADDRESS',selection_menu:'A',client_code:'010',case_no:'001'};
const rows=[{...base,id:101,client_id:11,applicant_name:'SYNTHETIC FIRST'},{...base,id:102,client_id:11,case_no:'002',applicant_name:'SYNTHETIC SECOND'},{...base,id:201,client_id:12,applicant_name:'SYNTHETIC OTHER'}];
const hits=[];
const backend=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname!='/rest/v1/trademark_records'){res.writeHead(404);return res.end(JSON.stringify({message:'Mock unsupported endpoint'}))}
 const client=u.searchParams.get('client_id');
 const caseId=u.searchParams.get('id');
 hits.push({client,caseId});
 let matched=rows.filter(row=>client===('eq.'+row.client_id)&&(!caseId||caseId===('eq.'+row.id)||caseId.startsWith('lt.')&&row.id<Number(caseId.slice(3)))).sort((a,b)=>b.id-a.id);
 res.writeHead(200,{'Content-Type':'application/json','Content-Range':matched.length?'0-'+(matched.length-1)+'/'+matched.length:'*/0'});
 res.end(JSON.stringify(matched.map(({client_id,...row})=>row)));
});
await new Promise(r=>backend.listen(0,'127.0.0.1',r)); const dbPort=backend.address().port;
const port=32219;
const env={...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',APP_ACCESS_USER:'qa-fixture-user',APP_ACCESS_PASSWORD:'qa-local-synthetic-only',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+dbPort,SUPABASE_SERVICE_ROLE_KEY:'fixture-local-test-only',APPS_SCRIPT_RECORDS_TOKEN:'',VERCEL:'0'};
const app=spawn(process.execPath,['.next/standalone/server.js'],{env,stdio:['ignore','pipe','pipe']});let logs=''; app.stdout.on('data',b=>logs+=b);app.stderr.on('data',b=>logs+=b);
const origin='http://127.0.0.1:'+port;
try{
 for(let i=0;i<35;i++){try{if((await fetch(origin+'/login')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500))}
 let resp=await fetch(origin+'/trademark-application',{redirect:'manual'});assert.equal(resp.status,307);
 resp=await fetch(origin+'/api/database',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({operation:'getClientApplicants',clientId:11})});assert.equal(resp.status,401);
 resp=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({username:'qa-fixture-user',password:'qa-local-synthetic-only'})});assert.equal(resp.status,200);const cookie=resp.headers.get('set-cookie').split(';')[0];
 resp=await fetch(origin+'/trademark-application',{headers:{cookie}});assert.equal(resp.status,200);assert.equal(resp.headers.get('referrer-policy'),'same-origin');
 for(const path of ['/clients','/records','/']){resp=await fetch(origin+path,{headers:{cookie}});assert.equal(resp.status,200);assert.equal(resp.headers.get('referrer-policy'),'strict-origin');}
 async function api(body){const response=await fetch(origin+'/api/database',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)});return {status:response.status,body:await response.json()}}
 let result=await api({operation:'getClientApplicants',clientId:11});assert.equal(result.status,200,JSON.stringify(result.body));assert.deepEqual(result.body.result.map(x=>x.id),[102,101]);assert.equal(Object.hasOwn(result.body.result[0],'cnic'),false);
 result=await api({operation:'getClientApplicant',clientId:11,recordId:102});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.result.applicant_name,'SYNTHETIC SECOND');
 result=await api({operation:'getClientApplicant',clientId:11,recordId:201});assert.equal(result.status,404,JSON.stringify(result.body));
 result=await api({operation:'getClientApplicants',clientId:12});assert.equal(result.status,200);assert.deepEqual(result.body.result.map(x=>x.id),[201]);
 assert(hits.some(x=>x.client==='eq.11'&&x.caseId==='eq.201'));
 console.log('PASS: built app login, protected route + API, client-scoped applicant list and readback, cross-client record rejection, switching identities (synthetic local HTTP fixture).');
}catch(e){console.error(e.message);process.exitCode=1;}finally{app.kill();backend.close();}
