import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import test from "node:test";
import { mutateCustomer, revision, findSubscription, customerRequest } from "./customer-admin.mjs";
const now=1734000000000, day=86400, gb=1073741824;
const uid=()=>crypto.randomUUID();
function setup(initial={}){
  const sqlite=new DatabaseSync(":memory:");
  sqlite.exec("CREATE TABLE sms_settings(key TEXT PRIMARY KEY, value TEXT)");
  const db={prepare(sql){
    function bind(...arg){return {run:async()=>({meta:sqlite.prepare(sql).run(...arg)}),first:async()=>sqlite.prepare(sql).get(...arg)};}
    return {...bind(),bind};
  }};
  const calls=[], people=new Map(Object.entries(initial));let outcome="normal";
  const api=async(path,method="GET",body)=>{
    calls.push([path,method,body]);
    const u=new URL(path,"https://app.solidlayerco.com");
    if(u.pathname==="/api/services")return {items:[{id:3,name:"Fixture"}]};
    if(method==="GET"){const n=u.searchParams.get("usernames");return {items:people.has(n)?[people.get(n)]:[]};}
    if(outcome==="timeout")throw Error("timeout");
    if(outcome==="unconfirmed")return;
    if(method==="POST"){assert.equal(body.length,1);people.set(body[0].username,{id:22,updated_at:"c",...body[0]});}
    if(method==="PUT"){const {usernames,...patch}=body; assert.equal(usernames.length,1);const n=usernames[0]; people.set(n,{...people.get(n),...patch,updated_at:"new"});}
    if(method==="DELETE"){assert.equal(body.usernames.length,1);people.delete(body.usernames[0]);}
  };
  const op=(action,obj)=>mutateCustomer({db,api,action,f:new URLSearchParams({request_id:uid(),...obj}),now});
  return {op,people,calls,db,api,outcome:x=>{outcome=x;}};
}
const fixture=()=>({id:27,username:"alpha",updated_at:"old",limit_expire:Math.floor(now/1000)+3*day,limit_usage:10*gb,enabled:true});
const select=u=>({id:u.id,username:u.username,revision:revision(u)});
test("create uses exactly one subscription and verifies persisted fields",async()=>{
  const h=setup();
  assert.equal((await h.op("create",{username:"new-user",service:3,days:30,quota:10,phone:"۰۹۱۲۰۰۰۰۰۰۰"})).type,"ok");
  const p=h.people.get("new-user");
  assert.deepEqual([p.limit_expire,p.limit_usage,p.phone],[Math.floor(now/1000)+30*day,10*gb,"09120000000"]);
  assert.equal((await h.op("create",{username:"new-user",service:3,days:30,quota:10})).type,"bad");
  assert.equal(h.calls.filter(c=>c[1]==="POST").length,1);
});
test("renew preserves volume, handles expired date and deduplicates a submitted form",async()=>{
  const a=fixture(), h=setup({alpha:a});const x={...select(a),days:7,request_id:uid()};
  assert.equal((await h.op("renew",x)).type,"ok");
  assert.equal((await h.op("renew",x)).type,"warn");
  assert.deepEqual([h.people.get("alpha").limit_expire,h.people.get("alpha").limit_usage],[a.limit_expire+7*day,a.limit_usage]);
  assert.equal(h.calls.filter(c=>c[1]==="PUT").length,1);
  const expired={...fixture(),limit_expire:Math.floor(now/1000)-day};const u=setup({alpha:expired});
  assert.equal((await u.op("renew",{...select(expired),days:2})).type,"ok");
  assert.equal(u.people.get("alpha").limit_expire,Math.floor(now/1000)+2*day);
});
test("edit applies only selected fields, stale forms and mistyped deletion do not write",async()=>{
  const a=fixture(),h=setup({alpha:a});
  assert.equal((await h.op("edit",{...select(a),enabled:"0",quota:"0"})).type,"ok");
  const after=h.people.get("alpha"); assert.equal(after.enabled,false);assert.equal(after.limit_usage,0);
  assert.equal((await h.op("delete",{...select(a),confirm_username:"alpha"})).type,"bad");
  assert.equal((await h.op("delete",{...select(after),confirm_username:"wrong"})).type,"bad");
  assert.equal((await h.op("delete",{...select(after),confirm_username:"alpha"})).type,"ok");
  assert.equal(h.people.has("alpha"),false);assert.equal(h.calls.filter(c=>c[1]==="DELETE").length,1);
});
test("an unconfirmed write does not claim success or auto-retry",async()=>{
  const a=fixture(),h=setup({alpha:a});h.outcome("unconfirmed");
  assert.equal((await h.op("delete",{...select(a),confirm_username:"alpha"})).type,"warn");
  assert.equal((await h.op("delete",{...select(a),confirm_username:"alpha"})).type,"warn");
  assert.equal(h.calls.filter(c=>c[1]==="DELETE").length,1);
});
test("malformed read never means missing and API never follows redirects or arbitrary host",async()=>{
  await assert.rejects(findSubscription(async()=>({error:"oops"}),"alpha"));
  await assert.rejects(customerRequest("fake","https://example.org/api/subscriptions"));
  let sent;await customerRequest("fake","/api/subscriptions","DELETE",{usernames:["alpha"]},async(url,o)=>{sent=[url,o];return new Response(null,{status:204});});
  assert.equal(sent[1].redirect,"manual");assert.equal(sent[0],"https://app.solidlayerco.com/api/subscriptions");
});

test("Worker requires two-factor and same-origin, then reaches only the real SolidLayer method",async()=>{
  const {createHmac}=await import("node:crypto");
  const {default: worker}=await import("./worker.js");
  const a={...fixture(),limit_expire:Math.floor(Date.now()/1000)+3*day}, h=setup({alpha:a});
  const origin="https://panel.example.test";
  const env={DB:h.db,ADMIN_PASSWORD:"fixture-admin",ADMIN_TOTP_SECRET:"A".repeat(32),SOLIDLAYER_API_KEY:"fixture-key"};
  const exp=Date.now()+60000;
  const sig=createHmac("sha256",env.ADMIN_PASSWORD+"|"+env.ADMIN_TOTP_SECRET).update("sms-admin:"+exp).digest("hex");
  const req=(site,cookie)=>new Request(origin+"/",{method:"POST",headers:{Origin:site,Authorization:"Basic "+btoa("admin:fixture-admin"),...(cookie?{Cookie:"__Host-sms2fa="+exp+"."+sig}:{})},body:new URLSearchParams({action:"customer_renew",request_id:uid(),...select(a),days:2})});
  const f=globalThis.fetch;
  try{
    globalThis.fetch=async(u,o)=>{
      assert.equal(new URL(u).origin,"https://app.solidlayerco.com");
      assert.equal(o.headers["X-API-Key"],"fixture-key");
      const p=new URL(u);const response=await h.api(p.pathname+p.search,o.method,o.body?JSON.parse(o.body):undefined);
      return o.method==="GET"?Response.json(response):new Response(null,{status:204});
    };
    const wall=await worker.fetch(req(origin,false),env);
    assert.match(await wall.text(),/تأیید دومرحله‌ای/);
    const cross=await worker.fetch(req("https://elsewhere.example",true),env);
    assert.equal(cross.status,403);
    assert.equal(h.calls.length,0);
    const actual=await worker.fetch(req(origin,true),env);
    assert.equal(actual.status,303);
    assert.equal(h.calls.filter(x=>x[1]==="PUT").length,1);
    assert.equal(h.people.get("alpha").limit_expire,a.limit_expire+2*day);
  }finally{globalThis.fetch=f;}
});
