# SolidLayer SMS Gateway

درگاه پیامک سیم‌کارتی با سه جزء:
- \`gateway/\`: پنل PHP/MySQL برای cPanel، صف پیامک، API و updater از GitHub main.
- \`android/source.tar.gz\`: سورس اپلیکیشن Android؛ بررسی نسخه، دانلود APK و نصب با تأیید کاربر.
- \`worker.js\` و \`sim-gateway.mjs\`: اتصال Cloudflare Worker به API پنل؛ providerهای قبلی حفظ شده‌اند.

## نصب پنل
1. در cPanel دیتابیس MySQL و کاربر با ALL PRIVILEGES بسازید.
2. ZIP پنل را در Document Root استخراج کنید و HTTPS را فعال کنید.
3. صفحه اصلی را باز کنید؛ installer.php جداول و حساب مدیر را می‌سازد.
4. در داشبورد یک کلید Device برای هر گوشی و یک کلید Worker بسازید.

## اتصال Cloudflare Worker
دو Secret تعریف کنید:
- \`SIM_GATEWAY_URL\`: نشانی HTTPS کامل api.php
- \`SIM_GATEWAY_KEY\`: کلید مستقل نقش Worker

## Android
سورس در \`android/source.tar.gz\` است. کلید امضای خصوصی در ریپو نیست. چهار Repository Secret در \`android/README-FA.md\` توضیح داده شده‌اند. بعد از ثبت Secretها، Tag با قالب \`android-vMAJOR.MINOR.PATCH\` بسازید تا GitHub Actions APK را با کلید ثابت امضا کند، Release بسازد و Manifest شاخه main را به‌روزرسانی کند.

## امنیت
از HTTPS، کلیدهای مستقل و محدودیت ارسال استفاده کنید. کلید خصوصی امضای Android و رمزهای دیتابیس/API را در سورس عمومی Commit نکنید. فقط پیامک خدماتی مجاز ارسال کنید.
