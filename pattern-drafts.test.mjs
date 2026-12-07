import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import worker from './worker.js';
import {DRAFT_REVISION,PATTERN_DRAFTS,patternSubmission,SIM_SUBSCRIPTION_KEYS,SIM_SUPPORT_KEYS,SIM_TEMPLATE_KEYS,validateSimTemplate} from './pattern-drafts.mjs';
import {activeRenewalPattern,TEMPLATE,REVIEW_TEMPLATE} from './renewal-pay.mjs';

test('all 14 drafts use Blue Panel customer copy and identify the real service to the reviewer',()=>{
  const keys=Object.keys(PATTERN_DRAFTS);
  assert.equal(keys.length,14);
  for(const key of keys){
    const p=patternSubmission(key);
    assert.match(p.text,/^بلو پنل\n/);
    assert.doesNotMatch(p.text,/bot\.blluepanel\.ir/i);
    assert.equal(p.website,'shop.bluepanel.sbs');
    assert.match(p.description,/BlueVPN \(سرویس VPN/);
    assert.ok(p.vars.length>=1);
  }
  assert.deepEqual(patternSubmission('paid_renewal').vars,[{var:'link',length:250,type:'str'}]);
  assert.throws(()=>patternSubmission('__proto__'));
  const r={status:'active',code:'new',text:REVIEW_TEMPLATE},old={status:'active',code:'old',text:TEMPLATE};
  assert.equal(activeRenewalPattern([r,old]).code,'old');
  assert.equal(activeRenewalPattern([{...r,status:'rejected'}]),null);
  assert.equal(activeRenewalPattern([r]).code,'new');
  assert.equal(activeRenewalPattern([{...r,text:r.text+'\nhttps://old.example.ir'}]).code,'new');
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
