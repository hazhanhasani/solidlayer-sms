#!/usr/bin/env python3
"""Apply the persistent-background-service fix to the extracted Android source tree."""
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
            raise SystemExit(f"Expected one match in {path}, found {count}: {old[:90]!r}")
        text = text.replace(old, new, 1)
    target.write_text(text, encoding="utf-8")

patch("app/src/main/AndroidManifest.xml", [
    (
        '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
        '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n'
        '    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />\n'
        '    <uses-permission android:name="android.permission.WAKE_LOCK" />\n'
        '    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />\n'
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />\\n'
        '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_REMOTE_MESSAGING" />'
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
        'static volatile boolean running=false;private ScheduledExecutorService executor;private String base,token;private PowerManager.WakeLock wakeLock;'
    ),
    (
        'onStartCommand(Intent i,int flags,int startId){if(running)return START_NOT_STICKY;',
        'onStartCommand(Intent i,int flags,int startId){if(running)return START_STICKY;'
    ),
    (
        'if(Build.VERSION.SDK_INT>=34)startForeground(1,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);else startForeground(1,n);',
        'if(Build.VERSION.SDK_INT>=34)startForeground(1,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);else startForeground(1,n);'
    ),
    (
        'running=true;executor=Executors.newSingleThreadScheduledExecutor();executor.scheduleWithFixedDelay(this::tick,0,12,TimeUnit.SECONDS);return START_NOT_STICKY;',
        'try{PowerManager pm=getSystemService(PowerManager.class);wakeLock=pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"SolidLayerSms:Gateway");wakeLock.setReferenceCounted(false);wakeLock.acquire();}catch(Exception ignored){}\n'
        '  running=true;executor=Executors.newSingleThreadScheduledExecutor();executor.scheduleWithFixedDelay(this::tick,0,12,TimeUnit.SECONDS);return START_STICKY;'
    ),
    (
        'onDestroy(){running=false;if(executor!=null)executor.shutdownNow();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}',
        'onDestroy(){running=false;if(executor!=null)executor.shutdownNow();if(wakeLock!=null&&wakeLock.isHeld())try{wakeLock.release();}catch(Exception ignored){}stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}'
    ),
])

patch("app/src/main/java/ir/solidlayer/smsgateway/MainActivity.java", [
    (
        'import android.os.Build;',
        'import android.os.Build;\nimport android.os.PowerManager;'
    ),
    (
        '            stopService(new Intent(this, GatewayService.class));\n            status.setText("توقف درخواست شد؛ پیام‌های ارسال‌شده قابل بازگردانی نیستند.");',
        '            getSharedPreferences("settings", MODE_PRIVATE).edit().putBoolean("auto_start", false).apply();\n'
        '            stopService(new Intent(this, GatewayService.class));\n'
        '            status.setText("سرویس متوقف شد و پس از راه‌اندازی مجدد گوشی خودکار فعال نمی‌شود.");'
    ),
    (
        '            startForegroundService(new Intent(this, GatewayService.class));\n            status.setText("سرویس در حال شروع است؛ اعلان را بررسی کنید.");',
        '            getSharedPreferences("settings", MODE_PRIVATE).edit().putBoolean("auto_start", true).apply();\n'
        '            startForegroundService(new Intent(this, GatewayService.class));\n'
        '            status.setText("سرویس در حال شروع است؛ اعلان دائمی را بررسی کنید.");\n'
        '            requestBatteryExemption();'
    ),
    (
        '    @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) { super.onRequestPermissionsResult(r, p, g); if (r == REQUEST_PERMISSIONS) launch(); }',
        '    private void requestBatteryExemption() {\n'
        '        if (Build.VERSION.SDK_INT < 23) return;\n'
        '        try {\n'
        '            PowerManager pm = getSystemService(PowerManager.class);\n'
        '            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {\n'
        '                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));\n'
        '                startActivity(intent);\n'
        '            }\n'
        '        } catch (Exception ignored) { }\n'
        '    }\n'
        '\n'
        '    @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) { super.onRequestPermissionsResult(r, p, g); if (r == REQUEST_PERMISSIONS) launch(); }'
    ),
    (
        'help.setText("برای تغییر سیم‌کارت، سیم‌کارت پیش‌فرض پیامک را در تنظیمات Android انتخاب کنید. سرویس با اعلان دائمی فعال می‌ماند؛ محدودیت باتری ممکن است اجرای پس‌زمینه را متوقف کند. به‌روزرسانی پس از تأیید شما توسط نصب‌کننده رسمی Android نصب می‌شود.");',
        'help.setText("برای راه‌اندازی اولیه، یک‌بار سرویس را فعال کنید و مجوز SMS و اعلان را بدهید. پس از آن سرویس با اعلان دائمی فعال می‌ماند و بعد از Restart یا روشن‌شدن دوباره گوشی، خودکار شروع می‌شود. برای پایداری بیشتر، محدودیت باتری را روی Unrestricted/No restrictions بگذارید و در Xiaomi/Huawei/Oppo گزینه Autostart را فعال کنید. برنامه را Force stop نکنید؛ Android پس از Force stop عمداً شروع خودکار را مسدود می‌کند. نصب نسخه جدید همچنان نیازمند تأیید نصب‌کننده Android است.");'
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

        try {
            Intent service = new Intent(context, GatewayService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(service);
            else context.startService(service);
        } catch (RuntimeException ignored) {
            // Android/OEM background-start restrictions may require the user to open the app.
        }
    }
}
'''
boot_path = root / "app/src/main/java/ir/solidlayer/smsgateway/BootReceiver.java"
boot_path.parent.mkdir(parents=True, exist_ok=True)
boot_path.write_text(boot_receiver, encoding="utf-8")
print("Background persistence patch applied.")
