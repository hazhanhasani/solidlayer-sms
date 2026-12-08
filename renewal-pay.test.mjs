import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
import { activeRenewalPattern, expiredRenewalRequest, renewalPatternDraft, startRenewal, renewalCallback, renewalHistory, reconcileRenewals, TEMPLATE, QUOTA, PRICE, renderRenewalSmsTemplate, validateRenewalSmsTemplate } from './renewal-pay.mjs';
import { revision } from './customer-admin.mjs';

const start = 1734000000000, sec = start / 1000, auth = 'f'.repeat(50), mobile = '09120000000';
const good = {code:'approved',text:TEMPLATE,status:'active'};
function fixture({patterns=[good], charge=PRICE, sandbox=false, linkOrigin='https://cubevps.ir', noChange=false, smsFails=false, mismatch=false}={}) {
  const sql = new DatabaseSync(':memory:');
  const db = {prepare(s){const bind=(...args)=>({
    run:async()=>({meta:sql.prepare(s).run(...args)}),first:async()=>sql.prepare(s).get(...args),
    all:async()=>({results:sql.prepare(s).all(...args)})
  });return {...bind(),bind};},batch:async xs=>Promise.all(xs.map(x=>x.run()))};
  let saved, sub={id:58,username:'alpha',phone:mobile,limit_expire:sec+86400,limit_usage:QUOTA,total_usage:47};
  const puts=[], payments=[], sms=[],simSms=[],smsIr=[];
  const cube=async(path,payload)=>{
    payments.push([path,payload]);
    if(path.includes('create')) {
      saved=payload.order_id;
      return {ok:true,status:200,data:{success:true,authority:auth,payment_link:linkOrigin+'/smspay/pay.php?authority='+auth,pay_amount:charge*10,pay_amount_toman:charge,is_test:sandbox}};
    }
    assert.equal(payload.authority,auth);
    return {ok:true,status:200,data:{success:true,order_id:saved,amount:mismatch ? 10 : PRICE*10}};
  };
  const api=async(path,method,payload)=>{
    if(!method)return {items:[sub]};
    puts.push([path,method,payload]);
    if(!noChange)sub={...sub,limit_expire:payload.limit_expire};
    if(noChange)throw Error('timeout');
  };
  const send=async body=>{sms.push(body);if(smsFails)throw Error('timeout');return 1234;};
  const form=(more={})=>new URLSearchParams({id:String(sub.id),username:sub.username,revision:revision(sub),request_id:crypto.randomUUID(),confirm_send:'1',...more});
  const run=f=>startRenewal({db,api,cube,send,f,formatPhone:x=>x,line:'50001234',patterns:async()=>patterns,now:start});
  const runSim=(f,simTemplate=TEMPLATE,simTemplateEnabled=true)=>startRenewal({db,api,cube,simSend:async(oid,mobile,message)=>{simSms.push({oid,mobile,message});return 'sim-receipt';},simTemplate,simTemplateEnabled,f,formatPhone:x=>x,now:start});
  const runSms=(f,smsTemplate=TEMPLATE,smsTemplateEnabled=true)=>startRenewal({db,api,cube,smsSend:async(oid,mobile,message)=>{smsIr.push({oid,mobile,message});return 'smsir-receipt';},smsTemplate,smsTemplateEnabled,f,formatPhone:x=>x,now:start});
  const cb=(query='authority='+auth,now=start+60000)=>renewalCallback({db,api,cube,request:new Request('https://shop.bluepanel.sbs/cubepay/renewal?'+query),now});
  return {run,runSim,runSms,cb,form,puts,payments,sms,simSms,smsIr,db,cube,api,current:()=>sub,history:()=>renewalHistory(db,'58')};
}
test('automatic expiry renewal request is limited to eligible one-month unlimited subscriptions',()=>{
  const sub={id:58,username:'alpha',phone:mobile,limit_expire:sec+86400,limit_usage:QUOTA,total_usage:47};
  const f=expiredRenewalRequest(sub);
  assert.ok(f);
  assert.equal(f.get('id'),'58');
  assert.equal(f.get('username'),'alpha');
  assert.equal(f.get('revision'),revision(sub));
  assert.equal(f.get('confirm_send'),'1');
  assert.match(f.get('request_id'),/^[0-9a-f-]{36}$/);
  assert.equal(expiredRenewalRequest({...sub,limit_usage:20*1073741824}),null);
  assert.equal(expiredRenewalRequest({...sub,limit_expire:0}),null);
});
test('checks exactly one active approved link template before billing',async()=>{
  for(const p of [[],[{...good,status:'pending'}],[good,{...good,code:'other'}],[{...good,text:TEMPLATE.replace('%link%','%code%')}]]) {
    const s=fixture({patterns:p});assert.match(await s.run(s.form()),/پترن/);assert.equal(s.payments.length,0);
  }
  assert.equal(activeRenewalPattern([{...good,text:TEMPLATE.replaceAll('\n','\r\n')}]).code,'approved');
});
test('paid callback extends exactly 30 days once, keeps quota and consumption, and binds fixed price and SMS number',async()=>{
  const s=fixture();const f=s.form();
  await Promise.all([s.run(f),s.run(f),s.run(s.form())]);
  assert.equal(s.payments.length,1);assert.equal(s.sms.length,1);
  const [[,p]]=s.payments;
  assert.equal(p.amount,3500000);assert.equal(p.ttl_minutes,30);
  assert.equal(p.callback_url,'https://shop.bluepanel.sbs/cubepay/renewal');
  assert.equal(s.sms[0].attributes.link,'https://cubevps.ir/smspay/pay.php?authority='+auth);
  assert.equal(s.sms[0].recipient,mobile);
  assert.equal((await s.cb('authority='+auth+'&order_id=renew-'+'0'.repeat(32))).status,404);
  assert.equal(s.puts.length,0);
  await Promise.all([s.cb(),s.cb()]);await s.cb();
  assert.equal(s.puts.length,1);assert.equal(s.payments.length,2);
  assert.deepEqual([s.current().limit_expire,s.current().limit_usage,s.current().total_usage],[sec+31*86400,QUOTA,47]);
  assert.equal((await s.history())[0].state,'fulfilled');
});
test('rejects below-price totals, unsafe destination, and test invoices',async()=>{
  for(const cfg of [{charge:PRICE-71},{sandbox:true},{linkOrigin:'https://cubevps.ir.example.org'}]) {
    const s=fixture(cfg);await s.run(s.form());assert.equal(s.sms.length,0);await s.cb();
    assert.equal(s.puts.length,0);assert.equal(s.payments.length,1);
  }
});
test('unverified callback amount does not touch subscriptions',async()=>{
  const s=fixture({mismatch:true});await s.run(s.form());await s.cb();
  assert.equal(s.puts.length,0);assert.equal((await s.history())[0].state,'verify_review');
});
test('ambiguous SMS and subscription PUT never resend or reapply',async()=>{
  const s=fixture({noChange:true,smsFails:true});await s.run(s.form());await s.run(s.form());await s.cb();
  await reconcileRenewals({db:s.db,api:s.api,cube:s.cube,now:start+300000});
  await s.cb();
  assert.equal(s.sms.length,1);assert.equal(s.puts.length,1);
  assert.equal((await s.history())[0].state,'fulfillment_review');
});
test('Worker public shop routes the renewal callback but does not expose admin',async()=>{
  const env={CUBEPAY_API_TOKEN:'fixture',SOLIDLAYER_API_KEY:'fixture'};
  assert.equal((await worker.fetch(new Request('https://shop.bluepanel.sbs/cubepay/renewal'),env)).status,400);
  assert.equal((await worker.fetch(new Request('https://shop.bluepanel.sbs/cubepay/renewal',{method:'PUT'}),env)).status,405);
  assert.equal((await worker.fetch(new Request('https://shop.blluepanel.ir/cubepay/renewal'),env)).status,404);
  assert.equal((await worker.fetch(new Request('https://shop.bluepanel.sbs/?page=customers'),env)).status,200);
  assert.equal((await worker.fetch(new Request('https://solidlayer.example/?page=customers',{method:'POST',body:'action=customer_paid_renew'}),{...env,ADMIN_PASSWORD:'fixture'})).status,401);
});

