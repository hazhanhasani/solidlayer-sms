// SolidLayer SIM gateway adapter. The cPanel URL is the full https://.../api.php endpoint.
const ID=/^[a-f0-9]{64}$/;
export function simReady(env){
  try{const u=new URL(String(env.SIM_GATEWAY_URL||""));return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash&&ID.test(String(env.SIM_GATEWAY_KEY||""));}catch{return false;}
}
export async function simId(value){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("solidlayer-sim:"+String(value)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
async function request(e,action,body,id){
  if(!simReady(e))throw Error("SIM gateway configuration missing");
  const u=new URL(e.SIM_GATEWAY_URL);u.searchParams.set("action",action);if(id)u.searchParams.set("id",id);
  const r=await fetch(u,{method:body?"POST":"GET",headers:{"X-API-Key":e.SIM_GATEWAY_KEY,"Accept":"application/json","Content-Type":"application/json"},redirect:"manual",signal:AbortSignal.timeout(10000),...(body?{body:JSON.stringify(body)}:{})});
  if(r.status>=300&&r.status<400)throw Error("SIM gateway unexpected redirect (HTTP "+r.status+")");
  let j;try{j=await r.json();}catch{throw Error("SIM gateway returned invalid JSON");}
  if(!r.ok||j?.ok!==true){
    const err=Error("SIM gateway HTTP "+r.status+(typeof j?.error==="string"?" "+j.error:""));
    err.httpStatus=r.status;
    err.gatewayError=typeof j?.error==="string"?j.error:"";
    err.definiteReject=r.status===429&&j?.error==="rate_limit";
    err.limitScope=typeof j?.scope==="string"?j.scope:"";
    err.rateLimitBucket=typeof j?.bucket==="string"?j.bucket:"";
    const retry=Number(j?.retry_after??r.headers?.get?.("Retry-After"));
    if(Number.isFinite(retry)&&retry>0)err.retryAfterMs=Math.min(86400000,retry*1000);
    throw err;
  }
  return j;
}
export async function simSend(e,id,mobile,message,{test=false}={}){
  if(!ID.test(id)||!/^09\d{9}$/.test(mobile)||typeof message!=="string"||!message.trim()||[...message].length>500||typeof test!=="boolean")throw Error("Invalid SIM message");
  const body={id,mobile,message};if(test)body.test=true;
  const j=await request(e,"send",body);
  if(j.id!==id||!["queued","claimed","sent","delivered","failed","uncertain","expired","cancelled"].includes(j.status))throw Error("Invalid SIM receipt");
  return id;
}
export async function simStatus(e,id){
  if(!ID.test(id))throw Error("Invalid SIM receipt");
  const j=await request(e,"status",undefined,id);
  const m={queued:"in-queue",claimed:"not-started",sent:"sent",delivered:"delivered",failed:"send-failure",uncertain:"delivery-undetermined",expired:"send-failure",cancelled:"send-failure"};
  if(j.id!==id||!Object.hasOwn(m,j.status))throw Error("Invalid SIM status");
  return m[j.status];
}
export async function simHealth(e){
  const j=await request(e,"health");
  if(typeof j.enabled!=="boolean"||!Number.isInteger(j.online_devices))throw Error("Invalid SIM health");
  return j;
}
