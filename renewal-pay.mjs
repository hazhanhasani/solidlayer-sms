import { PATTERN_DRAFTS, LEGACY_PATTERN_DRAFTS, SMS_FOOTER } from './pattern-drafts.mjs';
import { findSubscription, revision, validCustomerName } from './customer-admin.mjs';

export const PRICE = 350000;
export const QUOTA = 1000 * 1073741824;
const PREVIOUS_TEMPLATE = 'بلو وی‌پی‌ان\nتمدید اشتراک یک‌ماهه (۱۰۰۰ گیگابایت)\nمبلغ اشتراک: ۲۰۰٬۰۰۰ تومان\nمبلغ نهایی در درگاه نمایش داده می‌شود.\nلینک پرداخت: %link%';
export const LEGACY_TEMPLATE = 'BlueVPN | بلو پنل\nلینک پرداخت تمدید ۳۰ روزه اشتراک (۱۰۰۰ گیگابایت)\nمبلغ اشتراک: ۲۰۰٬۰۰۰ تومان\nمبلغ نهایی در درگاه نمایش داده می‌شود.\n%link%';
export const TEMPLATE = PATTERN_DRAFTS.paid_renewal.text;
export const REVIEW_TEMPLATE = TEMPLATE;
export function renewalPatternDraft() {
  return {text:TEMPLATE,description:'BlueVPN - لینک اختصاصی پرداخت تمدید اشتراک موجود به شماره ثبت‌شده همان مشتری. لینک پویا فقط به درگاه CubePay می‌رود.',
    share:0,website:SMS_FOOTER,category:3,vars:[{var:'link',length:250,type:'str'}]};
}
export function validateRenewalSmsTemplate(template) {
  const text=String(template??'');
  if(!text.trim()||[...text].length>500)throw Error('قالب لینک پرداخت باید بین ۱ تا ۵۰۰ نویسه باشد.');
  const vars=[...text.matchAll(/%([^%]+)%/g)].map(x=>x[1]);
  if(vars.length!==1||vars[0]!=='link')throw Error('قالب لینک پرداخت باید دقیقاً یک متغیر %link% داشته باشد.');
  return text;
}
export function renderRenewalSmsTemplate(template,link) {
  const text=validateRenewalSmsTemplate(template);
  const url=String(link??'');
  if(!/^https:\/\/cubevps\.ir\/smspay\/pay\.php\?authority=[a-zA-Z0-9_-]{6,160}$/.test(url))throw Error('نشانی پرداخت معتبر نیست.');
  const rendered=text.replace('%link%',url);
  if([...rendered].length>500)throw Error('متن پیامک تمدید بیش از ۵۰۰ نویسه است.');
  return rendered;
}