test('quote stays fixed while CubePay supplies a higher final amount',async()=>{
 const s=fixture({charge:PRICE+77});await s.run(s.form());assert.equal(s.sms.length,1);
 assert.equal(s.payments[0][1].amount,PRICE*10);assert.equal((await s.history())[0].charge_rial,(PRICE+77)*10);
 await s.cb();assert.equal((await s.history())[0].state,'fulfilled');
});

test('Faraz draft uses the existing support style and reserves one URL variable',()=>{
 const p=renewalPatternDraft();
 assert.match(p.text,/^🔵 بلو پنل \| لینک پرداخت تمدید/);
 assert.match(p.text,/%link%/);
 assert.doesNotMatch(p.text,/bot\.blluepanel\.ir/i);
 assert.equal(p.website,'shop.bluepanel.sbs');
 assert.equal(p.category,3);
 assert.deepEqual(p.vars,[{var:'link',length:250,type:'str'}]);
 assert.equal(activeRenewalPattern([good]).code,'approved');
});

test('SIM paid renewal renders the editable local template and rejects invalid templates before creating an invoice',async()=>{
 const s=fixture();
 const custom=TEMPLATE.replace('🔵 بلو پنل','🔵 سیم‌کارت');
 assert.equal(validateRenewalSmsTemplate(custom),custom);
 await s.runSim(s.form(),custom);
 assert.equal(s.payments.length,1);
 assert.equal(s.simSms.length,1);
 assert.match(s.simSms[0].message,/🔵 سیم‌کارت \| لینک پرداخت تمدید/);
 assert.match(s.simSms[0].message,/https:\/\/cubevps\.ir\/smspay\/pay\.php\?authority=/);
 const invalid=fixture();
 const result=await invalid.runSim(invalid.form(),'متن بدون متغیر لینک');
 assert.match(result,/قالب لینک پرداخت سیم‌کارت معتبر نیست/);
 assert.equal(invalid.payments.length,0);
 assert.equal(invalid.simSms.length,0);
 const disabled=fixture();
 const disabledResult=await disabled.runSim(disabled.form(),TEMPLATE,false);
 assert.match(disabledResult,/قالب لینک پرداخت سیم‌کارت غیرفعال است/);
 assert.equal(disabled.payments.length,0);
 assert.equal(disabled.simSms.length,0);
 assert.throws(()=>renderRenewalSmsTemplate(custom,'https://evil.example/pay'),/نشانی پرداخت معتبر نیست/);
});

test('SMS.ir paid renewal renders the shared payment template and validates it before billing',async()=>{
 const s=fixture();
 await s.runSms(s.form());
 assert.equal(s.payments.length,1);
 assert.equal(s.smsIr.length,1);
 assert.match(s.smsIr[0].message,/^🔵 بلو پنل \\| لینک پرداخت تمدید/);
 assert.ok(s.smsIr[0].message.includes('https://cubevps.ir/smspay/pay.php?authority='));
 const invalid=fixture();
 const result=await invalid.runSms(invalid.form(),'متن بدون متغیر لینک');
 assert.match(result,/قالب لینک پرداخت SMS\.ir معتبر نیست/);
 assert.equal(invalid.payments.length,0);
 assert.equal(invalid.smsIr.length,0);
});
