import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import worker, {renderSubscriptionTemplate,processQueuedSimTests,startAutomaticRenewal} from './worker.js';
import {DRAFT_REVISION,PATTERN_DRAFTS,LEGACY_PATTERN_DRAFTS,LEGACY_PAID_RENEWAL_TEMPLATE,patternSubmission,SIM_SUBSCRIPTION_KEYS,SIM_SUPPORT_KEYS,SIM_TEMPLATE_KEYS,validateSimTemplate} from './pattern-drafts.mjs';
import {activeRenewalPattern,TEMPLATE,REVIEW_TEMPLATE,LEGACY_TEMPLATE} from './renewal-pay.mjs';

test('all 14 drafts use the polished Blue Panel hierarchy and the 350k renewal price',()=>{
  assert.equal(DRAFT_REVISION,'v7');
  assert.match(PATTERN_DRAFTS.paid_renewal.text,/۳۵۰٬۰۰۰ تومان/);
  const keys=Object.keys(PATTERN_DRAFTS);
  assert.equal(keys.length,14);
  assert.equal(Object.keys(LEGACY_PATTERN_DRAFTS).length,14);
  for(const key of keys){
    const p=patternSubmission(key);
    assert.match(p.text,/^🔵 بلو پنل \| /);
    assert.ok([...p.text].length<=500);
    assert.doesNotMatch(p.text,/bot\.blluepanel\.ir/i);
    assert.equal(p.website,'shop.bluepanel.sbs');
    assert.match(p.description,/BlueVPN \(سرویس VPN/);
    assert.ok(p.vars.length>=1);
  }
  assert.deepEqual(patternSubmission('paid_renewal').vars,[{var:'link',length:250,type:'str'}]);
  assert.throws(()=>patternSubmission('__proto__'));
  const current={status:'active',code:'new',text:REVIEW_TEMPLATE},legacy={status:'active',code:'old',text:LEGACY_TEMPLATE};
  assert.equal(activeRenewalPattern([legacy,current]).code,'new');
  assert.equal(activeRenewalPattern([legacy]),null);
  assert.equal(activeRenewalPattern([{...current,status:'rejected'}]),null);
  assert.equal(activeRenewalPattern([current]).code,'new');
  assert.equal(activeRenewalPattern([{...current,text:current.text+'\nhttps://old.example.ir'}]).code,'new');
});
test('support page shows 14 drafts, rejects stale or unconfirmed posts and submits exactly one selected draft for review',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec('CREATE TABLE sms_settings (key TEXT PRIMARY KEY,value TEXT);');
  const db={prepare(q){
    const mk=(...a)=>({all:async()=>({results:q.includes('sms_settings')?sql.prepare(q).all(...a):[]}),
      first:async()=>q.includes('sms_settings')?sql.prepare(q).get(...a):{n:0,accepted:0,skipped:0,uncertain:0},
      run:async()=>({meta:sql.prepare(q).run(...a)})});
    return {...mk(),bind:mk};
  },batch:async xs=>Promise.all(xs.map(x=>x.run()))};
  const env={ADMIN_PASSWORD:'synthetic',ADMIN_TOTP_SECRET:'A'.repeat(32),FARAZ_API_KEY:'synthetic',DB:db};
  const exp=Date.now()+60000,sig=createHmac('sha256',env.ADMIN_PASSWORD+'|'+env.ADMIN_TOTP_SECRET).update('sms-admin:'+exp).digest('hex');
  const base='https://example.test',headers={authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD),cookie:'__Host-sms2fa='+exp+'.'+sig,origin:base};
  const before=globalThis.fetch,requests=[];
  globalThis.fetch=async (url,opts)=>{
    const u=new URL(url);assert.equal(u.origin,'https://api.iranpayamak.com');
    assert.equal(u.pathname,'/ws/v1/patterns');
    if(opts.method==='GET')return Response.json({status:'success',data:[]});
    requests.push(JSON.parse(opts.body));return Response.json({status:'success',data:'synthetic_code'});
  };
  try{
    const page=await worker.fetch(new Request(base+'/?page=support',{headers}),env);
    assert.equal(page.status,200);
    const html=await page.text();
    assert.equal([...html.matchAll(/name="draft" value="/g)].length,14);
    assert.doesNotMatch(html,/<option value="paid_renewal"/);
    assert.match(html,/دامنهٔ ارسالی برای بررسی فراز: <bdi dir="ltr">shop\.bluepanel\.sbs/);
    assert.doesNotMatch(html,/bot\.blluepanel\.ir/i);
    assert.equal(requests.length,0);
    const post=async(rev,confirm)=>worker.fetch(new Request(base+'/?page=support',{method:'POST',headers,body:new URLSearchParams({action:'support_register',draft:'paid_renewal',draft_revision:rev,confirm_review:confirm})}),env);
    await post('v3','1');await post(DRAFT_REVISION,'0');assert.equal(requests.length,0);
    await post(DRAFT_REVISION,'1');await post(DRAFT_REVISION,'1');
    assert.deepEqual(requests,[patternSubmission('paid_renewal')]);
  }finally{globalThis.fetch=before;}
});

test('SIM subscription and support templates are independent from Faraz pattern IDs and validate their variables',()=>{
  assert.equal(SIM_SUBSCRIPTION_KEYS.length,8);
  assert.equal(SIM_SUPPORT_KEYS.length,5);
  assert.equal(SIM_TEMPLATE_KEYS.length,13);
  for(const key of SIM_TEMPLATE_KEYS)assert.equal(validateSimTemplate(key,PATTERN_DRAFTS[key].text),true);
  assert.equal(validateSimTemplate('paid_renewal',PATTERN_DRAFTS.paid_renewal.text),true);
  assert.throws(()=>validateSimTemplate('unknown','متن'),/رویداد قالب/);
  assert.throws(()=>validateSimTemplate('welcome','سلام %unknown%'),/متغیر ناشناخته/);
  assert.throws(()=>validateSimTemplate('ticket_received','درخواست ثبت شد'),/ticket_id/);
  assert.throws(()=>validateSimTemplate('maintenance','اختلال برطرف شد'),/username/);
  assert.throws(()=>validateSimTemplate('paid_renewal','لینک %link% و %link%'),/دقیقاً یک/);
  assert.throws(()=>validateSimTemplate('paid_renewal','لینک پرداخت'),/دقیقاً یک/);
});

test('all default subscription templates render with real values and trimmed volume decimals',async()=>{
  const db={prepare(){return {bind(){return {first:async()=>null};}};}};
  const env={DB:db};
  const sample={username:'sample-user',subscription_name:'اشتراک آزمایشی',limit_usage:10*1073741824,total_usage:9*1073741824,limit_expire:Math.floor((Date.now()+3*86400000)/1000),activated:true,enabled:true};
  const rendered={};
  for(const key of SIM_TEMPLATE_KEYS){
    rendered[key]=await renderSubscriptionTemplate(env,key,sample,{ticket_id:'TK-12345'});
    assert.match(rendered[key],/^🔵 بلو پنل \| /);
    assert.doesNotMatch(rendered[key],/%[a-zA-Z_][a-zA-Z0-9_]*%/);
    assert.ok([...rendered[key]].length<=500);
  }
  assert.match(rendered.low,/حجم باقی‌مانده: 1 گیگابایت/);
  assert.match(rendered.ticket_received,/TK-12345/);
});

test('SIM support sends the editable stored template and migrates legacy message footers',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE sms_settings (key TEXT PRIMARY KEY,value TEXT); CREATE TABLE sms_events (id TEXT PRIMARY KEY,kind TEXT,state TEXT,created INTEGER); CREATE TABLE sms_event_debug (event_id TEXT PRIMARY KEY,provider TEXT,detail TEXT,receipt TEXT);");
  const db={
    prepare(q){
      const mk=(...a)=>({
        all:async()=>({results:sql.prepare(q).all(...a)}),
        first:async()=>sql.prepare(q).get(...a),
        run:async()=>({meta:sql.prepare(q).run(...a)})
      });
      return {...mk(),bind:mk};
    },
    batch:async xs=>Promise.all(xs.map(x=>x.run()))
  };
  const oldHost=['bot','blluepanel','ir'].join('.');
  for(const [k,v] of Object.entries({
    provider:'sim',
    'template:welcome':'سلام\nhttps://'+oldHost,
    'template:ticket_received':'بلو پنل\nدرخواست %ticket_id% ثبت شد.',
    'template:activated':LEGACY_PATTERN_DRAFTS.activated.text.replace(/\n/g,'\r\n'),
    'template:paid_renewal':LEGACY_PAID_RENEWAL_TEMPLATE.replace(/\n/g,'\r\n'),
    'sim_template_enabled:ticket_received':'1'
  }))sql.prepare('INSERT INTO sms_settings VALUES (?,?)').run(k,v);
  const env={ADMIN_PASSWORD:'synthetic',ADMIN_TOTP_SECRET:'A'.repeat(32),SIM_GATEWAY_URL:'https://sim.example.test/api.php',SIM_GATEWAY_KEY:'a'.repeat(64),DB:db};
  const exp=Date.now()+60000,sig=createHmac('sha256',env.ADMIN_PASSWORD+'|'+env.ADMIN_TOTP_SECRET).update('sms-admin:'+exp).digest('hex');
  const base='https://example.test',headers={authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD),cookie:'__Host-sms2fa='+exp+'.'+sig,origin:base};
  const before=globalThis.fetch,sent=[];
  globalThis.fetch=async(url,opts)=>{
    const u=new URL(url);assert.equal(u.origin,'https://sim.example.test');
    const action=u.searchParams.get('action');
    if(action==='health')return Response.json({ok:true,enabled:true,online_devices:1});
    if(action==='send'){const body=JSON.parse(opts.body);sent.push(body);return Response.json({ok:true,id:body.id,status:'queued'},{status:202});}
    throw Error('Unexpected SIM gateway action: '+action);
  };
  try{
    const page=await worker.fetch(new Request(base+'/?page=support',{headers}),env);
    assert.equal(page.status,200);
    assert.equal(sql.prepare("SELECT value FROM sms_settings WHERE key='template:welcome'").get().value,'سلام');
    assert.equal(sql.prepare("SELECT value FROM sms_settings WHERE key='template:activated'").get().value,PATTERN_DRAFTS.activated.text);
    assert.equal(sql.prepare("SELECT value FROM sms_settings WHERE key='template:paid_renewal'").get().value,PATTERN_DRAFTS.paid_renewal.text);
    assert.equal(sql.prepare("SELECT value FROM sms_settings WHERE key='sim_template_revision'").get().value,'v9');
    const form=new URLSearchParams({action:'support_send',support_kind:'ticket_received',mobile:'09123456789',ticket_id:'TK-123',username:'',sim_request_id:crypto.randomUUID(),confirm:'1'});
    const response=await worker.fetch(new Request(base+'/?page=support',{method:'POST',headers,body:form}),env);
    assert.equal(response.status,303);
    assert.equal(sent.length,1);
    assert.equal(sent[0].message,'بلو پنل\nدرخواست TK-123 ثبت شد.');
    assert.doesNotMatch(sent[0].message,/blluepanel\.ir/i);
    const row=sql.prepare('SELECT s.state,d.provider FROM sms_events s JOIN sms_event_debug d ON d.event_id=s.id').get();
    assert.deepEqual({...row},{state:'accepted',provider:'sim'});
  }finally{globalThis.fetch=before;}
});


