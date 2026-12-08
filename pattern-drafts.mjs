export const DRAFT_REVISION = 'v7';
export const FARAZ_WEBSITE = 'https://shop.bluepanel.sbs';
export const SMS_FOOTER = new URL(FARAZ_WEBSITE).hostname;

// Exact v8 default used in production; migrate it without touching user-customized copy.
export const LEGACY_PAID_RENEWAL_TEMPLATE = '🔵 بلو پنل | لینک پرداخت تمدید\\n📦 طرح: نامحدود\\n⏳ مدت: ۳۰ روز\\n💳 مبلغ: ۲۰۰٬۰۰۰ تومان\\nبرای تمدید امن اشتراک، از لینک اختصاصی زیر استفاده کنید:\\n%link%\\n⚠️ این لینک مختص شماست؛ آن را در اختیار دیگران قرار ندهید.';

// Previous approved-copy candidates are retained for matching and safe migration.
// They are not used as the new default message text.
const legacyDraft = (label, text) => Object.freeze({ label, text });
export const LEGACY_PATTERN_DRAFTS = Object.freeze({
  welcome: legacyDraft('ثبت اشتراک', 'بلو پنل\nاشتراک %username% ثبت شد. جزئیات را در حساب کاربری ببینید.'),
  activated: legacyDraft('فعال‌سازی اشتراک', 'بلو پنل\nاشتراک %username% فعال شد.'),
  expiry_warning: legacyDraft('یادآوری پایان اعتبار', 'بلو پنل\nاعتبار اشتراک %username% تا %expire_date% است. برای تمدید، به حساب کاربری مراجعه کنید.'),
  expired: legacyDraft('پایان اعتبار', 'بلو پنل\nاعتبار اشتراک %username% به پایان رسید. جزئیات را در حساب کاربری ببینید.'),
  low: legacyDraft('هشدار حجم', 'بلو پنل\nحجم باقی‌ماندهٔ اشتراک %username%: %remaining_volume% گیگابایت.'),
  limited: legacyDraft('پایان حجم', 'بلو پنل\nحجم اشتراک %username% به پایان رسید.'),
  renewed: legacyDraft('تأیید تمدید', 'بلو پنل\nاشتراک %username% تمدید شد. تاریخ پایان اعتبار جدید: %expire_date%.'),
  disabled: legacyDraft('غیرفعال‌سازی اشتراک', 'بلو پنل\nاشتراک %username% غیرفعال شد. وضعیت اشتراک را در حساب کاربری ببینید.'),
  ticket_received: legacyDraft('ثبت درخواست پشتیبانی', 'بلو پنل\nدرخواست پشتیبانی شماره %ticket_id% ثبت شد و در حال بررسی است.'),
  ticket_followup: legacyDraft('نیاز به اطلاعات بیشتر', 'بلو پنل\nبرای رسیدگی به درخواست شماره %ticket_id%، لطفاً اطلاعات خواسته‌شده را در همان تیکت وارد کنید.'),
  ticket_resolved: legacyDraft('رفع مشکل تیکت', 'بلو پنل\nمشکل گزارش‌شده در درخواست شماره %ticket_id% برطرف شد. نتیجه را در همان تیکت ببینید.'),
  maintenance: legacyDraft('اختلال سرویس', 'بلو پنل\nاختلال اشتراک %username% در حال بررسی است.'),
  restored: legacyDraft('رفع اختلال سرویس', 'بلو پنل\nاختلال اشتراک %username% برطرف شد.'),
  paid_renewal: legacyDraft('لینک پرداخت تمدید', 'بلو پنل\nتمدید ۳۰ روزهٔ اشتراک (۱۰۰۰ گیگابایت)\nقیمت اشتراک: ۲۰۰٬۰۰۰ تومان\nمبلغ نهایی در درگاه نمایش داده می‌شود.\nلینک پرداخت: %link%')
});