const TERM = 30 * 86400;
const CUBE = 'https://cubevps.ir';
const CALLBACK = 'https://shop.bluepanel.sbs/cubepay/renewal';
const ORDER = /^renew-[a-f0-9]{32}$/;
const AUTHORITY = /^[a-zA-Z0-9_-]{6,160}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ID = /^\d{1,18}$/;
const MOBILE = /^09\d{9}$/;
const norm = t => String(t ?? '').normalize('NFKC').replace(/[\u200c\u200d]/g,'').replace(/\s+/g,' ').trim();
const same = (v, q) => (typeof v === 'string' || typeof v === 'number') && String(v) === String(q);
const run = (db, sql, ...p) => db.prepare(sql).bind(...p).run();
const one = (db, sql, ...p) => db.prepare(sql).bind(...p).first();
const rows = async (db, sql, ...p) => (await db.prepare(sql).bind(...p).all()).results;
const order = (db,id) => one(db,'SELECT * FROM sms_paid_renewals WHERE id=?',id);
const responseHeaders = {'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export async function renewalSchema(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS sms_paid_renewals(
      id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, subscription_id TEXT NOT NULL, username TEXT NOT NULL,
      authority TEXT UNIQUE, state TEXT NOT NULL, sms_state TEXT NOT NULL DEFAULT 'not_sent', receipt TEXT,
      base_expiry INTEGER, target_expiry INTEGER, charge_rial INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL, sms_checked INTEGER)`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS sms_paid_renewal_open ON sms_paid_renewals(subscription_id)
      WHERE state NOT IN ('fulfilled','expired','invoice_rejected')`),
    db.prepare('CREATE INDEX IF NOT EXISTS sms_paid_renewal_recent ON sms_paid_renewals(subscription_id,created DESC)'),
    db.prepare('CREATE TABLE IF NOT EXISTS sms_admin_customer_ops (request_id TEXT PRIMARY KEY, username TEXT NOT NULL, action TEXT NOT NULL, state TEXT NOT NULL, started INTEGER NOT NULL)'),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS sms_admin_customer_lock ON sms_admin_customer_ops(username) WHERE state='processing'")
  ]);
  const columns=(await db.prepare("PRAGMA table_info(sms_paid_renewals)").all()).results||[];
  if(!columns.some(c=>c.name==="sms_checked")){try{await db.prepare("ALTER TABLE sms_paid_renewals ADD COLUMN sms_checked INTEGER").run();}catch(e){if(!/duplicate column/i.test(String(e?.message||e)))throw e;}}
}
export async function renewalHistory(db, id) {
  await renewalSchema(db);
  return rows(db,'SELECT id,state,sms_state,receipt,charge_rial,created FROM sms_paid_renewals WHERE subscription_id=? ORDER BY created DESC LIMIT 8',id);
}
function expiry(sub) {
  const x = Number(sub?.limit_expire);
  return Number.isSafeInteger(x) && x > 0 && x < 4102444800 - TERM ? x : null;
}
function eligible(sub,id) {
  return sub && same(sub.id,id) && Number(sub.limit_usage) === QUOTA && expiry(sub);
}
export function expiredRenewalRequest(sub) {
  if (!eligible(sub,sub?.id) || !validCustomerName(sub.username)) return null;
  return new URLSearchParams({
    id:String(sub.id),
    username:String(sub.username),
    revision:revision(sub),
    request_id:crypto.randomUUID(),
    confirm_send:'1'
  });
}
export function activeRenewalPattern(patterns) {
  const normalize = value => norm(value).replace(/https?:\\/\\/\\S+|(?:www\\.)?[a-z0-9.-]+\\.(?:ir|com|net|org|sbs|io)(?:\\/\\S*)?/gi,' ').replace(/\\s+/g,' ').trim();
  const matches=patterns.filter(p=>p.status==='active' && /^[A-Za-z0-9_-]{1,80}$/.test(p.code) && normalize(p.text)===normalize(TEMPLATE));
  // Do not reuse a legacy approved pattern that still advertises the old price.
  return matches.length===1 ? matches[0] : null;
}

