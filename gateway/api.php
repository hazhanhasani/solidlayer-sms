<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';headersCommon();
try {
 requireTls();$d=db();$action=(string)($_GET['action']??'');$method=$_SERVER['REQUEST_METHOD']??'';
 $roles=['send'=>'worker','status'=>'worker','health'=>'worker','pull'=>'device','report'=>'device'];
 if(!isset($roles[$action]))fail(404,'unknown_action');
 if($method!== (in_array($action,['status','health'],true)?'GET':'POST'))fail(405,'method_not_allowed');
 $key=requireKey($d,$roles[$action]);$kid=(int)$key['id'];$input=$method==='POST'?jsonBody():[];
 $result=tx($d,function($s)use($d,$action,$key,$kid,$input){verifyKey($d,$key);$now=time();sweep($d,$now);sql($d,'UPDATE sl_keys SET last_seen=? WHERE id=?',[$now,$kid]);
  if($action==='send')return enqueue($d,$s,$kid,jobId($input['id']??null),mobile($input['mobile']??''),message($input['message']??null),($input['test']??false)===true);
  if($action==='status'){$id=jobId($_GET['id']??null);$r=sql($d,'SELECT id,status,updated FROM sl_jobs WHERE id=? AND source_id=?',[$id,$kid])->fetch();if(!$r)fail(404,'not_found');return $r;}
  if($action==='health')return ['enabled'=>(bool)$s['enabled'],'online_devices'=>(int)sql($d,"SELECT COUNT(*) FROM sl_keys WHERE role='device' AND enabled=1 AND last_seen>=?",[$now-90])->fetchColumn()];
  if($action==='pull'){
   if(!$s['enabled']||sql($d,"SELECT 1 FROM sl_jobs WHERE device_id=? AND status='claimed' LIMIT 1",[$kid])->fetchColumn())return ['job'=>null];
   $r=sql($d,"SELECT id,mobile,message,expires FROM sl_jobs WHERE status='queued' ORDER BY created,id LIMIT 1")->fetch();if(!$r)return ['job'=>null];
   $until=$now+max(60,min(600,(int)config()['claim_ttl']));sql($d,"UPDATE sl_jobs SET status='claimed',device_id=?,claimed_until=?,updated=?,message=NULL WHERE id=?",[$kid,$until,$now,$r['id']]);$r['claim_until']=$until;return ['job'=>$r];
  }
  $id=jobId($input['id']??null);$status=$input['status']??'';if(!is_string($status)||!in_array($status,['sent','delivered','failed','uncertain'],true))fail(422,'invalid_status');
  $r=sql($d,'SELECT status FROM sl_jobs WHERE id=? AND device_id=?',[$id,$kid])->fetch();if(!$r)fail(404,'not_found');$old=$r['status'];
  if($old===$status||($old==='delivered'&&$status==='sent'))return ['id'=>$id,'status'=>$old];
  $allowed=['claimed'=>['sent','delivered','failed','uncertain'],'uncertain'=>['sent','delivered','failed'],'sent'=>['delivered']];
  if(!in_array($status,$allowed[$old]??[],true))fail(409,'invalid_transition');
  sql($d,'UPDATE sl_jobs SET status=?,updated=? WHERE id=?',[$status,$now,$id]);return ['id'=>$id,'status'=>$status];
 });respond(['ok'=>true]+$result,$action==='send'&&!$result['duplicate']?202:200);
} catch(ApiError $e){respond(['ok'=>false,'error'=>$e->getMessage()]+$e->details,$e->http);}catch(Throwable $e){error_log('SolidLayer gateway internal error: '.get_class($e));respond(['ok'=>false,'error'=>'internal_error'],500);}