// One consistent, compact hierarchy for every transactional SMS:
// brand/event title, a clear status, then only the fields relevant to that event.
const draft = (label, body) => Object.freeze({ label, text: '🔵 بلو پنل | ' + label + '\n' + body });
export const PATTERN_DRAFTS = Object.freeze({
  welcome: draft('ثبت اشتراک', 'اشتراک شما با موفقیت ایجاد شد.\n👤 نام کاربری: %username%\n📦 سرویس: %service%\nبرای مشاهده جزئیات، وارد پنل شوید.'),
  activated: draft('فعال‌سازی موفق', 'اشتراک شما فعال شد و آماده استفاده است.\n👤 نام کاربری: %username%\n📦 سرویس: %service%'),
  expiry_warning: draft('یادآوری تمدید', 'اعتبار اشتراک شما رو به پایان است.\n👤 نام کاربری: %username%\n⏳ زمان باقی‌مانده: %days_left% روز\n📅 پایان اعتبار: %expire_date%\nبرای تمدید، به پنل مراجعه کنید.'),
  expired: draft('پایان اعتبار', 'اعتبار اشتراک شما به پایان رسیده است.\n👤 نام کاربری: %username%\n📦 سرویس: %service%\nبرای فعال‌سازی مجدد، اشتراک را تمدید کنید.'),
  low: draft('هشدار حجم', 'حجم باقی‌مانده اشتراک شما کم است.\n👤 نام کاربری: %username%\n📦 سرویس: %service%\n📊 حجم باقی‌مانده: %remaining_volume% گیگابایت\nبرای جلوگیری از قطع سرویس، حجم را بررسی کنید.'),
  limited: draft('اتمام حجم', 'حجم اشتراک شما به پایان رسیده است.\n👤 نام کاربری: %username%\n📦 سرویس: %service%\nبرای ادامه استفاده، حجم اشتراک را تمدید کنید.'),
  renewed: draft('تمدید موفق', 'اشتراک شما با موفقیت تمدید شد.\n👤 نام کاربری: %username%\n📦 سرویس: %service%\n📅 اعتبار جدید تا: %expire_date%\nاز همراهی شما سپاسگزاریم.'),
  disabled: draft('تغییر وضعیت اشتراک', 'اشتراک شما غیرفعال شد.\n👤 نام کاربری: %username%\n📦 سرویس: %service%\nبرای بررسی علت، با پشتیبانی تماس بگیرید.'),
  ticket_received: draft('ثبت درخواست پشتیبانی', 'درخواست پشتیبانی شما ثبت شد.\n🎫 کد پیگیری: %ticket_id%\n📌 وضعیت: در حال بررسی\nنتیجه از همین مسیر اطلاع‌رسانی می‌شود.'),
  ticket_followup: draft('تکمیل اطلاعات درخواست', 'برای ادامه رسیدگی، اطلاعات تکمیلی لازم است.\n🎫 کد پیگیری: %ticket_id%\nلطفاً اطلاعات خواسته‌شده را در همان تیکت ارسال کنید.'),
  ticket_resolved: draft('رسیدگی به درخواست', 'درخواست پشتیبانی شما بررسی شد.\n🎫 کد پیگیری: %ticket_id%\n🟢 وضعیت: رسیدگی تکمیل شد\nدر صورت تداوم مشکل، درخواست جدید ثبت کنید.'),
  maintenance: draft('اطلاعیه اختلال سرویس', 'برای اشتراک شما اختلال فنی گزارش شده است.\n👤 نام کاربری: %username%\n🛠 وضعیت: در حال بررسی\nپس از رفع مشکل اطلاع‌رسانی می‌شود.'),
  restored: draft('رفع اختلال سرویس', 'اختلال گزارش‌شده برای اشتراک شما برطرف شد.\n👤 نام کاربری: %username%\n🟢 وضعیت: پایدار\nاز شکیبایی شما سپاسگزاریم.'),
  paid_renewal: draft('لینک پرداخت تمدید', '📦 طرح: نامحدود\n⏳ مدت: ۳۰ روز\n💳 مبلغ: ۳۵۰٬۰۰۰ تومان\nبرای تمدید امن اشتراک، از لینک اختصاصی زیر استفاده کنید:\n%link%\n⚠️ این لینک مختص شماست؛ آن را در اختیار دیگران قرار ندهید.')
});

