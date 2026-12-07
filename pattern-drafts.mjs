export const DRAFT_REVISION = 'v5';
export const FARAZ_WEBSITE = 'https://shop.bluepanel.sbs';
export const SMS_FOOTER = new URL(FARAZ_WEBSITE).hostname;
// Keep the verified website as provider metadata, never append a legacy domain to SMS copy.
const draft=(label,body)=>Object.freeze({label,text:'بلو پنل\n'+body});
export const PATTERN_DRAFTS=Object.freeze({
  welcome:draft('ثبت اشتراک','اشتراک %username% ثبت شد. جزئیات را در حساب کاربری ببینید.'),
  activated:draft('فعال‌سازی اشتراک','اشتراک %username% فعال شد.'),
  expiry_warning:draft('یادآوری پایان اعتبار','اعتبار اشتراک %username% تا %expire_date% است. برای تمدید، به حساب کاربری مراجعه کنید.'),
  expired:draft('پایان اعتبار','اعتبار اشتراک %username% به پایان رسید. جزئیات را در حساب کاربری ببینید.'),
  low:draft('هشدار حجم','حجم باقی‌ماندهٔ اشتراک %username%: %remaining_volume% گیگابایت.'),
  limited:draft('پایان حجم','حجم اشتراک %username% به پایان رسید.'),
  renewed:draft('تأیید تمدید','اشتراک %username% تمدید شد. تاریخ پایان اعتبار جدید: %expire_date%.'),
  disabled:draft('غیرفعال‌سازی اشتراک','اشتراک %username% غیرفعال شد. وضعیت اشتراک را در حساب کاربری ببینید.'),
  ticket_received:draft('ثبت درخواست پشتیبانی','درخواست پشتیبانی شماره %ticket_id% ثبت شد و در حال بررسی است.'),
  ticket_followup:draft('نیاز به اطلاعات بیشتر','برای رسیدگی به درخواست شماره %ticket_id%، لطفاً اطلاعات خواسته‌شده را در همان تیکت وارد کنید.'),
  ticket_resolved:draft('رفع مشکل تیکت','مشکل گزارش‌شده در درخواست شماره %ticket_id% برطرف شد. نتیجه را در همان تیکت ببینید.'),
  maintenance:draft('اختلال سرویس','اختلال اشتراک %username% در حال بررسی است.'),
  restored:draft('رفع اختلال سرویس','اختلال اشتراک %username% برطرف شد.'),
  paid_renewal:draft('لینک پرداخت تمدید','تمدید ۳۰ روزهٔ اشتراک (۱۰۰۰ گیگابایت)\nقیمت اشتراک: ۲۰۰٬۰۰۰ تومان\nمبلغ نهایی در درگاه نمایش داده می‌شود.\nلینک پرداخت: %link%')
});
export const MANUAL_SUPPORT_KEYS=Object.freeze(['ticket_received','ticket_resolved','maintenance','restored','ticket_followup']);
export const SIM_SUPPORT_KEYS=MANUAL_SUPPORT_KEYS;
export const SIM_TEMPLATE_KEYS=Object.freeze([...SIM_SUBSCRIPTION_KEYS,...SIM_SUPPORT_KEYS]);
export function patternSubmission(key){
  if(!Object.hasOwn(PATTERN_DRAFTS,key))throw Error('پترن ناشناخته');
  const d=PATTERN_DRAFTS[key],payment=key==='paid_renewal';
  return {
    text:d.text, share:0, website:SMS_FOOTER,
    description:'BlueVPN (سرویس VPN؛ نام پنل مشتری: بلو پنل) | '+d.label+' | پیام تراکنشی برای مشترک همان اشتراک، بدون ارسال تبلیغاتی.'+(payment?' لینک کامل فاکتور CubePay.':''),
    category:payment?3:255,
    vars:[...d.text.matchAll(/%([a-zA-Z_][a-zA-Z_0-9]*)%/g)].map(([,v])=>({var:v,length:({link:250,username:64})[v]??40,type:'str'}))
  };
}


// Local SIM-gateway templates mirror the approved subscription events, but do not
// depend on Faraz pattern IDs or provider-side approval.
export const SIM_SUBSCRIPTION_KEYS=Object.freeze([
  'welcome','activated','expired','limited','low','renewed','disabled','expiry_warning'
]);
const SIM_TEMPLATE_VARIABLES=Object.freeze(['username','service','remaining_volume','expire_date','days_left']);
const SIM_SUPPORT_VARIABLES=Object.freeze({
  ticket_received:['ticket_id'],ticket_followup:['ticket_id'],ticket_resolved:['ticket_id'],
  maintenance:['username'],restored:['username']
});
const SIM_TEMPLATE_REQUIRED=Object.freeze({
  welcome:['username'],activated:['username'],expired:['username'],limited:['username'],low:['username'],renewed:['username','expire_date'],disabled:['username'],expiry_warning:['username','expire_date'],
  ticket_received:['ticket_id'],ticket_followup:['ticket_id'],ticket_resolved:['ticket_id'],maintenance:['username'],restored:['username']
});
export function validateSimTemplate(key,text){
  if(typeof text!=='string'||!text.trim()||[...text].length>500)throw Error('قالب باید بین ۱ تا ۵۰۰ نویسه باشد.');
  const allowed=key==='paid_renewal'?['link']:SIM_SUBSCRIPTION_KEYS.includes(key)?SIM_TEMPLATE_VARIABLES:SIM_SUPPORT_VARIABLES[key]||null;
  if(!allowed)throw Error('رویداد قالب پیامک معتبر نیست.');
  const vars=[...text.matchAll(/%([^%]+)%/g)].map(x=>x[1]);
  if(vars.some(v=>!allowed.includes(v)))throw Error('قالب دارای متغیر ناشناخته است.');
  if(key==='paid_renewal'&&(vars.length!==1||vars[0]!=='link'))throw Error('قالب تمدید باید دقیقاً یک متغیر %link% داشته باشد.');
  for(const required of SIM_TEMPLATE_REQUIRED[key]||[])if(!vars.includes(required))throw Error('قالب باید متغیر %'+required+'% را داشته باشد.');
  return true;
}
