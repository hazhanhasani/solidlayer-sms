#!/usr/bin/env python3
"""Build-time Android persistence patch for SolidLayer SMS Gateway.

The APK source archive intentionally remains a clean upstream source snapshot.
This script applies the production lifecycle changes before every Android build.
"""
from pathlib import Path
import sys

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent / "project"

def patch(path: str, replacements: list[tuple[str, str]]) -> None:
    target = root / path
    if not target.is_file():
        raise SystemExit(f"Missing Android source file: {target}")
    text = target.read_text(encoding="utf-8")
    for old, new in replacements:
        count = text.count(old)
        if count != 1:
            raise SystemExit(f"Expected one match in {path}, found {count}: {old[:100]!r}")
        text = text.replace(old, new, 1)
    target.write_text(text, encoding="utf-8")

patch("app/src/main/AndroidManifest.xml", [
    (
        '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
        '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n'
        '    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />\n'
        '    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />'
    ),
    (
        '        <service android:name=".GatewayService" android:exported="false" android:foregroundServiceType="remoteMessaging" />',
        '        <service android:name=".GatewayService" android:exported="false" android:stopWithTask="false" android:foregroundServiceType="remoteMessaging" />\n'
        '        <receiver android:name=".BootReceiver" android:enabled="true" android:exported="false">\n'
        '            <intent-filter>\n'
        '                <action android:name="android.intent.action.BOOT_COMPLETED" />\n'
        '                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n'
        '            </intent-filter>\n'
        '        </receiver>'
    ),
])

patch("app/src/main/java/ir/solidlayer/smsgateway/GatewayService.java", [
    (
        'static volatile boolean running=false;private ScheduledExecutorService executor;private String base,token;',
        'static volatile boolean running=false;private ScheduledExecutorService executor;private String base,token;\n'
        ' private void markState(String state){getSharedPreferences("settings",0).edit().putBoolean("service_active",true).putLong("service_heartbeat",System.currentTimeMillis()).putString("service_status",state).apply();}\n'
        ' private void markStopped(String state){getSharedPreferences("settings",0).edit().putBoolean("service_active",false).putLong("service_heartbeat",System.currentTimeMillis()).putString("service_status",state).apply();}'
    ),
    (
        'onStartCommand(Intent i,int flags,int startId){if(running)return START_NOT_STICKY;',
        'onStartCommand(Intent i,int flags,int startId){if(running){markState("active");return START_STICKY;}'
    ),
    (
        'if(Build.VERSION.SDK_INT>=34)startForeground(1,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);else startForeground(1,n);',
        'if(Build.VERSION.SDK_INT>=34)startForeground(1,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);else startForeground(1,n);markState("starting");'
    ),
    (
        'throw new Exception();}catch(Exception e){stopSelf();return START_NOT_STICKY;}',
        'throw new Exception();}catch(Exception e){markStopped("configuration_error");stopSelf();return START_NOT_STICKY;}'
    ),
    (
        'running=true;executor=Executors.newSingleThreadScheduledExecutor();executor.scheduleWithFixedDelay(this::tick,0,12,TimeUnit.SECONDS);return START_NOT_STICKY;',
        'running=true;markState("active");executor=Executors.newSingleThreadScheduledExecutor();executor.scheduleWithFixedDelay(this::tick,0,12,TimeUnit.SECONDS);return START_STICKY;'
    ),
    (
        'onDestroy(){running=false;if(executor!=null)executor.shutdownNow();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}',
        'onDestroy(){running=false;if(executor!=null)executor.shutdownNow();markStopped("stopped");stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}'
    ),
    (
        'private void tick(){if(!running)return;try{',
        'private void tick(){if(!running)return;markState("checking");try{'
    ),
    (
        'JSONObject j=p.optJSONObject("job");if(j!=null)submit(j);}catch(Exception ignored){}}',
        'JSONObject j=p.optJSONObject("job");if(j!=null)submit(j);markState("active");}catch(Exception ignored){markState("retrying");}}'
    ),
])

