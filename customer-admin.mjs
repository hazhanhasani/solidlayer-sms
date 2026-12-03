const PATH="/api/subscriptions";
const DAY=86400, GB=1073741824;
const usernamePattern=/^[a-zA-Z0-9_.-]{1,64}$/;
const noncePattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const names={create:"ساخت",edit:"ویرایش",renew:"تمدید",delete:"حذف"};
class Input extends Error {}
const need=(ok,text)=>{if(!ok)throw new Input(text);};
export const validCustomerName=s=>typeof s==="string"&&usernamePattern.test(s);
const field=(f,k)=>String(f.get(k)??"").trim();
const whole=(f,k,min,max,label)=>{
  const raw=field(f,k),n=Number(raw);
  need(/^\d{1,10}$/.test(raw)&&Number.isSafeInteger(n)&&n>=min&&n<=max,label+" معتبر نیست.");
  return n;
};
function parseMobile(raw){
  const digits=raw.replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[\s-]/g,"").replace(/^(?:\+98|0098|98)/,"0");
  need(/^09\d{9}$/.test(digits),"شمارهٔ موبایل معتبر نیست.");
  return digits;
}
export async function customerRequest(key,path,method="GET",body=null,request=fetch){
  need(typeof key==="string"&&key.length>0,"کلید پنل اشتراک تنظیم نشده است.");
  // Only this fixed origin is allowed; do not forward the API key across redirects.
  const url=new URL(path,"https://app.solidlayerco.com");
  need(url.origin==="https://app.solidlayerco.com"&&[PATH,"/api/services"].includes(url.pathname),"مسیر اشتراک معتبر نیست.");
  const headers={Accept:"application/json","X-API-Key":key};
  if(body!==null)headers["Content-Type"]="application/json";
  const r=await request(url.toString(),{method,headers,redirect:"manual",signal:AbortSignal.timeout(12000),...(body===null?{}:{body:JSON.stringify(body)})});
  if(!r.ok){
    const err=new Error("پنل پاسخ HTTP "+r.status+" داد.");
    err.definite=[400,401,403,404,405,409,422,429].includes(r.status);
    throw err;
  }
  if(method!=="GET")return null; // SolidLayer may return an empty 204 for a write.
  return r.json();
}
function items(raw){
  const rows=Array.isArray(raw)?raw:raw?.items??raw?.data?.items??raw?.data;
  if(!Array.isArray(rows))throw new Error("پاسخ فهرست اشتراک قابل تأیید نیست.");
  return rows;
}
export async function findSubscription(api,username){
  need(validCustomerName(username),"نام کاربری معتبر نیست.");
  const rows=items(await api(PATH+"?"+new URLSearchParams({usernames:username,page:"1",limit:"10"})));
  const exact=rows.filter(x=>x&&x.username===username);
  if(exact.length>1)throw new Error("بیش از یک اشتراک هم‌نام پیدا شد.");
  return exact[0]??null;
}
export async function listServices(api){
  return items(await api("/api/services?page=1&limit=100")).filter(x=>Number.isSafeInteger(Number(x?.id))&&Number(x.id)>0)
    .map(x=>[String(x.id),String(x.name||x.id).slice(0,120)]);
}
export const revision=u=>JSON.stringify([String(u?.id??""),String(u?.updated_at??""),Number(u?.limit_expire??0),Number(u?.limit_usage??0),String(u?.phone??"")]);
const schema=[
  "CREATE TABLE IF NOT EXISTS sms_admin_customer_ops (request_id TEXT PRIMARY KEY, username TEXT NOT NULL, action TEXT NOT NULL, state TEXT NOT NULL, started INTEGER NOT NULL)",
  "CREATE UNIQUE INDEX IF NOT EXISTS sms_admin_customer_lock ON sms_admin_customer_ops(username) WHERE state='processing'"
];
const checkService=async(api,service)=>need((await listServices(api)).some(([id])=>id===String(service)),"سرویس انتخاب‌شده در پنل اشتراک پیدا نشد.");
export async function mutateCustomer({db,api,action,f,now=Date.now()}){
  need(Object.hasOwn(names,action),"عملیات مشتری معتبر نیست.");
  const username=field(f,"username"), nonce=field(f,"request_id");
  need(validCustomerName(username),"نام کاربری باید ۱ تا ۶۴ حرف یا عدد لاتین و نقطه، خط تیره یا زیرخط باشد.");
  need(noncePattern.test(nonce),"فرم معتبر نیست؛ صفحه را تازه کنید.");
  for(const sql of schema)await db.prepare(sql).run();
  await db.prepare("UPDATE sms_admin_customer_ops SET state='uncertain' WHERE state='processing' AND started<?").bind(now-120000).run();
  await db.prepare("DELETE FROM sms_admin_customer_ops WHERE state IN ('verified','rejected') AND started<?").bind(now-30*86400000).run();
  const unresolved=await db.prepare("SELECT request_id FROM sms_admin_customer_ops WHERE username=? AND state='uncertain' AND started>? LIMIT 1").bind(username,now-300000).first();
  if(unresolved)return {type:"warn",message:"نتیجهٔ عملیات قبلی قطعی نشده است؛ قبل از تلاش دوباره پنل را بررسی کنید."};
  const claimed=await db.prepare("INSERT OR IGNORE INTO sms_admin_customer_ops VALUES (?,?,?,'processing',?)").bind(nonce,username,action,now).run();
  if(!claimed.meta.changes)return {type:"warn",message:"درخواست تکراری است یا عملیات دیگری روی همین اشتراک در جریان است؛ چیزی دوباره ارسال نشد."};
  let state="rejected", dispatched=false, acknowledged=false;
  try{
    const before=await findSubscription(api,username);
    let method,body,expected={};
    if(action==="create"){
      need(!before,"این نام کاربری از قبل در پنل وجود دارد.");
      const service=whole(f,"service",1,2147483647,"سرویس");
      await checkService(api,service);
      const days=whole(f,"days",1,3650,"مدت"),quota=whole(f,"quota",0,10000,"حجم");
      expected={limit_expire:Math.floor(now/1000)+days*DAY,limit_usage:quota*GB};
      const payload={username,services:[service],...expected};
      if(field(f,"phone"))expected.phone=payload.phone=parseMobile(field(f,"phone"));
      method="POST";body=[payload]; // Match the existing SolidLayer adapter's bulk contract, with exactly one item.
    }else{
      need(before&&String(before.id)===field(f,"id"),"اشتراک در پنل تغییر کرده یا پیدا نشد؛ صفحه را تازه کنید.");
      need(revision(before)===field(f,"revision"),"جزئیات اشتراک تغییر کرده؛ قبل از ادامه صفحه را تازه کنید.");
      if(action==="delete"){
        need(field(f,"confirm_username")===username,"برای حذف، نام کاربری دقیق را دوباره وارد کنید.");
        method="DELETE";body={usernames:[username]};
      }else if(action==="renew"){
        const days=whole(f,"days",1,3650,"روز تمدید"),expires=Number(before.limit_expire);
        need(Number.isSafeInteger(expires)&&expires>0&&expires<4102444800,"این اشتراک تاریخ اعتبار قابل تمدید ندارد.");
        expected.limit_expire=Math.max(Math.floor(now/1000),expires)+days*DAY;
        need(expected.limit_expire<4102444800,"تاریخ جدید خارج از محدودهٔ مجاز است.");
        method="PUT";body={usernames:[username],...expected};
      }else{
        if(field(f,"phone"))expected.phone=parseMobile(field(f,"phone"));
        if(field(f,"quota")!=="")expected.limit_usage=whole(f,"quota",0,10000,"حجم")*GB;
        const enabled=field(f,"enabled");
        need(["","1","0"].includes(enabled),"وضعیت معتبر نیست.");
        if(enabled)expected.enabled=enabled==="1";
        need(Object.keys(expected).length>0,"حداقل یک مورد را برای ویرایش وارد کنید.");
        method="PUT";body={usernames:[username],...expected};
      }
    }
    dispatched=true;
    await api(PATH,method,body);
    acknowledged=true;
    const after=await findSubscription(api,username);
    const matches=action==="delete"?after===null:
      after&&String(after.id||"")&&(action==="create"||String(after.id)===String(before.id))&&
      Object.entries(expected).every(([k,v])=>k==="phone"?parseMobile(String(after.phone??""))===v:typeof v==="number"?Number(after[k])===v:after[k]===v);
    if(!matches)throw new Error("تغییر در خواندن مجدد تأیید نشد.");
    state="verified";
    return {type:"ok",message:names[action]+" اشتراک "+username+" در پنل تأیید شد."};
  }catch(err){
    if(dispatched){
      state=err.definite&&!acknowledged?"rejected":"uncertain";
      return state==="uncertain"?{type:"warn",message:"نتیجه در پنل قطعی نیست. قبل از تکرار، وضعیت همین اشتراک را بررسی کنید."}:
        {type:"bad",message:"پنل اشتراک درخواست را نپذیرفت. "+err.message};
    }
    return {type:"bad",message:err instanceof Input?err.message:"وضعیت فعلی اشتراک از پنل قابل تأیید نبود؛ تغییری ارسال نشد."};
  }finally{
    await db.prepare("UPDATE sms_admin_customer_ops SET state=? WHERE request_id=?").bind(state,nonce).run();
  }
}
