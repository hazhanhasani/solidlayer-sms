import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { deliveryFilters, loadDelivery, deliveryCsv, deliveryHref } from "./sms-delivery.mjs";
const labels={renewed:"تمدید", activated:"فعال‌سازی"};
const now=1734000000000;
function fixtures(){
  const sql=new DatabaseSync(":memory:");
  sql.exec(`CREATE TABLE sms_events(id TEXT PRIMARY KEY,kind,state,created);
CREATE TABLE sms_event_debug(event_id TEXT PRIMARY KEY,receipt);
CREATE TABLE sms_delivery(event_id TEXT PRIMARY KEY,status,checked);
CREATE TABLE sms_retry(kind,state,attempts,next_at);
CREATE TABLE sms_settings(key,value);`);
  const add=(id,kind,state,status,when=now)=>{
    sql.prepare("INSERT INTO sms_events VALUES (?,?,?,?)").run(id,kind,state,when);
    if(status)sql.prepare("INSERT INTO sms_delivery VALUES (?,?,?)").run(id,status,when);
    sql.prepare("INSERT INTO sms_event_debug VALUES (?,?)").run(id,"PRIVATE-"+id);
  };
  const db={
    prepare(q){
      const query=(args=[])=>({all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args)});
      return {...query(),bind:(...args)=>query(args)};
    },
    batch:async qs=>Promise.all(qs.map(q=>q.all()))
  };
  return {db,add};
}
test("real SQLite separates delivery from acceptance, failures and unknowns",async()=>{
  const {db,add}=fixtures();
  add("a","renewed","accepted","sent");
  add("b","renewed","accepted","delivered");
  add("c","renewed","accepted","blacklist");
  add("d","renewed","uncertain",null);
  add("e","renewed","retry_pending",null);
  add("f","renewed","skipped_invalid_phone",null);
  add("g","activated","accepted","delivered");
  add("h","renewed","accepted","delivered",now-8*86400000);
  const f=deliveryFilters(new URLSearchParams("window=7&status=delivered&kind=renewed"),labels,now);
  const data=await loadDelivery(db,f);
  assert.deepEqual(data.counts,{delivered:1,failed:1,processing:1,skipped:1,uncertain:1,waiting:1});
  assert.deepEqual(data.rows.map(r=>r.id),["b"]);
  const csv=deliveryCsv(data,labels);const body=await csv.text();
  assert.match(body,/تحویل قطعی/);assert.doesNotMatch(body,/PRIVATE|blacklist/);
  assert.equal(csv.headers.get("Cache-Control"),"private, no-store");
});
test("untrusted filters fall back and pagination does not duplicate rows",async()=>{
  const {db,add}=fixtures();
  const q=deliveryFilters(new URLSearchParams("window=-1&status=constructor&kind=__proto__&p=99999"),labels,now);
  assert.deepEqual([q.window,q.status,q.kind,q.page],["7","all","",1]);
  for(let i=0;i<43;i++) add(String(i).padStart(2,"0"),"renewed","accepted",null);
  const first=await loadDelivery(db,q),next=await loadDelivery(db,{...q,page:2});
  assert.equal(first.rows.length,40);assert.equal(next.rows.length,3);
  assert.equal(new Set([...first.rows,...next.rows].map(x=>x.id)).size,43);
  assert.equal(first.next,true);assert.equal(next.next,false);assert.match(deliveryHref(q,2),/p=2/);
});

test("worker enforces admin authentication and serves real filtered HTML and private CSV",async()=>{
  const {default: worker}=await import("./worker.js");
  const {db,add}=fixtures();add("x","activated","accepted","delivered",Date.now());
  const env={DB:db,ADMIN_PASSWORD:"fixture-password"};
  const q="https://panel.example.test/?page=delivery&status=delivered";
  const denied=await worker.fetch(new Request(q+"&delivery_export=csv"),env);
  assert.equal(denied.status,401);
  const headers={Authorization:"Basic "+btoa("admin:fixture-password")};
  const html=await worker.fetch(new Request(q,{headers}),env);
  const raw=await html.text();assert.equal(html.status,200,raw.slice(0,300));
  assert.match(raw,/گزارش تحویل و صف پیامک/);assert.match(raw,/PRIVATE-x/);
  const csv=await worker.fetch(new Request(q+"&delivery_export=csv",{headers}),env);
  assert.equal(csv.status,200);assert.doesNotMatch(await csv.text(),/PRIVATE-x/);
});
