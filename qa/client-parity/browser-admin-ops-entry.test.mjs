import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

globalThis.window={location:{pathname:'/admin/analytics'},matchMedia:()=>({matches:false})};
globalThis.document={querySelector:()=>null};
globalThis.localStorage={getItem:()=>null};
globalThis.sessionStorage={getItem:()=>null};
const locations=[fileURLToPath(new URL('../../public', import.meta.url))];
if (process.env.POORUP_ADMIN_OPS_BASELINE) locations.push(resolve(process.env.POORUP_ADMIN_OPS_BASELINE,'public'));
const adapters=await Promise.all(locations.map(publicDir=>import(pathToFileURL(resolve(publicDir,'clientAdminOps.js')).href)));
const ok=payload=>({ok:true,status:200,json:async()=>payload});

test('only known read models can use the credential-aware transport, never an action or arbitrary route',async()=>{
  const signal=new AbortController().signal;
  for (const {fetchOps} of adapters) {
    const reads=[];
    const fetcher=async(path,init)=>{
      reads.push(path);
      assert.equal(init.credentials,'include');
      assert.equal(init.cache,'no-store');
      assert.equal(init.method,'GET');
      assert.equal(init.signal,signal);
      assert.equal(init.body,undefined);
      return ok({health:{state:'healthy'},rooms:[{id:'r-a1b2c3',phase:'lobby'}],range:'month',entries:[],extra:'DO_NOT_RENDER'});
    };
    const options={fetcher,signal,range:'month'};
    assert.equal((await fetchOps('status',options)).model.health.state,'healthy');
    assert.equal((await fetchOps('rooms',options)).model.rooms[0].id,'r-a1b2c3');
    assert.equal((await fetchOps('bots',options)).model.range,'month');
    assert.deepEqual((await fetchOps('audit',options)).model.entries,[]);
    for (const kind of ['maintenance','lockout','constructor','__proto__','unrecognized']) {
      assert.deepEqual(await fetchOps(kind,options),{ok:false,status:400,model:null});
    }
    assert.deepEqual(reads,['/admin/ops/status','/admin/ops/rooms','/admin/ops/bots?range=month','/admin/ops/audit']);
  }
});

test('failure, authorization refusal and abort are disjoint and never return report models',async()=>{
  for (const {fetchOps} of adapters) {
    for (const status of [401,403,429,503]) {
      const denied=await fetchOps('rooms',{fetcher:async()=>({ok:false,status,json:async()=>({rooms:[{id:'r-a1b2c3'}]})})});
      assert.deepEqual(denied,{ok:false,status,model:null});
    }
    const controller=new AbortController();
    const request=fetchOps('rooms',{signal:controller.signal,fetcher:(_path,{signal})=>new Promise((_done,reject)=>{
      signal.addEventListener('abort',()=>reject(new DOMException('fixture cancellation','AbortError')),{once:true});
    })});
    controller.abort();
    assert.deepEqual(await request,{ok:false,status:499,model:null,aborted:true});
    const offline=await fetchOps('rooms',{fetcher:async()=>{throw Error('fixture offline');}});
    assert.deepEqual(offline,{ok:false,status:503,model:null});
  }
});
