// Read-only delivery views. Provider acceptance is never counted as delivery.
export const smsStatuses = Object.freeze({
  all:"همهٔ وضعیت‌ها", delivered:"تحویل قطعی", failed:"ناموفق قطعی",
  waiting:"پذیرفته‌شده؛ تحویل تأیید نشده", uncertain:"نیازمند بررسی",
  processing:"در حال ارسال یا تلاش مجدد", skipped:"ارسال نشده"
});
export const smsPeriods = [["1","۲۴ ساعت اخیر"],["7","۷ روز اخیر"],["30","۳۰ روز اخیر"]];
const size=40, maxPage=200;
const category=`CASE
  WHEN x.status='delivered' THEN 'delivered'
  WHEN x.status IN ('send-failure','delivery-failure','blacklist') THEN 'failed'
  WHEN s.state='uncertain' OR x.status IN ('unknown','delivery-undetermined','system-error') THEN 'uncertain'
  WHEN s.state IN ('retry_pending','sending') THEN 'processing'
  WHEN s.state='accepted' THEN 'waiting'
  WHEN s.state LIKE 'skipped%' THEN 'skipped'
  ELSE 'uncertain' END`;
export function deliveryFilters(q,kinds,now=Date.now()){
  const requested=q.get("window"), window=smsPeriods.some(([v])=>v===requested)?requested:"7";
  const rawStatus=q.get("status"), status=Object.hasOwn(smsStatuses,rawStatus)?rawStatus:"all";
  const rawKind=q.get("kind"), kind=Object.hasOwn(kinds,rawKind)?rawKind:"";
  const raw=q.get("p")||"1", page=/^[1-9][0-9]{0,2}$/.test(raw)?Math.min(Number(raw),maxPage):1;
  return {window,status,kind,page,since:now-Number(window)*86400000};
}
export function deliveryHref(f,page=f.page,download=false){
  const q=new URLSearchParams({page:"delivery",window:f.window,status:f.status});
  if(f.kind)q.set("kind",f.kind);
  if(download)q.set("delivery_export","csv");else if(page>1)q.set("p",String(page));
  return "/?"+q.toString();
}
export async function loadDelivery(db,f,download=false){
  const source=`SELECT s.id,s.kind,s.state,s.created,d.receipt,x.status,x.checked,${category} AS category
    FROM sms_events s LEFT JOIN sms_event_debug d ON d.event_id=s.id
    LEFT JOIN sms_delivery x ON x.event_id=s.id
    WHERE s.created>=?${f.kind?" AND s.kind=?":""}`;
  const scope=f.kind?[f.since,f.kind]:[f.since];
  const [rows,counts]=await db.batch([
    db.prepare(`SELECT * FROM (${source}) WHERE (?='all' OR category=?) ORDER BY created DESC,id DESC LIMIT ? OFFSET ?`)
      .bind(...scope,f.status,f.status,download?2001:size+1,download?0:(f.page-1)*size),
    db.prepare(`SELECT category,COUNT(*) AS n FROM (${source}) GROUP BY category`).bind(...scope)
  ]);
  const limit=download?2000:size, next=rows.results.length>limit && (download||f.page<maxPage);
  return {rows:rows.results.slice(0,limit),counts:Object.fromEntries(counts.results.map(x=>[x.category,Number(x.n)||0])),next};
}
export function deliveryCsv(result,labels){
  // Intentionally exclude message contents, phone numbers, event IDs, receipts and provider details.
  const cell=v=>'"'+String(v??"").replaceAll('"','""')+'"';
  const known=(o,k,d)=>Object.hasOwn(o,k)?o[k]:d;
  const iso=t=>{const d=new Date(Number(t));return t!=null&&Number.isFinite(d.getTime())?d.toISOString():"";};
  const rows=[["رویداد","وضعیت","زمان رویداد UTC","آخرین بررسی UTC"],
    ...result.rows.map(x=>[known(labels,x.kind,"سایر"),known(smsStatuses,x.category,smsStatuses.uncertain),iso(x.created),iso(x.checked)])];
  return new Response("\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n",{headers:{
    "Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="solidlayer-sms-delivery.csv"',
    "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"
  }});
}