test('SMS.ir manual support sends the same polished template and interpolates its ticket ID',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE sms_settings (key TEXT PRIMARY KEY,value TEXT); CREATE TABLE sms_events (id TEXT PRIMARY KEY,kind TEXT,state TEXT,created INTEGER); CREATE TABLE sms_event_debug (event_id TEXT PRIMARY KEY,provider TEXT,detail TEXT,receipt TEXT);");
  const db={
    prepare(q){const mk=(...a)=>({all:async()=>({results:sql.prepare(q).all(...a)}),first:async()=>sql.prepare(q).get(...a),run:async()=>({meta:sql.prepare(q).run(...a)})});return {...mk(),bind:mk};},
    batch:async xs=>Promise.all(xs.map(x=>x.run()))
  };
  sql.prepare("INSERT INTO sms_settings VALUES ('provider','smsir')").run();
  const env={ADMIN_PASSWORD:'synthetic',ADMIN_TOTP_SECRET:'A'.repeat(32),SMS_API_KEY:'synthetic',SMS_LINE_NUMBER:'5000',DB:db};
  const exp=Date.now()+60000,sig=createHmac('sha256',env.ADMIN_PASSWORD+'|'+env.ADMIN_TOTP_SECRET).update('sms-admin:'+exp).digest('hex');
  const base='https://example.test',headers={authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD),cookie:'__Host-sms2fa='+exp+'.'+sig,origin:base};
  const before=globalThis.fetch,sent=[];
  globalThis.fetch=async(url,opts)=>{
    assert.equal(String(url),'https://api.sms.ir/v1/send/bulk');
    const body=JSON.parse(opts.body);sent.push(body);
    return Response.json({status:1,data:{messageIds:[123]}});
  };
  try{
    const form=new URLSearchParams({action:'support_send',support_kind:'ticket_received',mobile:'09123456789',ticket_id:'TK-45678',sim_request_id:crypto.randomUUID(),confirm:'1'});
    const response=await worker.fetch(new Request(base+'/?page=support',{method:'POST',headers,body:form}),env);
    assert.equal(response.status,303);
    assert.equal(sent.length,1);
    assert.match(sent[0].messageText,/^🔵 بلو پنل \\| ثبت درخواست پشتیبانی/);
    assert.match(sent[0].messageText,/TK-45678/);
    assert.doesNotMatch(sent[0].messageText,/%ticket_id%/);
    const row=sql.prepare('SELECT s.state,d.provider FROM sms_events s JOIN sms_event_debug d ON d.event_id=s.id').get();
    assert.deepEqual({...row},{state:'accepted',provider:'smsir'});
  }finally{globalThis.fetch=before;}
});


