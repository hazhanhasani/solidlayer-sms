<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php'; headersCommon();
function page(string $title,string $body): never {
 echo '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'.h($title).' | SolidLayer SMS</title><link rel="stylesheet" href="style.css"></head><body><main><header><div class="logo">S</div><div><h1>SolidLayer <span>SMS Gateway</span></h1><p>مرکز مدیریت پیامک سیم‌کارتی</p></div></header>'.$body.'<footer>SolidLayer · '.h(app_version()).'</footer></main></body></html>'; exit;
}
function csrfField(): string {return '<input type="hidden" name="csrf" value="'.h((string)$_SESSION['csrf']).'">';}
function formBox(string $action,string $fields,string $button,string $class=''): string {return '<form method="post" class="'.h($class).'">'.csrfField().'<input type="hidden" name="action" value="'.h($action).'">'.$fields.'<button type="submit">'.h($button).'</button></form>';}
function note(string $s): string {return '<div class="notice">'.h($s).'</div>';}

function detectCliPhp(): ?string {
 $version=PHP_MAJOR_VERSION.PHP_MINOR_VERSION;
 $candidates=[];
 if(defined('PHP_BINDIR'))$candidates[]=rtrim(PHP_BINDIR,'/').'/php';
 $candidates[]='/opt/cpanel/ea-php'.$version.'/root/usr/bin/php';
 foreach(glob('/opt/cpanel/ea-php*/root/usr/bin/php')?:[] as $candidate)$candidates[]=$candidate;
 $candidates[]='/usr/local/bin/php';
 $candidates[]='/usr/bin/php';
 foreach(array_unique($candidates) as $candidate){
  if(basename($candidate)!=='php'||!is_file($candidate)||!is_executable($candidate))continue;
  $real=realpath($candidate);return $real!==false?$real:$candidate;
 }
 return null;
}
function cronHeartbeat(): ?array {
 $path=__DIR__.'/private/cron.log';
 if(!is_file($path)||!is_readable($path))return null;
 $lines=@file($path,FILE_IGNORE_NEW_LINES|FILE_SKIP_EMPTY_LINES);
 if(!$lines)return null;
 $last=json_decode((string)end($lines),true);
 return is_array($last)?$last:null;
}

function apiErrorText(ApiError $e): string {if($e->getMessage()!=='rate_limit')return $e->getMessage();$scope=['minute'=>'سقف دقیقه‌ای','daily'=>'سقف روزانه','recipient_hour'=>'سقف هر شماره در ساعت'][$e->details['scope']??'']??'سقف ارسال';$bucket=($e->details['bucket']??'')==='test'?'آزمایشی':'پیامک‌های واقعی';$wait=max(1,(int)($e->details['retry_after']??60));return $scope.' پیامک‌های '.$bucket.' تکمیل شده است. حدود '.$wait.' ثانیه صبر کنید یا محدودیت را در بخش تنظیمات ارسال تغییر دهید.';}
function redirectHome(): never {header('Location: index.php',true,303);exit;}
function dtFa(mixed $v): string {return $v?(new DateTimeImmutable('@'.(int)$v))->setTimezone(new DateTimeZone('Asia/Tehran'))->format('Y/m/d H:i'):'—';}

