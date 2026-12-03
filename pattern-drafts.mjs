export const DRAFT_REVISION = 'v4';
export const FARAZ_WEBSITE = 'https://bot.blluepanel.ir';
export const SMS_FOOTER = new URL(FARAZ_WEBSITE).hostname;
const draft=(label,body)=>Object.freeze({label,text:'بلو پنل\n'+body+'\n'+SMS_FOOTER});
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
export function patternSubmission(key){
  if(!Object.hasOwn(PATTERN_DRAFTS,key))throw Error('پترن ناشناخته');
  const d=PATTERN_DRAFTS[key],payment=key==='paid_renewal';
  return {
    text:d.text, share:0, website:FARAZ_WEBSITE,
    description:'BlueVPN (سرویس VPN؛ نام پنل مشتری: بلو پنل) | '+d.label+' | پیام تراکنشی برای مشترک همان اشتراک، بدون ارسال تبلیغاتی.'+(payment?' لینک کامل فاکتور CubePay.':''),
    category:payment?3:255,
    vars:[...d.text.matchAll(/%([a-zA-Z_][a-zA-Z_0-9]*)%/g)].map(([,v])=>({var:v,length:({link:250,username:64})[v]??40,type:'str'}))
  };
}
