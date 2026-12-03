import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { writeFile } from "node:fs/promises";
import worker from "./worker.js";
import { customerUrl, pickCustomerStatus } from "./customer-ui.mjs";
test("customer routes keep filter state and reject invalid status",()=>{
  assert.equal(pickCustomerStatus("__proto__"),"all");
  const u=new URL(customerUrl({q:"a&b",status:"expired",page:3,id:"9",view:"edit"}),"https://example.test");
  assert.deepEqual([...u.searchParams.values()],["customers","a&b","expired","3","9","edit"]);
});
test("authenticated customer list and individual write views render separately",async()=>{
  const sql=new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE sms_settings(key TEXT PRIMARY KEY,value);CREATE TABLE sms_customers(id TEXT PRIMARY KEY,data,seen);CREATE TABLE sms_customer_notes(id TEXT PRIMARY KEY,note);CREATE TABLE sms_events(id,kind,state,created);");
  const users=[
    {id:"9",username:"alpha-example",mobile:"09120000000",title:"سرویس استاندارد",status:"active",expiry_date:"۲۵ آذر",usage:1024},
    {id:"10",username:"beta-example",mobile:"09350000000",title:"بستهٔ ماهانه",status:"expired",expiry_date:"۱۳ آذر",usage:100},
    {id:"11",username:"gamma-example",mobile:"",title:"سرویس سبک",status:"limited",expiry_date:"۱۸ آذر",usage:150}
  ];
  sql.prepare("INSERT INTO sms_settings VALUES (?,?)").run("customer_active_ids",JSON.stringify(users.map(u=>u.id)));
  users.forEach(u=>sql.prepare("INSERT INTO sms_customers VALUES (?,?,?)").run(u.id,JSON.stringify(u),Date.now()));
  const env={ADMIN_PASSWORD:"fixture",ADMIN_TOTP_SECRET:"A".repeat(32),SOLIDLAYER_API_KEY:"dummy",DB:{
    prepare(q){function bind(...a){return {all:async()=>({results:sql.prepare(q).all(...a)}),first:async()=>sql.prepare(q).get(...a)};}return {...bind(),bind};}
  }};
  const exp=Date.now()+60000;
  const sig=createHmac("sha256",env.ADMIN_PASSWORD+"|"+env.ADMIN_TOTP_SECRET).update("sms-admin:"+exp).digest("hex");
  const headers={Authorization:"Basic "+btoa("admin:"+env.ADMIN_PASSWORD),Cookie:"__Host-sms2fa="+exp+"."+sig};
  const f=globalThis.fetch;
  try{
    globalThis.fetch=async url=>{
      const p=new URL(url);
      if(p.pathname==="/api/services")return Response.json({items:[{id:3,name:"سرویس استاندارد"}]});
      assert.equal(p.pathname,"/api/subscriptions");
      return Response.json({items:[{id:9,username:"alpha-example",limit_expire:1785000000,limit_usage:1073741824}]});
    };
    const get=async extra=>{const r=await worker.fetch(new Request("https://test.example/?page=customers"+extra,{headers}),env);const s=await r.text();assert.equal(r.status,200,s.slice(0,300));return s;};
    const list=await get("&state=active"), overview=await get("&customer=9"), renew=await get("&customer=9&view=renew");
    const edit=await get("&customer=9&view=edit"), del=await get("&customer=9&view=delete"), create=await get("&manage=create");
    assert.match(list,/alpha-example/);assert.doesNotMatch(list,/beta-example|value="customer_renew"/);
    assert.match(overview,/یادداشت داخلی/);assert.doesNotMatch(overview,/value="customer_delete"/);
    assert.match(renew,/value="customer_renew"/);assert.doesNotMatch(renew,/value="customer_edit"|value="customer_delete"/);
    assert.match(edit,/value="customer_edit"/);assert.match(del,/name="confirm_username"/);
    assert.match(create,/value="customer_create"/);assert.doesNotMatch(create,/alpha-example/);
    if(process.env.CMS_UI_FIXTURES)for(const [name,body] of Object.entries({list:await get(""),overview,renew,edit,del,create}))await writeFile(name+".html",body);
  }finally{globalThis.fetch=f;}
});