patch("app/src/main/java/ir/solidlayer/smsgateway/MainActivity.java", [
    (
        'import android.os.Build;',
        'import android.os.Build;\nimport android.os.PowerManager;'
    ),
    (
        'desc.setText("درگاه پیامک سیم‌کارتی؛ دریافت درخواست از پنل cPanel و ارسال فقط پس از فعال‌سازی شما. هزینه پیامک مطابق تعرفه سیم‌کارت است.");',
        'desc.setText("درگاه پیامک سیم‌کارتی؛ پس از ثبت یک‌باره تنظیمات، سرویس در پس‌زمینه فعال می‌ماند و پس از راه‌اندازی مجدد گوشی خودکار اجرا می‌شود.");'
    ),
    (
        '            if (GatewayService.running) { toast("برای تغییر تنظیمات ابتدا سرویس را متوقف کنید."); return; }\n',
        ''
    ),
    (
        'if (!getSharedPreferences("settings", MODE_PRIVATE).edit().putString("url", u.toString()).putString("scope", scope).commit()) throw new Exception();',
        'if (!getSharedPreferences("settings", MODE_PRIVATE).edit().putString("url", u.toString()).putString("scope", scope).putBoolean("auto_start", true).commit()) throw new Exception();'
    ),
    (
        '        Button stop = new Button(this);\n        stop.setText("توقف دریافت پیام جدید");\n        l.addView(stop);\n        stop.setOnClickListener(v -> {\n            stopService(new Intent(this, GatewayService.class));\n            status.setText("توقف درخواست شد؛ پیام‌های ارسال‌شده قابل بازگردانی نیستند.");\n        });\n',
        ''
    ),
    (
        'status.setText(GatewayService.running ? "سرویس فعال است" : "سرویس متوقف است");',
        'status.setText(serviceStatusText());'
    ),
    (
        'help.setText("برای تغییر سیم‌کارت، سیم‌کارت پیش‌فرض پیامک را در تنظیمات Android انتخاب کنید. سرویس با اعلان دائمی فعال می‌ماند؛ محدودیت باتری ممکن است اجرای پس‌زمینه را متوقف کند. به‌روزرسانی پس از تأیید شما توسط نصب‌کننده رسمی Android نصب می‌شود.");',
        'help.setText("تنظیمات اتصال را فقط یک‌بار ذخیره کنید. پس از آن سرویس بدون نیاز به بازماندن صفحه برنامه فعال می‌ماند و بعد از Restart گوشی خودکار شروع می‌شود. اعلان دائمی را خاموش نکنید. برای پایداری بیشتر، محدودیت باتری را روی Unrestricted/No restrictions بگذارید و در گوشی‌های Xiaomi، Huawei و Oppo اجرای خودکار (Autostart) را مجاز کنید. Android پس از Force stop دستی، شروع خودکار را مسدود می‌کند.");'
    ),
    (
        '        checkForUpdate(true);',
        '        checkForUpdate(true);\n        autoStartIfConfigured();'
    ),
    (
        '    private void launch() {\n',
        '    private boolean hasSavedConnection() {\n'
        '        try {\n'
        '            String savedUrl = getSharedPreferences("settings", MODE_PRIVATE).getString("url", "");\n'
        '            String savedToken = Secrets.read(this);\n'
        '            URI u = new URI(savedUrl);\n'
        '            return "https".equalsIgnoreCase(u.getScheme()) && u.getHost() != null && u.getPath() != null && u.getPath().endsWith("/api.php") && savedToken != null && savedToken.matches("[a-f0-9]{64}");\n'
        '        } catch (Exception e) { return false; }\n'
        '    }\n'
        '\n'
        '    private boolean serviceHeartbeatFresh() {\n'
        '        android.content.SharedPreferences p = getSharedPreferences("settings", MODE_PRIVATE);\n'
        '        long last = p.getLong("service_heartbeat", 0L);\n'
        '        return p.getBoolean("service_active", false) && last > 0 && System.currentTimeMillis() - last < 45000L;\n'
        '    }\n'
        '\n'
        '    private String serviceStatusText() {\n'
        '        if (serviceHeartbeatFresh()) {\n'
        '            String state = getSharedPreferences("settings", MODE_PRIVATE).getString("service_status", "active");\n'
        '            return "سرویس پس‌زمینه فعال است" + ("retrying".equals(state) ? "؛ اتصال در حال تلاش مجدد است." : "؛ دریافت درخواست‌ها ادامه دارد.");\n'
        '        }\n'
        '        if (getSharedPreferences("settings", MODE_PRIVATE).getBoolean("auto_start", false)) return "سرویس در حال بازیابی خودکار است؛ وضعیت را دوباره بررسی می‌کنیم.";\n'
        '        return hasSavedConnection() ? "تنظیمات ذخیره شده؛ در حال فعال‌سازی سرویس…" : "برای شروع، نشانی پنل و کلید دستگاه را ثبت کنید.";\n'
        '    }\n'
        '\n'
        '    private void autoStartIfConfigured() {\n'
        '        if (!hasSavedConnection()) return;\n'
        '        getSharedPreferences("settings", MODE_PRIVATE).edit().putBoolean("auto_start", true).apply();\n'
        '        if (serviceHeartbeatFresh()) { status.setText(serviceStatusText()); return; }\n'
        '        ArrayList<String> missing = new ArrayList<>();\n'
        '        if (checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.SEND_SMS);\n'
        '        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.POST_NOTIFICATIONS);\n'
        '        if (!missing.isEmpty()) {\n'
        '            status.setText("برای فعال‌سازی خودکار، مجوز پیامک و اعلان را در تنظیمات برنامه تأیید کنید.");\n'
        '            android.content.SharedPreferences p = getSharedPreferences("settings", MODE_PRIVATE);\n'
        '            if (!p.getBoolean("runtime_permissions_prompted", false)) { p.edit().putBoolean("runtime_permissions_prompted", true).apply(); requestPermissions(missing.toArray(new String[0]), REQUEST_PERMISSIONS); }\n'
        '            return;\n'
        '        }\n'
        '        launch();\n'
        '    }\n'
        '\n'
        '    private void requestBatteryExemptionOnce() {\n'
        '        android.content.SharedPreferences p = getSharedPreferences("settings", MODE_PRIVATE);\n'
        '        if (p.getBoolean("battery_prompted", false) || Build.VERSION.SDK_INT < 23) return;\n'
        '        p.edit().putBoolean("battery_prompted", true).apply();\n'
        '        try {\n'
        '            PowerManager pm = getSystemService(PowerManager.class);\n'
        '            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {\n'
        '                Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));\n'
        '                startActivity(i);\n'
        '            }\n'
        '        } catch (Exception ignored) { }\n'
        '    }\n'
        '\n'
        '    @Override protected void onResume() {\n'
        '        super.onResume();\n'
        '        if (status != null) {\n'
        '            if (hasSavedConnection() && !serviceHeartbeatFresh()) autoStartIfConfigured();\n'
        '            else status.setText(serviceStatusText());\n'
        '        }\n'
        '    }\n'
        '\n'
        '    private void launch() {\n'
    ),
    (
        '            status.setText("سرویس در حال شروع است؛ اعلان را بررسی کنید.");',
        '            status.setText("سرویس در حال شروع است؛ اعلان دائمی ایجاد می‌شود.");\n            requestBatteryExemptionOnce();'
    ),
])

boot_receiver = '''package ir.solidlayer.smsgateway;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) return;

        SharedPreferences prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE);
        if (!prefs.getBoolean("auto_start", false)) return;
        if (context.checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) return;

        String url = prefs.getString("url", "");
        if (url == null || !url.startsWith("https://") || !url.endsWith("/api.php")) return;
        try {
            String token = Secrets.read(context);
            if (token == null || !token.matches("[a-f0-9]{64}")) return;
            Intent service = new Intent(context, GatewayService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(service);
            else context.startService(service);
        } catch (Exception ignored) {
            // Android/OEM background-start restrictions or unavailable keystore state may require one manual app launch.
        }
    }
}
'''
boot_path = root / "app/src/main/java/ir/solidlayer/smsgateway/BootReceiver.java"
boot_path.parent.mkdir(parents=True, exist_ok=True)
boot_path.write_text(boot_receiver, encoding="utf-8")
print("Always-on lifecycle patch applied.")
