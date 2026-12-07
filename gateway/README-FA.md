# پنل SolidLayer SIM Gateway — نسخه 1.0.2

پنل مستقل PHP/MySQL برای نصب روی cPanel و اتصال گوشی Android به‌عنوان SMS Gateway.

## نصب سریع
1. در cPanel از MySQL Database Wizard یک دیتابیس و کاربر بسازید و ALL PRIVILEGES بدهید.
2. ZIP نصب را در Document Root استخراج کنید.
3. HTTPS را فعال و صفحه اصلی را باز کنید؛ installer.php اجرا می‌شود.
4. اطلاعات MySQL و رمز مدیر را وارد کنید. جداول خودکار ساخته می‌شوند.
5. در داشبورد یک کلید مستقل Device برای هر گوشی و یک کلید Worker بسازید.

## API و Worker
در Cloudflare Worker این دو Secret را ثبت کنید:
- SIM_GATEWAY_URL: نشانی HTTPS کامل api.php
- SIM_GATEWAY_KEY: کلید نقش Worker

سپس provider را روی «سیم‌کارت شخصی — cPanel» قرار دهید. ارائه‌دهندگان قبلی Worker حفظ شده‌اند.

## به‌روزرسانی
صفحه update.php در هر بار بازشدن Manifest شاخه main را بررسی می‌کند. در صورت وجود نسخه جدید، فایل‌ها را با SHA-256 کنترل، پیش از نصب پشتیبان‌گیری و سپس جایگزین می‌کند. دیتابیس، کلیدها و صف پیامک‌ها دست‌نخورده می‌مانند.

PHP 8.1+، PDO MySQL و HTTPS لازم است. برای ارسال، گوشی باید روشن، آنلاین و سرویس اپ فعال باشد.