function contactName(mixed $v): string {
 if(!is_string($v))fail(422,'نام مخاطب معتبر نیست.');
 $v=trim($v);if($v===''||!preg_match('//u',$v)||preg_match_all('/./us',$v)>120)fail(422,'نام مخاطب باید بین ۱ تا ۱۲۰ نویسه باشد.');return $v;
}
function contactGroup(mixed $v): string {
 if(!is_string($v))fail(422,'گروه مخاطب معتبر نیست.');$v=trim($v);if(!preg_match('//u',$v)||preg_match_all('/./us',$v)>80)fail(422,'نام گروه حداکثر ۸۰ نویسه است.');return $v;
}
function contactNotes(mixed $v): string {
 if(!is_string($v))fail(422,'توضیحات مخاطب معتبر نیست.');$v=trim($v);if(!preg_match('//u',$v)||preg_match_all('/./us',$v)>500)fail(422,'توضیحات حداکثر ۵۰۰ نویسه است.');return $v;
}
function contactConsent(mixed $v): int {
 return in_array(strtolower(trim((string)$v)),['1','yes','true','بله','دارد','رضایت','مجاز'],true)?1:0;
}
function contactCsvSafe(mixed $v): string {
 $v=(string)$v;return preg_match('/^[\s]*[=+\-@]/u',$v)?"'".$v:$v;
}
function redirectContacts(): never {header('Location: index.php?view=contacts',true,303);exit;}
function exportContacts(PDO $d): never {
 header('Content-Type: text/csv; charset=utf-8');
 header('Content-Disposition: attachment; filename="solidlayer-contacts-'.date('Ymd').'.csv"');
 $out=fopen('php://output','wb');if($out===false)fail(500,'خروجی مخاطبین ایجاد نشد.');
 fwrite($out,"\xEF\xBB\xBF");fputcsv($out,['name','mobile','group','notes','consent'],',','"','');
 foreach(sql($d,'SELECT name,mobile,group_name,notes,consent FROM sl_contacts ORDER BY name,id')->fetchAll() as $row){
  fputcsv($out,[contactCsvSafe($row['name']),contactCsvSafe($row['mobile']),contactCsvSafe($row['group_name']),contactCsvSafe($row['notes']),(int)$row['consent']],',','"','');
 }
 fclose($out);exit;
}
function importContacts(PDO $d,int $now): array {
 $file=$_FILES['contacts_csv']??null;
 if(!is_array($file)||($file['error']??UPLOAD_ERR_NO_FILE)!==UPLOAD_ERR_OK||!is_uploaded_file((string)($file['tmp_name']??'')))fail(422,'فایل CSV معتبر بارگذاری نشده است.');
 if((int)($file['size']??0)<1||(int)$file['size']>2097152)fail(413,'حجم فایل باید حداکثر ۲ مگابایت باشد.');
 $fh=fopen((string)$file['tmp_name'],'rb');if($fh===false)fail(422,'خواندن فایل CSV ناموفق بود.');
 $first=fgets($fh);if(!is_string($first)){fclose($fh);fail(422,'فایل CSV خالی است.');}
 $delimiter=str_contains($first,';')&&!str_contains($first,',')?';':',';
 rewind($fh);$headers=fgetcsv($fh,0,$delimiter,'"','');
 if(!is_array($headers)){fclose($fh);fail(422,'سربرگ CSV خوانده نشد.');}
 $headers[0]=preg_replace('/^\xEF\xBB\xBF/','',(string)$headers[0]);
 $map=[];foreach($headers as $idx=>$header){$key=strtolower(trim((string)$header));$map[$key]=$idx;}
 $find=static function(array $keys)use($map):?int{foreach($keys as $key)if(array_key_exists($key,$map))return (int)$map[$key];return null;};
 $nameCol=$find(['name','نام','نام مخاطب']);$mobileCol=$find(['mobile','phone','شماره','شماره موبایل','موبایل']);
 if($nameCol===null||$mobileCol===null){fclose($fh);fail(422,'ستون‌های name و mobile در سربرگ CSV الزامی هستند.');}
 $groupCol=$find(['group','group_name','گروه']);$notesCol=$find(['notes','note','توضیحات']);$consentCol=$find(['consent','رضایت','اجازه پیامک']);
 $imported=0;$skipped=0;$seen=0;
 while(($row=fgetcsv($fh,0,$delimiter,'"',''))!==false){
  if(count($row)===1&&trim((string)$row[0])==='')continue;
  if(++$seen>500){fclose($fh);fail(413,'در هر بار حداکثر ۵۰۰ مخاطب وارد کنید.');}
  try{
   $name=contactName($row[$nameCol]??'');$to=mobile((string)($row[$mobileCol]??''));$hasGroup=$groupCol!==null;$hasNotes=$notesCol!==null;$hasConsent=$consentCol!==null;$group=$hasGroup?contactGroup((string)($row[$groupCol]??'')):'';$notes=$hasNotes?contactNotes((string)($row[$notesCol]??'')):'';$consent=$hasConsent?contactConsent($row[$consentCol]??''):0;
   sql($d,'INSERT INTO sl_contacts(name,mobile,group_name,notes,consent,created,updated) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),group_name=IF(?,VALUES(group_name),group_name),notes=IF(?,VALUES(notes),notes),consent=IF(?,VALUES(consent),consent),updated=VALUES(updated)',[$name,$to,$group,$notes,$consent,$now,$now,$hasGroup?1:0,$hasNotes?1:0,$hasConsent?1:0]);
   $imported++;
  }catch(ApiError $e){$skipped++;}
 }
 fclose($fh);if($imported===0)fail(422,'هیچ ردیف معتبر برای ورود پیدا نشد.');
 return [$imported,$skipped];
}
function renderContacts(PDO $d,string $flash): never {
 $q=trim((string)($_GET['q']??''));if(!preg_match('//u',$q))$q='';if(preg_match('/^.{0,80}/us',$q,$qm))$q=$qm[0];
 $group=trim((string)($_GET['group']??''));$where=[];$params=[];
 if($q!==''){$where[]='(c.name LIKE ? OR c.mobile LIKE ?)';$params[]='%'.$q.'%';$params[]='%'.$q.'%';}
 if($group!==''){$where[]='c.group_name=?';$params[]=$group;}
 $whereSql=$where?' WHERE '.implode(' AND ',$where):'';
 $total=(int)sql($d,'SELECT COUNT(*) FROM sl_contacts c'.$whereSql,$params)->fetchColumn();
 $consented=(int)sql($d,'SELECT COUNT(*) FROM sl_contacts WHERE consent=1')->fetchColumn();
 $pageNo=max(1,min(10000,(int)($_GET['p']??1)));$offset=($pageNo-1)*50;
 $rows=sql($d,'SELECT c.*,IF(b.mobile IS NULL,0,1) AS blocked FROM sl_contacts c LEFT JOIN sl_blocklist b ON b.mobile=c.mobile'.$whereSql.' ORDER BY c.name,c.id LIMIT 51 OFFSET '.$offset,$params)->fetchAll();
 $groups=sql($d,"SELECT DISTINCT group_name FROM sl_contacts WHERE group_name<>'' ORDER BY group_name")->fetchAll();
 $editId=filter_var($_GET['edit']??null,FILTER_VALIDATE_INT);$editing=$editId&&$editId>0?sql($d,'SELECT * FROM sl_contacts WHERE id=?',[$editId])->fetch():null;
 $name=h($editing['name']??'');$mobileValue=h($editing['mobile']??'');$groupValue=h($editing['group_name']??'');$notesValue=h($editing['notes']??'');
 $formFields='<input type="hidden" name="contact_id" value="'.(int)($editing['id']??0).'"><label>نام و نام خانوادگی<input name="name" maxlength="120" value="'.$name.'" required placeholder="مثلاً علی رضایی"></label><label>شماره موبایل<input name="mobile" type="tel" dir="ltr" maxlength="16" value="'.$mobileValue.'" required placeholder="09123456789"></label><label>گروه<input name="group_name" maxlength="80" value="'.$groupValue.'" placeholder="مشتریان، همکاران، پشتیبانی..."></label><label>توضیحات<textarea name="notes" maxlength="500" rows="2" placeholder="یادداشت اختیاری">'.$notesValue.'</textarea></label><label class="check"><input type="checkbox" name="consent" value="1" '.(!empty($editing['consent'])?'checked':'').'>رضایت دریافت پیامک خدماتی ثبت شده است</label>';
 $editForm=formBox('contact_save',$formFields,$editing?'ذخیره تغییرات':'افزودن مخاطب','gridform');
 if($editing)$editForm.='<a href="index.php?view=contacts">لغو ویرایش</a>';
 $groupOptions='<option value="">همه گروه‌ها</option>';foreach($groups as $g)$groupOptions.='<option value="'.h($g['group_name']).'"'.($group===$g['group_name']?' selected':'').'>'.h($g['group_name']).'</option>';
 $rowsHtml='';
 foreach(array_slice($rows,0,50) as $c){
  $consent=!empty($c['consent']);$blocked=!empty($c['blocked']);
  $status=$blocked?'<span class="tag">مسدود</span>':($consent?'<span class="tag success">رضایت ثبت شده</span>':'<span class="tag">بدون رضایت</span>');
  $send=$consent&&!$blocked?'<a href="index.php?send_to='.(int)$c['id'].'#send">ارسال پیام</a>':'—';
  $delete=formBox('contact_delete','<input type="hidden" name="contact_id" value="'.(int)$c['id'].'"><label class="check"><input type="checkbox" name="confirm" value="1" required>تأیید حذف</label>','حذف','inline');
  $rowsHtml.='<tr><td>'.h($c['name']).'</td><td dir="ltr">'.h($c['mobile']).'</td><td>'.h($c['group_name']?:'—').'</td><td>'.$status.'</td><td>'.h($c['notes']?:'—').'</td><td><a href="index.php?view=contacts&edit='.(int)$c['id'].'">ویرایش</a> · '.$send.' · '.$delete.'</td></tr>';
 }
 $queryTail='&q='.rawurlencode($q).'&group='.rawurlencode($group);
 $pagination='<div class="filters">';
 if($pageNo>1)$pagination.='<a href="?view=contacts&p='.($pageNo-1).$queryTail.'">صفحه قبل</a>';
 if($total>$pageNo*50)$pagination.='<a href="?view=contacts&p='.($pageNo+1).$queryTail.'">صفحه بعد</a>';
 $pagination.='</div>';
 $search='<form method="get" class="gridform"><input type="hidden" name="view" value="contacts"><label>جست‌وجوی نام یا شماره<input name="q" value="'.h($q).'" placeholder="نام یا 09..."></label><label>فیلتر گروه<select name="group">'.$groupOptions.'</select></label><button type="submit">جست‌وجو</button><a href="index.php?view=contacts">حذف فیلتر</a></form>';
 $import='<form method="post" enctype="multipart/form-data" class="gridform">'.csrfField().'<input type="hidden" name="action" value="contact_import"><label>ورود گروهی CSV (حداکثر ۵۰۰ مخاطب)<input type="file" name="contacts_csv" accept=".csv,text/csv" required></label><button type="submit">ورود مخاطبین</button></form>';
 $body=$flash.'<nav><a href="index.php">بازگشت به داشبورد</a><a href="index.php?export=contacts">خروجی CSV دفترچه</a></nav><div class="metrics"><div class="metric"><small>مخاطبین این فهرست</small><strong>'.$total.'</strong></div><div class="metric"><small>دارای رضایت در کل دفترچه</small><strong>'.$consented.'</strong></div></div><section class="card"><h2>'.($editing?'ویرایش مخاطب':'افزودن مخاطب').'</h2>'.$editForm.'</section><section class="card"><h2>ورود گروهی مخاطبین</h2><p>فایل CSV باید ستون‌های name و mobile داشته باشد. ستون‌های group، notes و consent اختیاری‌اند. شماره تکراری به‌روزرسانی می‌شود.</p>'.$import.'</section><section class="card"><h2>دفترچه مخاطبین</h2>'.$search.'<div class="tablewrap"><table><thead><tr><th>نام</th><th>شماره</th><th>گروه</th><th>رضایت</th><th>توضیحات</th><th>عملیات</th></tr></thead><tbody>'.($rowsHtml?:'<tr><td colspan="6">مخاطبی پیدا نشد.</td></tr>').'</tbody></table></div>'.$pagination.'</section>';
 page('دفترچه مخاطبین',$body);
}