test('expired unlimited users receive one 350k renewal link and duplicate expiry scans do not bill or send twice',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE sms_settings (key TEXT PRIMARY KEY,value TEXT);");
  const db={
    prepare(q){const mk=(...a)=>({all:async()=>({results:sql.prepare(q).all(...a)}),first:async()=>sql.prepare(q).get(...a),run:async()=>({meta:sql.prepare(q).run(...a)})});return {...mk(),bind:mk};},
    batch:async xs=>Promise.all(xs.map(x=>x.run()))
  };
  const sub={id:58,username:'alpha',phone:'09120000000',limit_expire:Math.floor(Date.now()/1000)+86400,limit_usage:1000*1073741824,total_usage:47};
  for(const [k,v] of Object.entries({provider:'sim','template:paid_renewal':PATTERN_DRAFTS.paid_renewal.text}))sql.prepare('INSERT INTO sms_settings VALUES (?,?)').run(k,v);
  const env={DB:db,SOLIDLAYER_API_KEY:'fixture',CUBEPAY_API_TOKEN:'live-fixture',SIM_GATEWAY_URL:'https://sim.example.test/api.php',SIM_GATEWAY_KEY:'a'.repeat(64)};
  const authority='f'.repeat(50),before=globalThis.fetch,calls={payments:0,sms:[]};
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(url);
    if(u.origin==='https://sim.example.test'){
      if(u.searchParams.get('action')==='health')return Response.json({ok:true,enabled:true,online_devices:1});
      if(u.searchParams.get('action')==='send'){const body=JSON.parse(opts.body);calls.sms.push(body);return Response.json({ok:true,id:body.id,status:'queued'},{status:202});}
    }
    if(u.origin==='https://app.solidlayerco.com')return Response.json({items:[sub]});
    if(u.origin==='https://cubevps.ir'){
      calls.payments++;
      return Response.json({success:true,authority,payment_link:'https://cubevps.ir/smspay/pay.php?authority='+authority,pay_amount:3500000,pay_amount_toman:350000,is_test:false});
    }
    throw Error('Unexpected request '+u.href);
  };
  try{
    const first=await startAutomaticRenewal(env,sub,'sim');
    assert.equal(first.state,'accepted');
    assert.match(first.detail,/درگاه سیم‌کارت/);
    assert.equal(calls.payments,1);
    assert.equal(calls.sms.length,1);
    assert.match(calls.sms[0].message,/۳۵۰٬۰۰۰ تومان/);
    assert.match(calls.sms[0].message,/https:\/\/cubevps\.ir\/smspay\/pay\.php\?authority=/);
    const second=await startAutomaticRenewal(env,sub,'sim');
    assert.equal(second.state,'accepted');
    assert.equal(calls.payments,1);
    assert.equal(calls.sms.length,1);
    const row=sql.prepare('SELECT state,sms_state,charge_rial FROM sms_paid_renewals WHERE subscription_id=?').get(String(sub.id));
    assert.deepEqual({...row},{state:'pending',sms_state:'accepted',charge_rial:3500000});
  }finally{globalThis.fetch=before;}
});