export async function startRenewal({db, api, patterns, line, cube, send, simSend:sendViaSim, smsSend:sendViaSms, simTemplate, smsTemplate, simTemplateEnabled=true, smsTemplateEnabled=true, formatPhone, f, now=Date.now()}) {
  const id = String(f.get('id')??''), username = String(f.get('username')??''), token = String(f.get('request_id')??'');
  if (f.get('confirm_send')!=='1' || !ID.test(id) || !validCustomerName(username) || !UUID.test(token))
    return 'فرم معتبر نیست یا ارسال تأیید نشده است.';
  if (!sendViaSim && !sendViaSms && !/^\d{6,22}$/.test(line??'')) return 'ابتدا خط فراز را در پنل انتخاب کنید.';
  if (sendViaSim && simTemplateEnabled===false) return 'قالب لینک پرداخت سیم‌کارت غیرفعال است؛ فاکتور یا پیامک ساخته نشد.';
  if (sendViaSms && smsTemplateEnabled===false) return 'قالب لینک پرداخت SMS.ir غیرفعال است؛ فاکتور یا پیامک ساخته نشد.';
  if (sendViaSim) {
    try { validateRenewalSmsTemplate(simTemplate || TEMPLATE); }
    catch { return 'قالب لینک پرداخت سیم‌کارت معتبر نیست؛ فاکتور یا پیامک ساخته نشد.'; }
  }
  if (sendViaSms) {
    try { validateRenewalSmsTemplate(smsTemplate || TEMPLATE); }
    catch { return 'قالب لینک پرداخت SMS.ir معتبر نیست؛ فاکتور یا پیامک ساخته نشد.'; }
  }
  const sub = await findSubscription(api, username);
  if (!eligible(sub,id) || revision(sub)!==f.get('revision')) return 'این اشتراک واجد شرایط طرح ۱۰۰۰ گیگابایت نیست یا مشخصات آن تغییر کرده است.';
  const mobile = formatPhone(sub.phone);
  if (!MOBILE.test(mobile??'')) return 'شمارهٔ ثبت‌شده برای اشتراک معتبر نیست.';
  const pattern = (sendViaSim || sendViaSms) ? null : activeRenewalPattern(await patterns());
  if (!sendViaSim && !sendViaSms && !pattern) return 'پترن فعال و یکتای لینک تمدید در فراز پیدا نشد؛ فاکتور یا پیامک ساخته نشد.';
  await renewalSchema(db);
  const oid = 'renew-'+crypto.randomUUID().replace(/-/g,'');
  const slot = await run(db,"INSERT OR IGNORE INTO sms_paid_renewals (id,request_id,subscription_id,username,state,created,updated) VALUES (?,?,?,?,'creating',?,?)",oid,token,id,username,now,now);
  if (!slot.meta.changes) return 'درخواست تکراری است یا یک فاکتور برای همین اشتراک هنوز باز است.';
  let d, u;
  try {
    const result = await cube('/api/v1/create-payment.php',{amount:PRICE*10,order_id:oid,callback_url:CALLBACK,description:'Blue VPN | تمدید ۳۰ روزه | '+oid,ttl_minutes:30});
    d = result.data;
    if (!result.ok || d?.success!==true) {
      if ([400,401,403,422].includes(result.status) && d?.success===false && !d.authority) {
        await run(db,"UPDATE sms_paid_renewals SET state='invoice_rejected',updated=? WHERE id=?",now,oid);
        return 'درگاه ساخت فاکتور را نپذیرفت؛ پیامک ارسال نشد.';
      }
      throw Error();
    }
    u = new URL(d.payment_link);
    if (u.origin!==CUBE || u.pathname!=='/smspay/pay.php' || u.searchParams.getAll('authority').length!==1 || !same(u.searchParams.get('authority'),d.authority) || u.username || u.password || u.hash || !AUTHORITY.test(d.authority??'') || u.href.length>250)
      throw Error();
  } catch {
    await run(db,"UPDATE sms_paid_renewals SET state='invoice_review',updated=? WHERE id=?",now,oid);
    return 'ساخت فاکتور قابل تأیید نیست؛ پیامکی ارسال نشد. برای جلوگیری از فاکتور تکراری، این سفارش نیاز به بررسی دارد.';
  }
  // The product price is fixed; the checkout total may include CubePay's adjustment.
  const charge = Number(d.pay_amount);
  if (d.is_test!==false || !Number.isSafeInteger(charge) || charge<PRICE*10 || !same(d.pay_amount_toman,charge/10)) {
    await run(db,"UPDATE sms_paid_renewals SET authority=?,state='price_review',updated=? WHERE id=?",d.authority,now,oid);
    return 'مبلغ نهایی یا محیط واقعی درگاه تأیید نشد؛ لینک برای مشتری ارسال نشد.';
  }
  await run(db,"UPDATE sms_paid_renewals SET authority=?,charge_rial=?,state='pending',sms_state='sending',updated=? WHERE id=?",d.authority,charge,now,oid);
  try {
    const message = renderRenewalSmsTemplate(sendViaSim ? (simTemplate || TEMPLATE) : (smsTemplate || TEMPLATE),u.href);
    const result = sendViaSim ? await sendViaSim(oid,mobile,message) : sendViaSms ? await sendViaSms(oid,mobile,message) : await send({code:pattern.code,attributes:{link:u.href},recipient:mobile,line_number:line,number_format:'english'});
    const receipt=/^[a-zA-Z0-9_-]{1,100}$/.test(String(result??'')) ? String(result) : null;
    await run(db,"UPDATE sms_paid_renewals SET sms_state='accepted',receipt=? WHERE id=?",receipt,oid);
    return sendViaSim ? 'پیامک لینک پرداخت در صف درگاه سیم‌کارت ثبت شد؛ تحویل تأیید نشده است.' : sendViaSms ? 'درخواست پیامک لینک پرداخت توسط SMS.ir پذیرفته شد؛ تحویل هنوز تأیید نشده است.' : 'فراز پیامک لینک پرداخت را پذیرفت. تحویل به گوشی هنوز تأیید نشده است.';
  } catch {
    await run(db,"UPDATE sms_paid_renewals SET sms_state='review' WHERE id=?",oid);
    return sendViaSim ? 'نتیجهٔ ارسال درگاه سیم‌کارت تأیید نشد. پیامک یا فاکتور دوباره ساخته نشد.' : sendViaSms ? 'نتیجهٔ ارسال SMS.ir تأیید نشد. پیامک یا فاکتور دوباره ساخته نشد.' : 'نتیجهٔ ارسال فراز تأیید نشد. پیامک یا فاکتور دوباره ساخته نشد.';
  }
}
async function fulfill({db,api,row,now}) {
  const held = await run(db,"INSERT OR IGNORE INTO sms_admin_customer_ops VALUES (?,?,?,'processing',?)",row.id,row.username,'paid_renewal',now);
  if (!held.meta.changes) return row;
  let state='rejected';
  try {
    const current = await findSubscription(api,row.username);
    if (!eligible(current,row.subscription_id)) throw Error('review');
    let target = row.target_expiry;
    if (target == null) {
      const base = expiry(current);
      target = Math.max(Math.floor(now/1000),base)+TERM;
      await run(db,"UPDATE sms_paid_renewals SET base_expiry=?,target_expiry=?,updated=? WHERE id=? AND state='paid' AND target_expiry IS NULL",base,target,now,row.id);
      row = await order(db,row.id);
    }
    if (expiry(current)!==target) {
      if (expiry(current)!==row.base_expiry) throw Error('review');
      // Record dispatch before PUT. After a timeout, subsequent attempts only read and reconcile.
      const claim=await run(db,"UPDATE sms_paid_renewals SET state='applying',updated=? WHERE id=? AND state='paid'",now,row.id);
      if (!claim.meta.changes) return await order(db,row.id);
      try { await api('/api/subscriptions','PUT',{usernames:[row.username],limit_expire:target}); } catch {}
      const after=await findSubscription(api,row.username);
      if (!eligible(after,row.subscription_id) || expiry(after)!==target) { state='uncertain'; throw Error('review'); }
    }
    await run(db,"UPDATE sms_paid_renewals SET state='fulfilled',updated=? WHERE id=? AND state IN ('paid','applying')",now,row.id);
    state='verified';
  } catch {
    const latest=await order(db,row.id);
    if (latest?.state==='paid') await run(db,"UPDATE sms_paid_renewals SET state='fulfillment_review',updated=? WHERE id=? AND state='paid'",now,row.id);
    if(latest?.state==='applying') state='uncertain';
  } finally {
    await run(db,"UPDATE sms_admin_customer_ops SET state=? WHERE request_id=? AND state='processing'",state,row.id);
  }
  return order(db,row.id);
}
async function reconcileApplying(db,api,row,now) {
  try {
    const sub=await findSubscription(api,row.username);
    if (row.target_expiry && eligible(sub,row.subscription_id) && expiry(sub)===row.target_expiry)
      await run(db,"UPDATE sms_paid_renewals SET state='fulfilled',updated=? WHERE id=? AND state='applying'",now,row.id);
    else await run(db,"UPDATE sms_paid_renewals SET state='fulfillment_review',updated=? WHERE id=? AND state='applying'",now,row.id);
  } catch {}
  return order(db,row.id);
}
async function verify({db,api,cube,row,now}) {
  if(row.state==='paid') return fulfill({db,api,row,now});
  if(row.state==='applying') return row.updated<=now-120000 ? reconcileApplying(db,api,row,now) : row;
  if(row.state!=='pending') return row;
  const claim=await run(db,"UPDATE sms_paid_renewals SET state='verifying',updated=? WHERE id=? AND state='pending'",now,row.id);
  if(!claim.meta.changes)return order(db,row.id);
  let state='verify_review';
  try {
    const result=await cube('/api/v1/verify-payment.php',{authority:row.authority});
    const d=result.data;
    if(result.ok && d?.success===true && d?.is_test!==true)
      state=same(d.order_id,row.id) && (same(d.amount,PRICE*10) || same(d.amount,row.charge_rial)) && (d.pay_amount==null || same(d.pay_amount,row.charge_rial)) && (d.authority==null || same(d.authority,row.authority)) ? 'paid':'verify_review';
    else if(result.status<500 && d?.success===false && ['expired','cancelled','canceled'].includes(String(d.status).toLowerCase()))
      state='expired';
    else if(result.status===402 || (result.status<500 && d?.success===false && String(d.status).toLowerCase()==='pending'))
      state='pending';
  } catch {}
  await run(db,"UPDATE sms_paid_renewals SET state=?,updated=? WHERE id=? AND state='verifying'",state,now,row.id);
  const next=await order(db,row.id);
  return state==='paid' ? fulfill({db,api,row:next,now}) : next;
}
export async function renewalCallback({db,api,cube,request,now=Date.now()}) {
  const url=new URL(request.url);
  if(url.origin!=='https://shop.bluepanel.sbs')return new Response('Not found',{status:404,headers:responseHeaders});
  if(!['GET','POST'].includes(request.method))return new Response('Method not allowed',{status:405,headers:responseHeaders});
  let q=url.searchParams;
  if(request.method==='POST') {
    try {
      if(Number(request.headers.get('Content-Length')??0)>4096)throw Error();
      const reader=request.body?.getReader(), decoder=new TextDecoder();let raw='',size=0;
      if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw Error();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
      if(raw) {
        const typ=request.headers.get('Content-Type')??'';
        const obj=typ.includes('application/json') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
        if(!obj || Array.isArray(obj))throw Error();
        const merged=new URLSearchParams(q);
        for(const k of ['order_id','authority'])if(obj[k]!=null){if(typeof obj[k]!=='string'||(q.has(k)&&q.get(k)!==obj[k]))throw Error();merged.set(k,obj[k]);}
        q=merged;
      }
    } catch {return new Response('Bad request',{status:400,headers:responseHeaders});}
  }
  if(url.searchParams.getAll('authority').length>1||url.searchParams.getAll('order_id').length>1)return new Response('Bad request',{status:400,headers:responseHeaders});
  const auth=q.get('authority')??'',oid=q.get('order_id')??'';
  if(!AUTHORITY.test(auth) || (oid && !ORDER.test(oid)))return new Response('Bad request',{status:400,headers:responseHeaders});
  await renewalSchema(db);
  const row=await one(db,'SELECT * FROM sms_paid_renewals WHERE authority=?',auth);
  if(!row || (oid && !same(oid,row.id)))return new Response('Not found',{status:404,headers:responseHeaders});
  // Verify with CubePay only for a trusted, stored authority.
  const next = await verify({db,api,cube,row,now});
  return new Response(next?.state==='fulfilled'?'پرداخت تأیید و اشتراک ۳۰ روز تمدید شد.':'تمدید هنوز تأیید نشده است. در صورت کسر مبلغ، دوباره پرداخت نکنید و با پشتیبانی تماس بگیرید.',{headers:responseHeaders});
}
export async function reconcileRenewals({db,api,cube,now=Date.now()}) {
  // Initialize the renewal schema idempotently before any scheduled reconciliation.
  // This prevents D1 "no such table" errors on a fresh installation or restored database.
  await renewalSchema(db);
  await run(db,"UPDATE sms_paid_renewals SET state='invoice_review',updated=? WHERE state='creating' AND updated<?",now,now-120000);
  await run(db,"UPDATE sms_paid_renewals SET state='verify_review',updated=? WHERE state='verifying' AND updated<?",now-120000,now-120000);
  const list=await rows(db,"SELECT * FROM sms_paid_renewals WHERE state IN ('paid','applying','pending') AND updated<? ORDER BY updated LIMIT 3",now-120000);
  for(const row of list)await verify({db,api,cube,row,now});
}