function loginThrottle(PDO $d): void {
 $ip=hash('sha256',(string)($_SERVER['REMOTE_ADDR']??'unknown'));$now=time();
 tx($d,function()use($d,$ip,$now){$r=sql($d,'SELECT * FROM sl_login_attempts WHERE ip_hash=?',[$ip])->fetch();
 if($r&&$r['window_start']>$now-900&&(int)$r['attempts']>=5)fail(429,'تعداد تلاش زیاد است؛ ۱۵ دقیقه دیگر دوباره امتحان کنید.');
 if(!$r||$r['window_start']<=$now-900)sql($d,'INSERT INTO sl_login_attempts VALUES(?,?,1) ON DUPLICATE KEY UPDATE window_start=VALUES(window_start),attempts=1',[$ip,$now]);
 else sql($d,'UPDATE sl_login_attempts SET attempts=attempts+1 WHERE ip_hash=?',[$ip]);});
}
try {
 requireTls();$d=db();
 session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
 ini_set('session.use_strict_mode','1');session_start();$_SESSION['csrf']??=bin2hex(random_bytes(32));
 $s=sql($d,'SELECT * FROM sl_settings WHERE id=1')->fetch();if(!$s)fail(503,'جداول دیتابیس نصب نشده‌اند.');
 $auth=isset($_SESSION['login_at'],$_SESSION['last_activity'])&&time()-(int)$_SESSION['login_at']<43200&&time()-(int)$_SESSION['last_activity']<1800;
 if($auth)$_SESSION['last_activity']=time();
 if(($_SERVER['REQUEST_METHOD']??'GET')==='POST'){
  if(!hash_equals((string)$_SESSION['csrf'],(string)($_POST['csrf']??'')))fail(403,'فرم منقضی یا نامعتبر است.');
  $action=(string)($_POST['action']??'');
  if($action==='login'){
   loginThrottle($d);if(!password_verify((string)($_POST['password']??''),(string)$s['admin_hash'])){$_SESSION['flash']='رمز عبور نادرست است.';redirectHome();}
   session_regenerate_id(true);$_SESSION['login_at']=$_SESSION['last_activity']=time();$_SESSION['csrf']=bin2hex(random_bytes(32));redirectHome();
  }
  if(!$auth)fail(401,'ابتدا وارد شوید.');
  if($action==='logout'){$_SESSION=[];session_destroy();redirectHome();}
  tx($d,function($settings)use($d,$action){
   $now=time();sweep($d,$now);
   switch($action){
    case 'toggle':sql($d,'UPDATE sl_settings SET enabled=? WHERE id=1',[$settings['enabled']?0:1]);$_SESSION['flash']=$settings['enabled']?'ارسال متوقف شد.':'ارسال فعال شد.';break;
    case 'create_key':
     $role=(string)($_POST['role']??'');$label=trim((string)($_POST['label']??''));
     if(!in_array($role,['worker','device'],true)||$label===''||!preg_match('//u',$label)||preg_match_all('/./us',$label)>100)fail(422,'نام یا نوع کلید معتبر نیست.');
     $token=bin2hex(random_bytes(32));sql($d,'INSERT INTO sl_keys(role,label,token_hash,created) VALUES(?,?,?,?)',[$role,$label,hash('sha256',$token),$now]);$_SESSION['new_key']=$token;$_SESSION['flash']='کلید ساخته شد؛ فقط یک بار نمایش داده می‌شود.';break;
    case 'revoke':sql($d,'UPDATE sl_keys SET enabled=0 WHERE id=?',[(int)($_POST['id']??0)]);$_SESSION['flash']='کلید غیرفعال شد.';break;
    case 'send':
     if(($_POST['confirm']??'')!=='1')fail(422,'ارسال خدماتی مجاز را تأیید کنید.');
     $r=enqueue($d,$settings,null,jobId($_POST['request_id']??null),mobile($_POST['mobile']??''),message($_POST['message']??null),true);$_SESSION['flash']='درخواست پیامک آزمایشی در صف ثبت شد: '.$r['id'];break;
    case 'limits':
     $bounds=['daily_limit'=>[1,10000],'minute_limit'=>[1,60],'recipient_hour_limit'=>[1,100],'test_daily_limit'=>[1,1000],'test_minute_limit'=>[1,30],'test_recipient_hour_limit'=>[1,200]];$values=[];foreach($bounds as $key=>$range){$value=filter_var($_POST[$key]??null,FILTER_VALIDATE_INT);if($value===false||$value<$range[0]||$value>$range[1])fail(422,'invalid_rate_limits');$values[$key]=$value;}sql($d,'UPDATE sl_rate_limits SET daily_limit=?,minute_limit=?,recipient_hour_limit=?,test_daily_limit=?,test_minute_limit=?,test_recipient_hour_limit=?,updated=? WHERE id=1',[...array_values($values),$now]);$_SESSION['flash']='محدودیت‌های ارسال ذخیره شدند.';break;
    case 'cancel':sql($d,"UPDATE sl_jobs SET status='cancelled',message=NULL,updated=? WHERE id=? AND status='queued'",[$now,jobId($_POST['id']??null)]);$_SESSION['flash']='لغو درخواست بررسی شد.';break;
    case 'block':$to=mobile($_POST['mobile']??'');sql($d,'INSERT IGNORE INTO sl_blocklist VALUES(?,?)',[$to,$now]);sql($d,"UPDATE sl_jobs SET status='cancelled',message=NULL,updated=? WHERE mobile=? AND status='queued'",[$now,$to]);$_SESSION['flash']='شماره مسدود شد.';break;
    case 'unblock':sql($d,'DELETE FROM sl_blocklist WHERE mobile=?',[mobile($_POST['mobile']??'')]);$_SESSION['flash']='مسدودی برداشته شد.';break;
    case 'contact_save':
     $id=filter_var($_POST['contact_id']??0,FILTER_VALIDATE_INT);$id=$id===false?0:(int)$id;$name=contactName($_POST['name']??null);$to=mobile($_POST['mobile']??'');$group=contactGroup($_POST['group_name']??'');$notes=contactNotes($_POST['notes']??'');$consent=($_POST['consent']??'')==='1'?1:0;
     if($id>0){if(!sql($d,'SELECT id FROM sl_contacts WHERE id=?',[$id])->fetchColumn())fail(404,'مخاطب پیدا نشد.');if(sql($d,'SELECT id FROM sl_contacts WHERE mobile=? AND id<>?',[$to,$id])->fetchColumn())fail(409,'این شماره قبلاً برای مخاطب دیگری ثبت شده است.');sql($d,'UPDATE sl_contacts SET name=?,mobile=?,group_name=?,notes=?,consent=?,updated=? WHERE id=?',[$name,$to,$group,$notes,$consent,$now,$id]);$_SESSION['flash']='اطلاعات مخاطب ویرایش شد.';}
     else{if(sql($d,'SELECT id FROM sl_contacts WHERE mobile=?',[$to])->fetchColumn())fail(409,'این شماره قبلاً در دفترچه ثبت شده است.');sql($d,'INSERT INTO sl_contacts(name,mobile,group_name,notes,consent,created,updated) VALUES(?,?,?,?,?,?,?)',[$name,$to,$group,$notes,$consent,$now,$now]);$_SESSION['flash']='مخاطب جدید ثبت شد.';}break;
    case 'contact_delete':if(($_POST['confirm']??'')!=='1')fail(422,'حذف مخاطب را تأیید کنید.');$id=filter_var($_POST['contact_id']??null,FILTER_VALIDATE_INT);if(!$id||$id<1)fail(422,'شناسه مخاطب معتبر نیست.');sql($d,'DELETE FROM sl_contacts WHERE id=?',[$id]);$_SESSION['flash']='مخاطب حذف شد.';break;
    case 'contact_import':[$imported,$skipped]=importContacts($d,$now);$_SESSION['flash']='ورود گروهی تمام شد: '.$imported.' مخاطب ثبت یا به‌روزرسانی شد؛ '.$skipped.' ردیف نامعتبر نادیده گرفته شد.';break;
    case 'prune':if(($_POST['confirm']??'')!=='1')fail(422,'حذف را تأیید کنید.');sql($d,"DELETE FROM sl_jobs WHERE created<? AND status NOT IN ('queued','claimed')",[$now-30*86400]);sql($d,'DELETE FROM sl_login_attempts WHERE window_start<?',[$now-86400]);$_SESSION['flash']='سوابق نهایی قدیمی پاک‌سازی شدند.';break;
    default:fail(400,'درخواست نامعتبر است.');
   }
  });if(str_starts_with($action,'contact_'))redirectContacts();redirectHome();
 }
 $flash=isset($_SESSION['flash'])?note((string)$_SESSION['flash']):'';unset($_SESSION['flash']);
 if(!$s['admin_hash'])page('راه‌اندازی',note('حساب مدیر در نصب اولیه ایجاد نشده است؛ نصب‌کننده را دوباره بررسی کنید.'));
 if(!$auth)page('ورود',$flash.'<section class="card auth"><h2>ورود مدیر</h2>'.formBox('login','<label>رمز عبور<input type="password" name="password" autocomplete="current-password" required></label>','ورود').'</section>');
 if(($_GET['export']??'')==='contacts')exportContacts($d);
 if(($_GET['view']??'')==='contacts')renderContacts($d,$flash);
 tx($d,function()use($d){sweep($d,time());});
 $s=sql($d,'SELECT * FROM sl_settings WHERE id=1')->fetch();$limits=rateLimits($d);
 $counts=[];foreach(sql($d,'SELECT status,COUNT(*) n FROM sl_jobs GROUP BY status')->fetchAll() as $r)$counts[$r['status']]=(int)$r['n'];
 $labels=['queued'=>'در صف','claimed'=>'دریافت گوشی','sent'=>'ارسال به شبکه','delivered'=>'تحویل قطعی','failed'=>'ناموفق','uncertain'=>'نامشخص','expired'=>'منقضی','cancelled'=>'لغو'];
 $metrics='';foreach(['queued','claimed','sent','delivered','failed','uncertain'] as $k)$metrics.='<div class="metric"><small>'.$labels[$k].'</small><strong>'.($counts[$k]??0).'</strong></div>';

 $cronPhp=detectCliPhp();$cronFile=realpath(__DIR__.'/cron.php')?:__DIR__.'/cron.php';$cronLog=cronHeartbeat();$cronTimestamp=$cronLog?strtotime((string)($cronLog['time_utc']??'')):false;$cronAge=$cronTimestamp===false?PHP_INT_MAX:max(0,time()-$cronTimestamp);$cronHealthy=$cronLog&&($cronLog['result']??'')==='ok'&&$cronAge<=180;
 $cronReady=is_file(__DIR__.'/cron.php');$cronCommand=$cronPhp&&$cronReady?escapeshellarg($cronPhp).' -q '.escapeshellarg($cronFile).' >/dev/null 2>&1':null;
 $autoUpdateLabel=match((string)($cronLog['auto_update_status']??'')){'installed'=>'نسخه جدید نصب شد','current'=>'نسخه به‌روز است','interval'=>'بررسی بعدی در نوبت','disabled'=>'خاموش','error'=>'خطا در بررسی یا نصب','busy'=>'در حال بررسی','not_run'=>'هنوز اجرا نشده',default=>'در انتظار بررسی'};
 $cronState=($cronHealthy?'آخرین اجرا موفق · '.(int)($cronLog['online_devices']??0).' گوشی آنلاین':($cronLog?('آخرین اجرا: '.(string)($cronLog['result']??'نامشخص').' · '.($cronAge===PHP_INT_MAX?'زمان نامشخص':($cronAge<3600?($cronAge.' ثانیه قبل'):floor($cronAge/3600).' ساعت قبل'))):'هنوز اجرای Cron ثبت نشده است.')).' · به‌روزرسانی خودکار: '.$autoUpdateLabel;
 $cronSection='<section class="card" id="cron"><h2>تشخیص خودکار Cron Job</h2><p>مسیر پنل و فایل نگهداری به‌صورت خودکار تشخیص داده شده‌اند. پس از ثبت Cron، بررسی و نصب نسخه‌های معتبر بعدی نیز خودکار انجام می‌شود. زمان‌بندی: هر یک دقیقه.</p><div class="metrics"><div class="metric"><small>PHP وب</small><strong>'.h(PHP_MAJOR_VERSION.'.'.PHP_MINOR_VERSION).'</strong></div><div class="metric"><small>PHP CLI</small><strong>'.($cronPhp?'پیدا شد':'پیدا نشد').'</strong></div><div class="metric"><small>وضعیت اجرا</small><strong>'.($cronHealthy?'سالم':'نیازمند بررسی').'</strong></div></div><p><b>مسیر فایل Cron:</b> <code dir="ltr">'.h($cronFile).'</code></p><p><b>آخرین وضعیت:</b> '.h($cronState).'</p>';
 if(!$cronReady)$cronSection.='<div class="notice">فایل نگهداری Cron در مرحله بعدی به‌روزرسانی نصب می‌شود. پس از نصب این نسخه، دوباره بررسی GitHub را اجرا کنید.</div>';
 elseif($cronCommand)$cronSection.='<label>دستور آماده برای cPanel (فقط کپی و ثبت کنید)<textarea readonly rows="2" dir="ltr">'.h($cronCommand).'</textarea></label><p class="hint">در cPanel → Cron Jobs عبارت <code dir="ltr">* * * * *</code> را برای زمان‌بندی وارد کنید و دستور بالا را در قسمت Command قرار دهید.</p>';
 else $cronSection.='<div class="notice">مسیر PHP CLI خودکار پیدا نشد. از پشتیبانی هاست مسیر PHP CLI را بگیرید؛ مسیر فایل پنل به‌درستی تشخیص داده شده است.</div>';
 if(!$cronHealthy)$cronSection.='<p class="hint">تا وقتی اجرای موفق در private/cron.log ثبت نشده، Cron Job هنوز تأییدشده نیست. این بخش با اجرای بعدی به‌روزرسانی می‌شود.</p>';
 $cronSection.='<p class="hint">برای امنیت، پنل بدون کلید API سی‌پنل نمی‌تواند Cron Job را از طرف حساب شما ایجاد یا تغییر دهد؛ این دستور دقیقاً از مسیر نصب فعلی ساخته شده است.</p></section>';

 $keys=sql($d,'SELECT id,role,label,enabled,last_seen FROM sl_keys ORDER BY id DESC')->fetchAll();$online=0;$keyRows='';
 foreach($keys as $k){if($k['role']==='device'&&$k['enabled']&&(int)$k['last_seen']>=time()-90)$online++;
  $state=!$k['enabled']?'غیرفعال':($k['role']==='device'&&(int)$k['last_seen']>=time()-90?'آنلاین':'فعال / بدون اتصال اخیر');
  $keyRows.='<tr><td>'.h($k['label']).'</td><td>'.($k['role']==='device'?'گوشی اندروید':'Cloudflare Worker').'</td><td>'.h($state).'</td><td dir="ltr">'.h(dtFa($k['last_seen'])).'</td><td>'.($k['enabled']?formBox('revoke','<input type="hidden" name="id" value="'.(int)$k['id'].'">','غیرفعال‌سازی','inline'):'—').'</td></tr>';
 }
 $filter=(string)($_GET['status']??'all');if($filter!=='all'&&!isset($labels[$filter]))$filter='all';
 $pageNo=max(1,min(1000,(int)($_GET['p']??1)));$sqlText='SELECT id,mobile,status,created FROM sl_jobs'.($filter==='all'?'':' WHERE status=?').' ORDER BY created DESC,id DESC LIMIT 51 OFFSET '.(($pageNo-1)*50);
 $jobs=sql($d,$sqlText,$filter==='all'?[]:[$filter])->fetchAll();$jobRows='';
 foreach(array_slice($jobs,0,50) as $j)$jobRows.='<tr><td dir="ltr" title="'.h($j['id']).'">'.h(substr($j['id'],0,12)).'…</td><td dir="ltr">'.h(mask($j['mobile'])).'</td><td>'.h($labels[$j['status']]??$j['status']).'</td><td dir="ltr">'.h(dtFa($j['created'])).'</td><td>'.($j['status']==='queued'?formBox('cancel','<input type="hidden" name="id" value="'.h($j['id']).'">','لغو','inline'):'—').'</td></tr>';
 $filters='<a href="?status=all#jobs">همه</a>';foreach($labels as $k=>$v)$filters.='<a href="?status='.h($k).'#jobs">'.h($v).'</a>';
 $new='';if(isset($_SESSION['new_key'])){$new='<div class="notice"><b>کلید محرمانه (فقط یک بار):</b><code dir="ltr">'.h($_SESSION['new_key']).'</code></div>';unset($_SESSION['new_key']);}
 $blocks='';foreach(sql($d,'SELECT mobile FROM sl_blocklist ORDER BY created DESC LIMIT 100')->fetchAll() as $b)$blocks.='<div class="blockrow"><bdi>'.h(mask($b['mobile'])).'</bdi>'.formBox('unblock','<input type="hidden" name="mobile" value="'.h($b['mobile']).'">','رفع مسدودی','inline').'</div>';
 $sendPrefill='';$sendNotice='';$sendToId=filter_var($_GET['send_to']??null,FILTER_VALIDATE_INT);
 if($sendToId&&$sendToId>0){$sendContact=sql($d,'SELECT c.mobile,c.consent,b.mobile AS blocked FROM sl_contacts c LEFT JOIN sl_blocklist b ON b.mobile=c.mobile WHERE c.id=?',[$sendToId])->fetch();if($sendContact&&!empty($sendContact['consent'])&&$sendContact['blocked']===null){$sendPrefill=(string)$sendContact['mobile'];$sendNotice=note('مخاطب از دفترچه انتخاب شد. قبل از ثبت پیام، مجاز بودن ارسال را تأیید کنید.');}else{$sendNotice=note('این مخاطب رضایت دریافت پیامک ندارد یا شماره آن مسدود است؛ شماره به فرم ارسال منتقل نشد.');}}
 $limitFields=
  '<label>واقعی — سقف روزانه<input type="number" name="daily_limit" min="1" max="10000" value="'.(int)$limits['daily_limit'].'" required></label>'.
  '<label>واقعی — سقف در دقیقه<input type="number" name="minute_limit" min="1" max="60" value="'.(int)$limits['minute_limit'].'" required></label>'.
  '<label>واقعی — سقف هر شماره در ساعت<input type="number" name="recipient_hour_limit" min="1" max="100" value="'.(int)$limits['recipient_hour_limit'].'" required></label>'.
  '<label>تست — سقف روزانه<input type="number" name="test_daily_limit" min="1" max="1000" value="'.(int)$limits['test_daily_limit'].'" required></label>'.
  '<label>تست — سقف در دقیقه<input type="number" name="test_minute_limit" min="1" max="30" value="'.(int)$limits['test_minute_limit'].'" required></label>'.
  '<label>تست — سقف هر شماره در ساعت<input type="number" name="test_recipient_hour_limit" min="1" max="200" value="'.(int)$limits['test_recipient_hour_limit'].'" required></label>';
 $limitsSection='<section class="card" id="limits"><h2>تنظیم محدودیت‌های ارسال</h2><p>پیامک‌های آزمایشی دیگر سهمیه پیامک‌های اشتراک را مصرف نمی‌کنند. محدودیت‌ها برای جلوگیری از ارسال ناخواسته حفظ شده‌اند.</p>'.formBox('limits',$limitFields,'ذخیره محدودیت‌ها','gridform').'</section>';
 page('داشبورد',$flash.$new.$sendNotice.'<nav><a href="index.php?view=contacts">دفترچه مخاطبین</a><a href="#devices">دستگاه‌ها و کلیدها</a><a href="#send">ارسال آزمایشی</a><a href="#limits">محدودیت‌ها</a><a href="#cron">کرون خودکار</a><a href="#jobs">گزارش‌ها</a><a href="#security">امنیت</a><a href="update.php">بررسی به‌روزرسانی</a>'.formBox('logout','','خروج','inline').'</nav><section class="card hero"><div><small>وضعیت سامانه</small><h2>'.($s['enabled']?'آماده ارسال':'ارسال متوقف').'</h2><p>'.$online.' گوشی آنلاین · سقف واقعی روزانه '.h($limits['daily_limit']).' · سقف تست روزانه '.h($limits['test_daily_limit']).'</p></div>'.formBox('toggle','',$s['enabled']?'توقف ارسال':'فعال‌سازی ارسال','inline').'</section><div class="metrics">'.$metrics.'</div>'.$cronSection.'<section class="card" id="devices"><h2>دستگاه‌ها و کلیدهای API</h2><p>برای هر گوشی و Worker یک کلید مستقل بسازید؛ کلید فقط یک بار نمایش داده می‌شود.</p>'.formBox('create_key','<label>نام اتصال<input name="label" maxlength="100" required placeholder="مثلاً گوشی اصلی"></label><label>نوع اتصال<select name="role"><option value="device">گوشی اندروید</option><option value="worker">Cloudflare Worker</option></select></label>','ساخت کلید','gridform').'<div class="tablewrap"><table><thead><tr><th>نام</th><th>نوع</th><th>وضعیت</th><th>آخرین اتصال</th><th>عملیات</th></tr></thead><tbody>'.$keyRows.'</tbody></table></div></section><section class="card" id="send"><h2>ارسال تک‌گیرنده</h2><p>فقط برای پیام‌های خدماتی مجاز و مخاطب دارای رضایت.</p>'.formBox('send','<input type="hidden" name="request_id" value="'.bin2hex(random_bytes(32)).'"><label>شماره گیرنده<input name="mobile" type="tel" value="'.h($sendPrefill).'" required placeholder="09xxxxxxxxx"></label><label>متن پیام<textarea name="message" required maxlength="500" rows="3"></textarea></label><label class="check"><input type="checkbox" name="confirm" value="1" required>ارسال به این گیرنده مجاز است.</label>','ثبت در صف').'</section><section class="card" id="jobs"><h2>گزارش پیامک‌ها</h2><p>پذیرش درخواست به معنی تحویل نیست. موارد نامشخص خودکار تکرار نمی‌شوند.</p><div class="filters">'.$filters.'</div><div class="tablewrap"><table><thead><tr><th>شناسه</th><th>گیرنده</th><th>وضعیت</th><th>زمان ثبت</th><th>عملیات</th></tr></thead><tbody>'.($jobRows?:'<tr><td colspan="5">پیامی یافت نشد.</td></tr>').'</tbody></table></div></section>'.$limitsSection.'<section class="card" id="security"><h2>مدیریت حریم خصوصی</h2>'.formBox('block','<label>شماره مسدودشونده<input name="mobile" required type="tel"></label>','مسدودسازی','gridform').$blocks.'<hr>'.formBox('prune','<label class="check"><input type="checkbox" name="confirm" value="1" required>سوابق نهایی قدیمی‌تر از ۳۰ روز حذف شوند.</label>','پاک‌سازی سوابق').'</section>');
} catch(ApiError $e){http_response_code($e->http);page('خطا',note(apiErrorText($e)).'<a href="index.php">بازگشت</a>');}
catch(Throwable $e){error_log('SolidLayer admin internal error: '.get_class($e));http_response_code(500);page('خطا',note('خطای داخلی؛ تنظیمات PHP و دیتابیس را بررسی کنید.'));}
