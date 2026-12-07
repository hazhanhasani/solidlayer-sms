# SolidLayer SMS Gateway Android

سورس اپلیکیشن در فایل \`source.tar.gz\` قرار دارد. برای استخراج و ساخت:
1. JDK 17 و Android SDK Platform 35 را نصب کنید.
2. از ریشه ریپو اجرا کنید: \`mkdir -p android/project && tar -xzf android/source.tar.gz -C android/project\`
3. پچ پایداری سرویس را اجرا کنید: \`python android/apply-background-persistence.py android/project\`
4. از پوشه \`android/project\` دستور \`../gradlew :app:assembleDebug\` را اجرا کنید.

## اتصال به پنل
در cPanel یک کلید مستقل با نقش «گوشی اندروید» بسازید. در اپ، نشانی HTTPS کامل \`api.php\` و کلید ۶۴ کاراکتری را وارد کنید. سرویس را فعال و مجوز SMS و اعلان را بدهید. گوشی باید روشن و آنلاین باشد و سیم‌کارت پیش‌فرض پیامک Android برای ارسال استفاده می‌شود.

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
