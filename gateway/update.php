<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';headersCommon();requireTls();
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
ini_set('session.use_strict_mode','1');session_start();
if(!isset($_SESSION['login_at'],$_SESSION['last_activity'])||time()-(int)$_SESSION['login_at']>=43200||time()-(int)$_SESSION['last_activity']>=1800){header('Location: index.php',true,303);exit;}
$_SESSION['last_activity']=time();$_SESSION['csrf']??=bin2hex(random_bytes(32));
const UPDATE_MANIFEST_URL='https://raw.githubusercontent.com/hazhanhasani/solidlayer-sms/main/gateway/manifest.json';
const UPDATE_RAW_PREFIX='https://raw.githubusercontent.com/hazhanhasani/solidlayer-sms/main/gateway/';
const UPDATE_FILES=['app.php','api.php','bootstrap.php','cron.php','style.css','update.php'];
function upd_h(string $v):string{return htmlspecialchars($v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function upd_fetch(string $url,int $max=1048576):string{
 if(!str_starts_with($url,'https://raw.githubusercontent.com/hazhanhasani/solidlayer-sms/'))throw new RuntimeException('آدرس به‌روزرسانی مجاز نیست.');
 if(function_exists('curl_init')){$ch=curl_init($url);curl_setopt_array($ch,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>8,CURLOPT_TIMEOUT=>20,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_USERAGENT=>'SolidLayer-SIM-Updater/1.0.5',CURLOPT_HTTPHEADER=>['Accept: text/plain, application/json']]);$body=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);$err=curl_error($ch);curl_close($ch);if(!is_string($body)||$status!==200)throw new RuntimeException('دریافت از GitHub ناموفق بود (HTTP '.$status.'). '.substr($err,0,120));}
 else{$ctx=stream_context_create(['http'=>['timeout'=>20,'follow_location'=>0,'ignore_errors'=>true,'header'=>"User-Agent: SolidLayer-SIM-Updater/1.0.5\r\nAccept: text/plain, application/json\r\n"],'ssl'=>['verify_peer'=>true,'verify_peer_name'=>true]]);$body=@file_get_contents($url,false,$ctx);$headers=$http_response_header??[];$status=0;foreach($headers as $h)if(preg_match('/^HTTP\/\S+\s+(\d+)/',$h,$m))$status=(int)$m[1];if(!is_string($body)||$status!==200)throw new RuntimeException('اتصال HTTPS به GitHub برقرار نشد؛ cURL را در PHP فعال کنید.');}
 if(strlen($body)>$max)throw new RuntimeException('حجم فایل بیش از حد مجاز است.');return $body;
}
function upd_manifest():array{
 $m=json_decode(upd_fetch(UPDATE_MANIFEST_URL,65536),true,16,JSON_THROW_ON_ERROR);
 if(!is_array($m)||($m['product']??'')!=='SolidLayer SIM Gateway'||!is_string($m['version']??null)||!preg_match('/^\d+\.\d+\.\d+$/',$m['version'])||!is_array($m['files']??null))throw new RuntimeException('Manifest گیت‌هاب معتبر نیست.');
 $core=['app.php','api.php','bootstrap.php','style.css','update.php'];$full=['app.php','api.php','bootstrap.php','cron.php','style.css','update.php'];$actual=array_keys($m['files']);sort($actual);sort($core);sort($full);if($actual!==$core&&$actual!==$full)throw new RuntimeException('ساختار Manifest با هیچ‌یک از نسخه‌های پشتیبانی‌شده سازگار نیست.');
 foreach($actual as $name)if(!is_string($m['files'][$name]??null)||!preg_match('/^[a-f0-9]{64}$/D',$m['files'][$name]))throw new RuntimeException('Checksum فایل '.$name.' معتبر نیست.');
 if(version_compare(PHP_VERSION,(string)($m['min_php']??'8.1.0'),'<'))throw new RuntimeException('نسخه PHP هاست کافی نیست.');return $m;
}
function upd_write_atomic(string $target,string $data):void{$tmp=$target.'.tmp-'.bin2hex(random_bytes(6));$n=file_put_contents($tmp,$data,LOCK_EX);if($n===false||$n!==strlen($data)){@unlink($tmp);throw new RuntimeException('نوشتن فایل ناموفق بود.');}$perms=@fileperms($target);if($perms!==false)@chmod($tmp,$perms&0777);if(!rename($tmp,$target)){@unlink($tmp);throw new RuntimeException('جایگزینی فایل ناموفق بود.');}}
function upd_apply(PDO $db,array $m):void{
 $targets=['app.php'=>__DIR__.'/app.php','api.php'=>__DIR__.'/api.php','bootstrap.php'=>__DIR__.'/bootstrap.php','cron.php'=>__DIR__.'/cron.php','style.css'=>__DIR__.'/style.css','update.php'=>__DIR__.'/update.php'];
 $backup=__DIR__.'/private/backups/'.date('Ymd-His').'-'.bin2hex(random_bytes(3));if(!is_dir($backup)&&!mkdir($backup,0700,true))throw new RuntimeException('ساخت نسخه پشتیبان ناموفق بود.');@chmod($backup,0700);
 $old=[];$new=[];$versionFile=__DIR__.'/private/version.json';$oldVersion=is_file($versionFile)?(string)file_get_contents($versionFile):json_encode(['version'=>app_version()]);
 $files=array_keys($m['files']);foreach($files as $name){$target=$targets[$name];if(!is_writable(dirname($target)))throw new RuntimeException('دسترسی پوشه کافی نیست: '.$name);if(!is_file($target)&&$name==='cron.php'){$old[$name]=null;continue;}if(!is_file($target)||!is_readable($target))throw new RuntimeException('دسترسی فایل کافی نیست: '.$name);$old[$name]=(string)file_get_contents($target);}
 foreach($files as $name){$content=upd_fetch(UPDATE_RAW_PREFIX.$name,1048576);if(!hash_equals((string)$m['files'][$name],hash('sha256',$content)))throw new RuntimeException('Checksum فایل '.$name.' مطابقت ندارد.');$new[$name]=$content;}
 foreach($old as $name=>$content){if($content===null)continue;if(file_put_contents($backup.'/'.$name,$content,LOCK_EX)===false)throw new RuntimeException('تهیه نسخه پشتیبان ناموفق بود.');@chmod($backup.'/'.$name,0600);}
 $changed=[];try{foreach($new as $name=>$content){upd_write_atomic($targets[$name],$content);$changed[]=$name;}upd_write_atomic($versionFile,json_encode(['version'=>$m['version'],'updated_at'=>time(),'source'=>'github-main'],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));$db->exec("CREATE TABLE IF NOT EXISTS sl_update_history (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, version VARCHAR(32) NOT NULL, applied_at BIGINT NOT NULL, result VARCHAR(20) NOT NULL, detail VARCHAR(255) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");$q=$db->prepare('INSERT INTO sl_update_history(version,applied_at,result,detail) VALUES(?,?,?,?)');$q->execute([$m['version'],time(),'success','GitHub main branch']);}
 catch(Throwable $e){foreach(array_reverse($changed) as $name){if(array_key_exists($name,$old)&&$old[$name]===null){@unlink($targets[$name]);continue;}$f=$backup.'/'.$name;if(is_file($f))@copy($f,$targets[$name]);}@file_put_contents($versionFile,$oldVersion,LOCK_EX);throw $e;}
 $dirs=glob(__DIR__.'/private/backups/*',GLOB_ONLYDIR)?:[];rsort($dirs);foreach(array_slice($dirs,5) as $dir){foreach(glob($dir.'/*')?:[] as $f)@unlink($f);@rmdir($dir);}
}
function upd_page(string $title,string $body):never{echo '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'.upd_h($title).' | SolidLayer</title><link rel="stylesheet" href="style.css"></head><body><main><header><div class="logo">S</div><div><h1>SolidLayer <span>SMS Gateway</span></h1><p>مدیریت نسخه و به‌روزرسانی</p></div></header>'.$body.'<footer>SolidLayer · '.upd_h(app_version()).'</footer></main></body></html>';exit;}
$error='';$message='';$manifest=null;
try{if(($_SERVER['REQUEST_METHOD']??'GET')==='POST'){if(!hash_equals((string)$_SESSION['csrf'],(string)($_POST['csrf']??'')))throw new RuntimeException('فرم منقضی یا نامعتبر است.');$action=(string)($_POST['action']??'');if($action==='apply'){$manifest=upd_manifest();if(version_compare($manifest['version'],app_version(),'<=') )throw new RuntimeException('نسخه جدیدتری در GitHub وجود ندارد.');upd_apply(db(),$manifest);$message='به‌روزرسانی با موفقیت نصب شد؛ نسخه پشتیبان نگهداری شده است.';}elseif($action!=='check')throw new RuntimeException('درخواست نامعتبر است.');}if($manifest===null)$manifest=upd_manifest();}
catch(Throwable $e){$error=$e instanceof PDOException?'ثبت تاریخچه به‌روزرسانی در دیتابیس ناموفق بود.':$e->getMessage();}
$current=app_version();$latest=is_array($manifest)?(string)$manifest['version']:'';$hasUpdate=$latest!==''&&version_compare($latest,$current,'>');
$csrf='<input type="hidden" name="csrf" value="'.upd_h((string)$_SESSION['csrf']).'">';$body='<nav><a href="index.php">بازگشت به داشبورد</a></nav>';
if($error!=='')$body.='<div class="notice">'.upd_h($error).'</div>';if($message!=='')$body.='<div class="notice">'.upd_h($message).'</div>';
$body.='<section class="card"><h2>وضعیت نسخه</h2><div class="metrics"><div class="metric"><small>نسخه نصب‌شده</small><strong>'.upd_h($current).'</strong></div><div class="metric"><small>آخرین نسخه GitHub</small><strong>'.upd_h($latest!==''?$latest:'نامشخص').'</strong></div></div>';
if($manifest!==null)$body.='<p>'.upd_h((string)($manifest['release_notes']??'نسخه پایدار از مخزن رسمی SolidLayer دریافت می‌شود.')).'</p>';
if($hasUpdate)$body.='<div class="notice">نسخه جدید آماده نصب است. قبل از اعمال، فایل‌های فعلی پشتیبان‌گیری می‌شوند.</div><form method="post">'.$csrf.'<input type="hidden" name="action" value="apply"><button type="submit">دانلود و نصب نسخه '.upd_h($latest).'</button></form>';
elseif($manifest!==null)$body.='<div class="notice">پنل شما به‌روز است.</div>';
$body.='<form method="post" style="margin-top:12px">'.$csrf.'<input type="hidden" name="action" value="check"><button type="submit">بررسی دوباره GitHub</button></form></section><section class="card"><h2>به‌روزرسانی خودکار نسخه</h2><p>با بازکردن این صفحه، نسخه جدید از شاخه main بررسی می‌شود. فایل‌ها با SHA-256 کنترل و پیش از جایگزینی پشتیبان‌گیری می‌شوند. تنظیمات دیتابیس، کلیدهای API، صف و سوابق پیامک بازنویسی نمی‌شوند.</p><p class="hint">مخزن hazhanhasani/solidlayer-sms · شاخه main · نیازمند دسترسی خروجی HTTPS به raw.githubusercontent.com</p></section>';
upd_page('به‌روزرسانی',$body);