test('queued SIM test jobs use the gateway test flag and are never sent twice',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE sms_settings (key TEXT PRIMARY KEY,value TEXT);");
  const db={
    prepare(q){const mk=(...a)=>({all:async()=>({results:sql.prepare(q).all(...a)}),first:async()=>sql.prepare(q).get(...a),run:async()=>({meta:sql.prepare(q).run(...a)})});return {...mk(),bind:mk};},
    batch:async xs=>Promise.all(xs.map(x=>x.run()))
  };
  const env={DB:db,SIM_GATEWAY_URL:'https://sim.example.test/api.php',SIM_GATEWAY_KEY:'a'.repeat(64)};
  const id='b'.repeat(64),mobile='09351382709',message='🔵 بلو پنل | پیام آزمایشی\nاین پیام برای بررسی اتصال سامانه پیامک ارسال شده است.';
  const before=globalThis.fetch,sent=[];
  globalThis.fetch=async(url,opts={})=>{
    const u=new URL(url),action=u.searchParams.get('action');
    if(action==='health')return Response.json({ok:true,enabled:true,online_devices:1});
    if(action==='send'){const body=JSON.parse(opts.body);sent.push(body);return Response.json({ok:true,id:body.id,status:'queued'},{status:202});}
    throw Error('Unexpected SIM action '+action);
  };
  try{
    await processQueuedSimTests(env);
    const now=Date.now();
    sql.prepare("INSERT INTO sms_test_jobs(id,mobile,message,state,detail,created,updated) VALUES (?,?,?,'pending','',?,?)").run(id,mobile,message,now,now);
    await processQueuedSimTests(env);
    await processQueuedSimTests(env);
    assert.equal(sent.length,1);
    assert.equal(sent[0].id,id);
    assert.equal(sent[0].mobile,mobile);
    assert.equal(sent[0].message,message);
    assert.equal(sent[0].test,true);
    const row=sql.prepare('SELECT state FROM sms_test_jobs WHERE id=?').get(id);
    assert.equal(row.state,'accepted');
  }finally{globalThis.fetch=before;}
});
