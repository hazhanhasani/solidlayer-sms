<?php
declare(strict_types=1);
$privateDir=__DIR__.'/private';$configPath=$privateDir.'/config.php';
if(is_file($configPath)){header('Location: index.php',true,303);exit;}
if(!is_dir($privateDir))@mkdir($privateDir,0700,true);@chmod($privateDir,0700);
if(!is_file($privateDir.'/.htaccess'))@file_put_contents($privateDir.'/.htaccess',"Options -Indexes\nRequire all denied\n");
if(!is_file($privateDir.'/index.php'))@file_put_contents($privateDir.'/index.php',"<?php http_response_code(404); exit;\n");
function ih(string $s):string{return htmlspecialchars($s,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function ipage(string $body):never{echo '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>نصب SolidLayer SMS</title><link rel="stylesheet" href="style.css"></head><body><main><header><div class="logo">S</div><div><h1>SolidLayer <span>SMS Gateway</span></h1><p>نصب سریع cPanel</p></div></header>'.$body.'<footer>SolidLayer · Quick Installer</footer></main></body></html>';exit;}
function schema(PDO $p):void{
 $q=[
 "CREATE TABLE IF NOT EXISTS sl_settings (id TINYINT PRIMARY KEY,admin_hash VARCHAR(255) NULL,enabled TINYINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_keys (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,role ENUM('worker','device') NOT NULL,label VARCHAR(100) NOT NULL,token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,enabled TINYINT NOT NULL DEFAULT 1,created BIGINT NOT NULL,last_seen BIGINT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_jobs (id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,source_id BIGINT UNSIGNED NULL,device_id BIGINT UNSIGNED NULL,mobile CHAR(11) CHARACTER SET ascii NOT NULL,message TEXT NULL,payload_hash CHAR(64) CHARACTER SET ascii NOT NULL,is_test TINYINT(1) NOT NULL DEFAULT 0,status ENUM('queued','claimed','sent','delivered','failed','uncertain','expired','cancelled') NOT NULL,created BIGINT NOT NULL,expires BIGINT NOT NULL,updated BIGINT NOT NULL,claimed_until BIGINT NULL,INDEX queue_status(status,created),INDEX device_status(device_id,status),INDEX source_created(source_id,created),INDEX mobile_created(mobile,created)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_blocklist (mobile CHAR(11) CHARACTER SET ascii PRIMARY KEY,created BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_login_attempts (ip_hash CHAR(64) CHARACTER SET ascii PRIMARY KEY,window_start BIGINT NOT NULL,attempts INT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_rate_limits (id TINYINT PRIMARY KEY,daily_limit INT UNSIGNED NOT NULL,minute_limit INT UNSIGNED NOT NULL,recipient_hour_limit INT UNSIGNED NOT NULL,test_daily_limit INT UNSIGNED NOT NULL,test_minute_limit INT UNSIGNED NOT NULL,test_recipient_hour_limit INT UNSIGNED NOT NULL,updated BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_update_history (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,version VARCHAR(32) NOT NULL,applied_at BIGINT NOT NULL,result VARCHAR(20) NOT NULL,detail VARCHAR(255) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
 "CREATE TABLE IF NOT EXISTS sl_contacts (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,name VARCHAR(120) NOT NULL,mobile CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,group_name VARCHAR(80) NOT NULL DEFAULT '',notes VARCHAR(500) NOT NULL DEFAULT '',consent TINYINT(1) NOT NULL DEFAULT 0,created BIGINT NOT NULL,updated BIGINT NOT NULL,UNIQUE KEY uniq_contact_mobile (mobile),INDEX contacts_group_name (group_name),INDEX contacts_name (name)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
 ];foreach($q as $sql)$p->exec($sql);$p->exec('INSERT IGNORE INTO sl_settings(id,enabled) VALUES(1,0)');$p->exec('INSERT IGNORE INTO sl_rate_limits(id,daily_limit,minute_limit,recipient_hour_limit,test_daily_limit,test_minute_limit,test_recipient_hour_limit,updated) VALUES(1,100,5,3,50,5,20,UNIX_TIMESTAMP())');
}
$https=in_array(strtolower((string)($_SERVER['HTTPS']??'')),['on','1'],true);
if(session_status()!==PHP_SESSION_ACTIVE){session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Strict']);ini_set('session.use_strict_mode','1');session_start();}
$_SESSION['csrf']??=bin2hex(random_bytes(32));
$checks=['PHP 8.1 یا بالاتر'=>PHP_VERSION_ID>=80100,'PDO و PDO MySQL'=>extension_loaded('pdo')&&extension_loaded('pdo_mysql'),'HTTPS فعال'=>$https,'پوشه private قابل نوشتن'=>is_dir($privateDir)&&is_writable($privateDir)];
$error='';
if(($_SERVER['REQUEST_METHOD']??'GET')==='POST')try{
 if(!$https)throw new RuntimeException('ابتدا SSL/HTTPS را فعال کنید.');
 if(!hash_equals((string)$_SESSION['csrf'],(string)($_POST['csrf']??'')))throw new RuntimeException('فرم منقضی شده است؛ صفحه را تازه کنید.');
 foreach($checks as $label=>$ok)if(!$ok)throw new RuntimeException('پیش‌نیاز برقرار نیست: '.$label);
 $host=trim((string)($_POST['db_host']??'localhost'));$name=trim((string)($_POST['db_name']??''));$user=trim((string)($_POST['db_user']??''));$pass=(string)($_POST['db_password']??'');$admin=(string)($_POST['admin_password']??'');$confirm=(string)($_POST['admin_password_confirm']??'');
 if($host===''||strlen($host)>255||preg_match('/[;\s]/',$host))throw new RuntimeException('MySQL Host نامعتبر است.');
 if(!preg_match('/^[a-zA-Z0-9_]+$/',$name)||!preg_match('/^[a-zA-Z0-9_]+$/',$user))throw new RuntimeException('نام دیتابیس یا کاربر cPanel نامعتبر است.');
 if(strlen($admin)<12||strlen($admin)>128||!hash_equals($admin,$confirm))throw new RuntimeException('رمز مدیر باید حداقل ۱۲ کاراکتر باشد و تکرار آن یکسان باشد.');
 $pdo=new PDO('mysql:host='.$host.';dbname='.$name.';charset=utf8mb4',$user,$pass,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_TIMEOUT=>8]);
 schema($pdo);$old=$pdo->query('SELECT admin_hash FROM sl_settings WHERE id=1')->fetch();if(!$old||!empty($old['admin_hash']))throw new RuntimeException('این دیتابیس قبلاً نصب شده است؛ دیتابیس خالی اختصاصی انتخاب کنید.');
 $cfg=['db_host'=>$host,'db_name'=>$name,'db_user'=>$user,'db_password'=>$pass,'setup_secret'=>bin2hex(random_bytes(32)),'daily_limit'=>100,'minute_limit'=>5,'recipient_hour_limit'=>3,'queue_ttl'=>900,'claim_ttl'=>180];
 $tmp=$configPath.'.tmp-'.bin2hex(random_bytes(5));if(file_put_contents($tmp,"<?php\ndeclare(strict_types=1);\nreturn ".var_export($cfg,true).";\n",LOCK_EX)===false)throw new RuntimeException('ذخیره تنظیمات خصوصی ناموفق بود.');@chmod($tmp,0600);if(!rename($tmp,$configPath)){@unlink($tmp);throw new RuntimeException('انتقال فایل تنظیمات ناموفق بود.');}@chmod($configPath,0600);
 try{$st=$pdo->prepare('UPDATE sl_settings SET admin_hash=? WHERE id=1');$st->execute([password_hash($admin,PASSWORD_DEFAULT)]);file_put_contents($privateDir.'/version.json',json_encode(['version'=>'1.0.9','installed_at'=>time()],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),LOCK_EX);@chmod($privateDir.'/version.json',0600);file_put_contents($privateDir.'/install.lock',date(DATE_ATOM),LOCK_EX);@chmod($privateDir.'/install.lock',0600);}catch(Throwable $e){@unlink($configPath);throw $e;}
 session_regenerate_id(true);header('Location: index.php?installed=1',true,303);exit;
}catch(Throwable $e){$error=$e instanceof PDOException?'اتصال یا ساخت دیتابیس ناموفق بود؛ نام کامل دیتابیس، کاربر، رمز و ALL PRIVILEGES را بررسی کنید. '.$e->getMessage():$e->getMessage();}
$checksHtml='';foreach($checks as $label=>$ok)$checksHtml.='<div class="checkline"><span>'.ih($label).'</span><b>'.($ok?'آماده':'نیاز به اصلاح').'</b></div>';
$err=$error!==''?'<div class="notice">'.ih($error).'</div>':'';
$form='<section class="card"><h2>اتصال دیتابیس و ساخت مدیر</h2><p>ابتدا در cPanel از MySQL Database Wizard یک دیتابیس و کاربر بسازید و ALL PRIVILEGES بدهید. این نصب‌کننده جداول را خودکار ایجاد می‌کند.</p><form method="post"><input type="hidden" name="csrf" value="'.ih((string)$_SESSION['csrf']).'"><label>MySQL Host<input name="db_host" value="localhost" required></label><label>نام کامل دیتابیس<input name="db_name" required></label><label>کاربر کامل دیتابیس<input name="db_user" required></label><label>رمز دیتابیس<input type="password" name="db_password" required></label><label>رمز مدیر (حداقل ۱۲ کاراکتر)<input type="password" name="admin_password" minlength="12" required></label><label>تکرار رمز مدیر<input type="password" name="admin_password_confirm" minlength="12" required></label><button type="submit">بررسی و نصب خودکار</button></form></section>';
ipage('<section class="card hero"><h2>راه‌اندازی SolidLayer SMS Gateway</h2><p>نصب سریع PHP + MySQL</p></section><section class="card"><h2>بررسی پیش‌نیازها</h2>'.$checksHtml.'</section>'.$err.$form);
