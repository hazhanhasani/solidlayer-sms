
const templates={welcome:"کاربر گرامی، اشتراک شما با موفقیت ایجاد شد. خوش آمدید.",activated:"اشتراک شما فعال شد.",expired:"اعتبار اشتراک شما به پایان رسید.",limited:"حجم اشتراک شما به پایان رسید.",low:"کمتر از ۱۰ درصد حجم اشتراک شما باقی مانده است.",renewed:"اشتراک شما تمدید شد.",disabled:"اشتراک شما غیرفعال شد."};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const get=async(e,k)=> (await e.DB.prepare("SELECT value FROM sms_settings WHERE key=?").bind(k).first())?.value;
const put=(e,k,v)=>e.DB.prepare("INSERT INTO sms_settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(k,v).run();
function phone(s){s=String(s??"").replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/[\s-]/g,"").replace(/^(\+98|0098|98)/,"0");return /^09\d{9}$/.test(s)?s:null}
async function send(e,mobile,message){const r=await fetch("https://api.sms.ir/v1/send/bulk",{method:"POST",signal:AbortSignal.timeout(10000),headers:{"X-API-KEY":e.SMS_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({lineNumber:Number(String(e.SMS_LINE_NUMBER).trim().replace(/^\+98/,"")),messageText:message,mobiles:[mobile]})});const j=await r.json();if(!r.ok||j.status!==1)throw Error("SMS.ir HTTP "+r.status+" status "+String(j.status));}
async function sync(e){
if(!e.SOLIDLAYER_API_KEY)return;
const now=Date.now(), lock=await e.DB.prepare("INSERT INTO sms_settings VALUES ('lock',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(sms_settings.value AS INTEGER) < ?").bind(String(now),now-240000).run();if(!lock.meta.changes)return;
try{
await e.DB.prepare("UPDATE sms_events SET state=\'uncertain\' WHERE state=\'sending\' AND created < ?").bind(now-240000).run();
const initial=!(await get(e,"initialized"));const enabled=(await get(e,"enabled"))==="1"&&e.SMS_API_KEY&&e.SMS_LINE_NUMBER;
for(let page=1;page<=100;page++){
const r=await fetch("https://app.solidlayerco.com/api/subscriptions?page="+page+"&limit=100&sort_by=id&sort_dir=asc",{headers:{"X-API-Key":e.SOLIDLAYER_API_KEY}});if(!r.ok)throw Error("SolidLayer HTTP "+r.status);
const j=await r.json();const users=Array.isArray(j)?j:j.items??j.data??j.subscriptions??j.results;if(!Array.isArray(users))throw Error("Unknown subscription response");
for(const u of users){
if(u.id==null)throw Error("Missing subscription ID");
const id=String(u.id), old=await e.DB.prepare("SELECT snapshot FROM sms_users WHERE id=?").bind(id).first();
const a=old?JSON.parse(old.snapshot):null;
const s={activated:!!u.activated,enabled:u.enabled!==false,expired:u.expired_at||null,limited:u.limited_at||null,expiry:u.limit_expire??null,limit:Number(u.limit_usage||0),usage:Number(u.total_usage||0)};
const low=x=>x.limit>0&&x.usage>=x.limit*.9&&x.usage<x.limit;
const events=[];
if(!a&&!initial)events.push("welcome");
if(a){if(!a.activated&&s.activated)events.push("activated");if(!a.expired&&s.expired)events.push("expired");if(!a.limited&&s.limited)events.push("limited");if(!low(a)&&low(s))events.push("low");if(a.enabled&&!s.enabled)events.push("disabled");if(s.limit>a.limit||Number(s.expiry)>Number(a.expiry))events.push("renewed");}
for(const kind of events){const key=id+":"+kind+":"+JSON.stringify(s);const mobile=phone(u.phone);const state=enabled&&mobile?"sending":"skipped";const ins=await e.DB.prepare("INSERT OR IGNORE INTO sms_events VALUES (?,?,?,?)").bind(key,kind,state,now).run();if(ins.meta.changes&&state==="sending"){let result="accepted";try{await send(e,mobile,(await get(e,"template:"+kind))||templates[kind]);}catch(err){result="uncertain";await put(e,"last_error",String(err.message).slice(0,200));}await e.DB.prepare("UPDATE sms_events SET state=? WHERE id=?").bind(result,key).run();}}
await e.DB.prepare("INSERT INTO sms_users VALUES (?,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot").bind(id,JSON.stringify(s)).run();
}
if(users.length<100){await put(e,"initialized","1");await put(e,"last_sync",new Date().toISOString());return;}
}throw Error("Pagination limit reached");
}catch(err){await put(e,"last_error",String(err.message).slice(0,200));}finally{await e.DB.prepare("DELETE FROM sms_settings WHERE key='lock' AND value=?").bind(String(now)).run();}
}
const headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"};
export default {async scheduled(c,e,ctx){ctx.waitUntil(sync(e));},async fetch(r,e){
if(!e.ADMIN_PASSWORD)return new Response("Set ADMIN_PASSWORD in Worker secrets",{status:503});
const auth=r.headers.get("Authorization");let ok=false;try{ok=atob(auth?.split(" ")[1]||"")==="admin:"+e.ADMIN_PASSWORD;}catch{}
if(!ok)return new Response("Authentication required",{status:401,headers:{"WWW-Authenticate":'Basic realm="SolidLayer SMS", charset="UTF-8"',"Cache-Control":"no-store"}});
if(r.method==="POST"){if(r.headers.get("Origin")!==new URL(r.url).origin)return new Response("Forbidden",{status:403});const f=await r.formData();if(f.get("action")==="save"){await put(e,"enabled",f.get("enabled")==="1"?"1":"0");for(const k of Object.keys(templates)){const v=String(f.get(k)||"").trim();if(v&&v.length<=500)await put(e,"template:"+k,v);}}else if(f.get("action")==="sync")await sync(e);return Response.redirect(new URL("/",r.url),303);}
const count=await e.DB.prepare("SELECT COUNT(*) AS n FROM sms_users").first();const logs=await e.DB.prepare("SELECT kind,state,created FROM sms_events ORDER BY created DESC LIMIT 50").all();const enabled=await get(e,"enabled")==="1";let fields="";for(const [k,v] of Object.entries(templates))fields+='<label>'+esc(k)+'<textarea name="'+k+'" maxlength="500">'+esc(await get(e,"template:"+k)||v)+'</textarea></label>';
return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SolidLayer SMS</title><style>body{background:#0b1220;color:#e5edf8;font:16px system-ui;margin:0}main{max-width:900px;margin:auto;padding:20px}section{background:#172337;border:1px solid #30415a;border-radius:16px;padding:20px;margin:16px 0}h1{color:#7dd3fc}textarea{display:block;width:100%;box-sizing:border-box;background:#0b1220;color:white;border:1px solid #52647e;border-radius:8px;padding:12px;margin:8px 0 16px;min-height:70px}button{background:#38bdf8;color:#082032;border:0;border-radius:8px;padding:12px 20px;font:inherit;font-weight:bold}table{width:100%;text-align:right}td,th{padding:8px;border-bottom:1px solid #30415a}small{color:#a7b9d1}</style><main><h1>SolidLayer SMS</h1><p>مدیریت پیامک‌های اشتراک</p><section><h2>وضعیت سیستم</h2><p>کاربران همگام‌شده: '+count.n+'</p><p>اتصال SolidLayer: '+(e.SOLIDLAYER_API_KEY?'تنظیم شده':'تنظیم نشده')+'</p><p>SMS.ir: '+(e.SMS_API_KEY&&e.SMS_LINE_NUMBER?'تنظیم شده':'تنظیم نشده')+'</p><p>آخرین همگام‌سازی: '+esc(await get(e,"last_sync")||"—")+'</p><small>'+esc(await get(e,"last_error")||"")+'</small><form method="post"><button name="action" value="sync">همگام‌سازی دستی</button></form></section><section><h2>تنظیمات پیامک</h2><form method="post"><label><input type="checkbox" name="enabled" value="1" '+(enabled?'checked':'')+'> فعال‌سازی ارسال واقعی</label>'+fields+'<button name="action" value="save">ذخیره تنظیمات</button></form></section><section><h2>تاریخچه رویدادها</h2><table><tr><th>رویداد</th><th>وضعیت</th><th>زمان</th></tr>'+logs.results.map(x=>'<tr><td>'+esc(x.kind)+'</td><td>'+esc(x.state)+'</td><td>'+esc(new Date(x.created).toLocaleString("fa-IR"))+'</td></tr>').join("")+'</table></section></main></html>',{headers});
}};