export const MANUAL_SUPPORT_KEYS = Object.freeze(['ticket_received', 'ticket_resolved', 'maintenance', 'restored', 'ticket_followup']);

const subscriptionVariables = Object.freeze(['username', 'service', 'remaining_volume', 'expire_date', 'days_left']);
const ticketVariables = Object.freeze(['ticket_id']);
const userVariables = Object.freeze(['username']);
export const SIM_TEMPLATE_ALLOWED_VARIABLES = Object.freeze({
  welcome: subscriptionVariables,
  activated: subscriptionVariables,
  expired: subscriptionVariables,
  limited: subscriptionVariables,
  low: subscriptionVariables,
  renewed: subscriptionVariables,
  disabled: subscriptionVariables,
  expiry_warning: subscriptionVariables,
  ticket_received: ticketVariables,
  ticket_followup: ticketVariables,
  ticket_resolved: ticketVariables,
  maintenance: userVariables,
  restored: userVariables,
  paid_renewal: Object.freeze(['link'])
});
const SIM_TEMPLATE_REQUIRED = Object.freeze({
  // Keep the original minimum requirements so existing user-edited templates remain valid.
  welcome: ['username'],
  activated: ['username'],
  expired: ['username'],
  limited: ['username'],
  low: ['username', 'remaining_volume'],
  renewed: ['username', 'expire_date'],
  disabled: ['username'],
  expiry_warning: ['username', 'expire_date'],
  ticket_received: ['ticket_id'],
  ticket_followup: ['ticket_id'],
  ticket_resolved: ['ticket_id'],
  maintenance: ['username'],
  restored: ['username']
});

export function patternSubmission(key) {
  if (!Object.hasOwn(PATTERN_DRAFTS, key)) throw Error('پترن ناشناخته');
  const d = PATTERN_DRAFTS[key], payment = key === 'paid_renewal';
  return {
    text: d.text,
    share: 0,
    website: SMS_FOOTER,
    description: 'BlueVPN (سرویس VPN؛ نام پنل مشتری: بلو پنل) | ' + d.label + ' | پیام تراکنشی برای مشترک همان اشتراک، بدون ارسال تبلیغاتی.' + (payment ? ' لینک کامل فاکتور CubePay.' : ''),
    category: payment ? 3 : 255,
    vars: [...d.text.matchAll(/%([a-zA-Z_][a-zA-Z_0-9]*)%/g)].map(([, v]) => ({ var: v, length: ({ link: 250, username: 64, service: 64 })[v] ?? 40, type: 'str' }))
  };
}

export const SIM_SUBSCRIPTION_KEYS = Object.freeze([
  'welcome', 'activated', 'expired', 'limited', 'low', 'renewed', 'disabled', 'expiry_warning'
]);
export const SIM_SUPPORT_KEYS = MANUAL_SUPPORT_KEYS;
export const SIM_TEMPLATE_KEYS = Object.freeze([...SIM_SUBSCRIPTION_KEYS, ...SIM_SUPPORT_KEYS]);

export function validateSimTemplate(key, text) {
  if (typeof text !== 'string' || !text.trim() || [...text].length > 500) throw Error('قالب باید بین ۱ تا ۵۰۰ نویسه باشد.');
  const allowed = SIM_TEMPLATE_ALLOWED_VARIABLES[key];
  if (!allowed) throw Error('رویداد قالب پیامک معتبر نیست.');
  const vars = [...text.matchAll(/%([^%]+)%/g)].map(x => x[1]);
  const stripped = text.replace(/%[^%]+%/g, '');
  if (stripped.includes('%')) throw Error('ساختار متغیر قالب معتبر نیست.');
  if (vars.some(v => !allowed.includes(v))) throw Error('قالب دارای متغیر ناشناخته است.');
  if (key === 'paid_renewal' && (vars.length !== 1 || vars[0] !== 'link')) throw Error('قالب تمدید باید دقیقاً یک متغیر %link% داشته باشد.');
  for (const required of SIM_TEMPLATE_REQUIRED[key] || []) if (!vars.includes(required)) throw Error('قالب باید متغیر %' + required + '% را داشته باشد.');
  return true;
}
