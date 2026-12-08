# SolidLayer SMS Gateway Android

سورس اپلیکیشن در فایل \`source.tar.gz\` قرار دارد. برای استخراج و ساخت:
1. JDK 17 و Android SDK Platform 35 را نصب کنید.
2. از ریشه ریپو اجرا کنید: \`mkdir -p android/project && tar -xzf android/source.tar.gz -C android/project\`
3. پچ پایداری سرویس را اجرا کنید: \`python android/apply-background-persistence.py android/project\`
4. از پوشه \`android/project\` دستور \`../gradlew :app:assembleDebug\` را اجرا کنید.

## اتصال به پنل
در cPanel یک کلید مستقل با نقش «گوشی اندروید» بسازید. در اپ، نشانی HTTPS کامل `api.php` و کلید ۶۴ کاراکتری را فقط یک‌بار ثبت کنید و مجوز SMS و اعلان را بدهید. پس از ثبت تنظیمات، سرویس Foreground با اعلان دائمی و `START_STICKY` خودکار اجرا می‌شود؛ بستن صفحه یا حذف برنامه از فهرست Recent نباید آن را متوقف کند. بعد از Restart یا روشن‌شدن دوباره گوشی، `BootReceiver` سرویس را خودکار شروع می‌کند و پس از به‌روزرسانی اپ نیز اتصال دوباره فعال می‌شود. وضعیت اپ از heartbeat واقعی سرویس خوانده می‌شود، نه متغیر موقت Activity. برای پایداری بیشتر، درخواست معافیت Battery Optimization را تأیید کنید و در گوشی‌های Xiaomi/Huawei/Oppo گزینه Autostart و No restrictions را فعال کنید. گوشی باید روشن و آنلاین باشد و سیم‌کارت پیش‌فرض پیامک Android برای ارسال استفاده می‌شود. Android عمداً پس از Force stop دستی از تنظیمات سیستم، لغو مجوز SMS یا غیرفعال‌کردن برنامه، شروع خودکار را مسدود می‌کند؛ هیچ اپ عادی نمی‌تواند این محدودیت امنیتی را دور بزند.

## به‌روزرسانی درون‌برنامه‌ای
اپ هنگام بازشدن و با دکمه بررسی، Manifest شاخه \`main\` را می‌خواند. APK را از GitHub Releases دانلود کرده، SHA-256 و گواهی امضای ثابت را بررسی می‌کند و سپس نصب‌کننده رسمی Android را باز می‌کند. نصب بی‌صدای APK برای اپ معمولی مجاز نیست؛ تأیید نهایی هر نسخه با کاربر است.

## امضای ثابت
کلید انتشار خصوصی در ریپو ذخیره نمی‌شود. چهار Repository Secret زیر را تنظیم کنید:
- \`ANDROID_KEYSTORE_BASE64\`
- \`ANDROID_KEYSTORE_PASSWORD\`
- \`ANDROID_KEY_ALIAS\`
- \`ANDROID_KEY_PASSWORD\`

برای ثبت با GitHub CLI از \`scripts/configure-signing-secrets.ps1\` استفاده کنید. فایل JKS را امن و آفلاین پشتیبان‌گیری کنید و در تمام انتشارها همان کلید را نگه دارید.

برای انتشار نسخه، Tag با قالب \`android-vMAJOR.MINOR.PATCH\` روی شاخه main بسازید و Push کنید. Workflow APK امضاشده را منتشر و Manifest را در main به‌روزرسانی می‌کند.
