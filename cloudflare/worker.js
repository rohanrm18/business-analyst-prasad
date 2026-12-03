import { randomBytes, randomToken, sha256Hex, hashPassword, verifyPassword, encodeBase32, verifyTotp, matchingTotpStep, encryptSecret, decryptSecret, hasPermission } from "./auth-core.mjs";
const JSON_HEADERS = {"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
function jsonReply(data,status=200){return new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});}
async function authorized(request,env,secretName="SYNC_TOKEN"){
  const header=request.headers.get("authorization")||"";
  const supplied=header.startsWith("Bearer ")?header.slice(7):"";
  const expected=env[secretName]||"";
  if(!expected||!supplied)return false;
  const enc=new TextEncoder();
  const a=await crypto.subtle.digest("SHA-256",enc.encode(supplied));
  const b=await crypto.subtle.digest("SHA-256",enc.encode(expected));
  const x=new Uint8Array(a),y=new Uint8Array(b);
  let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];
  return diff===0;
}
function validKey(value){return typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);}
function validPhone(value){return typeof value==="string"&&/^[1-9][0-9]{7,14}$/.test(value);}
function safeText(value,max=500){return typeof value==="string"&&value.trim().length>0&&value.length<=max;}
async function hmacHex(secret,raw){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw)));
  return Array.from(sig,b=>b.toString(16).padStart(2,"0")).join("");
}
function constantTimeEqual(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function templatePayload(job,phone){
  const values=JSON.parse(job.parameters_json);
  return {messaging_product:"whatsapp",to:phone,type:"template",template:{name:job.template_name,language:{code:job.language_code},components:[{type:"body",parameters:values.map(text=>({type:"text",text:String(text)}))}]}};
}
async function processWhatsAppQueue(env){
  if(!env.DB||!env.WHATSAPP_ACCESS_TOKEN||!env.WHATSAPP_PHONE_NUMBER_ID)return;
  const jobs=await env.DB.prepare("SELECT j.id,j.customer_ref,j.template_name,j.language_code,j.parameters_json,j.retry_count,c.phone_e164 FROM wa_reminder_jobs j JOIN wa_customer_contacts c ON c.customer_ref=j.customer_ref WHERE j.status='queued' AND j.scheduled_at<=? AND c.opted_in=1 ORDER BY j.scheduled_at LIMIT 10").bind(new Date().toISOString()).all();
  for(const job of jobs.results||[]){
    const claimed=await env.DB.prepare("UPDATE wa_reminder_jobs SET status='sending',updated_at=? WHERE id=? AND status='queued'").bind(new Date().toISOString(),job.id).run();
    if(!claimed.meta||claimed.meta.changes!==1)continue;
    try{
      const version=env.WHATSAPP_GRAPH_API_VERSION||"v27.0";
      const response=await fetch("https://graph.facebook.com/"+version+"/"+env.WHATSAPP_PHONE_NUMBER_ID+"/messages",{method:"POST",headers:{"authorization":"Bearer "+env.WHATSAPP_ACCESS_TOKEN,"content-type":"application/json"},body:JSON.stringify(templatePayload(job,job.phone_e164))});
      const data=await response.json().catch(()=>({}));
      if(response.ok&&data.messages&&data.messages[0]&&data.messages[0].id){
        await env.DB.prepare("UPDATE wa_reminder_jobs SET status='accepted',provider_message_id=?,provider_response=?,updated_at=? WHERE id=?").bind(data.messages[0].id,JSON.stringify(data).slice(0,4000),new Date().toISOString(),job.id).run();
      }else{
        const retryable=response.status===429||response.status>=500;
        const retry=retryable&&Number(job.retry_count)<2;
        await env.DB.prepare("UPDATE wa_reminder_jobs SET status=?,retry_count=retry_count+1,scheduled_at=?,provider_response=?,updated_at=? WHERE id=?").bind(retry?"queued":"failed",retry?new Date(Date.now()+Math.pow(2,Number(job.retry_count)+1)*60000).toISOString():new Date().toISOString(),JSON.stringify(data).slice(0,4000),new Date().toISOString(),job.id).run();
      }
    }catch(error){
      const retry=Number(job.retry_count)<2;
      await env.DB.prepare("UPDATE wa_reminder_jobs SET status=?,retry_count=retry_count+1,scheduled_at=?,provider_response=?,updated_at=? WHERE id=?").bind(retry?"queued":"failed",retry?new Date(Date.now()+Math.pow(2,Number(job.retry_count)+1)*60000).toISOString():new Date().toISOString(),String(error).slice(0,1000),new Date().toISOString(),job.id).run();
    }
  }
}

const nowIso=()=>new Date().toISOString();
const id=()=>crypto.randomUUID();
const sameSecret=(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
async function auditSecurity(env,event){
  if(!env.DB)return;
  await env.DB.prepare("INSERT INTO app_security_events (id,actor_user_id,identity_hash,event_type,outcome,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)")
    .bind(id(),event.userId||null,event.identityHash||null,event.type,event.outcome,JSON.stringify(event.metadata||{}).slice(0,2000),nowIso()).run();
  if(event.userId)await env.DB.prepare("INSERT INTO app_audit_log (id,actor_user_id,actor_role,action,resource_type,resource_id,outcome,details_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id(),event.userId,event.role||null,event.type,"security",event.resourceId||null,event.outcome,JSON.stringify(event.metadata||{}).slice(0,2000),nowIso()).run();
}
async function sessionFor(request,env,allowMfaSetup=false){
  const header=request.headers.get("authorization")||"",token=header.startsWith("Bearer ")?header.slice(7):"";
  if(!token)return {error:"Authentication required",status:401};
  const tokenHash=await sha256Hex(token),row=await env.DB.prepare("SELECT s.id AS session_id,s.user_id,s.mfa_verified,s.expires_at,s.last_seen_at,u.email,u.display_name,u.role,u.status,u.mfa_enabled FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL").bind(tokenHash).first();
  if(!row||row.status!=="active")return {error:"Session is invalid",status:401};
  const now=Date.now(),expires=Date.parse(row.expires_at),last=Date.parse(row.last_seen_at);
  if(!Number.isFinite(expires)||expires<=now||!Number.isFinite(last)||now-last>30*60*1000){
    await env.DB.prepare("UPDATE app_sessions SET revoked_at=? WHERE id=?").bind(nowIso(),row.session_id).run();
    return {error:"Session expired",status:401};
  }
  if(["owner","accountant"].includes(row.role)&&(!row.mfa_enabled||!row.mfa_verified)&&!allowMfaSetup)return {error:"Owner MFA setup or verification is required",status:403,code:"MFA_REQUIRED"};
  if(now-last>60*1000)await env.DB.prepare("UPDATE app_sessions SET last_seen_at=? WHERE id=? AND revoked_at IS NULL").bind(nowIso(),row.session_id).run();
  const perms=await env.DB.prepare("SELECT permission,granted FROM app_user_permissions WHERE user_id=?").bind(row.user_id).all();
  const overrides={};for(const p of perms.results||[])overrides[p.permission]=p.granted===1;
  return {user:row,overrides,tokenHash};
}
async function requirePermission(request,env,permission){
  const auth=await sessionFor(request,env,false);
  if(auth.error)return auth;
  if(!hasPermission(auth.user.role,auth.overrides,permission))return {error:"Permission denied",status:403};
  return auth;
}
async function storeSnapshotBackup(env,companyKey,payload,reason,userId){
  if(!env.BACKUPS)throw new Error("R2 backup bucket is not configured");
  const now=nowIso(),backupId=id(),objectKey=companyKey+"/"+now.slice(0,10)+"/"+backupId+".enc",digest=await sha256Hex(payload);
  await env.BACKUPS.put(objectKey,payload,{httpMetadata:{contentType:"application/octet-stream"},customMetadata:{company_key:companyKey,reason,created_at:now}});
  await env.DB.prepare("INSERT INTO sync_snapshot_backups (id,company_key,object_key,payload_sha256,size_bytes,reason,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(backupId,companyKey,objectKey,digest,payload.length,reason,userId||null,now).run();
  return {id:backupId,company_key:companyKey,created_at:now,reason,size_bytes:payload.length};
}
async function cleanupSnapshotBackups(env){
  if(!env.DB||!env.BACKUPS)return;
  const rawDays=Number(env.BACKUP_RETENTION_DAYS||365),days=Number.isFinite(rawDays)?Math.max(30,Math.min(3650,rawDays)):365,cutoff=new Date(Date.now()-days*86400000).toISOString();
  const rows=await env.DB.prepare("SELECT id,object_key FROM sync_snapshot_backups WHERE created_at<? ORDER BY created_at LIMIT 100").bind(cutoff).all();
  for(const row of rows.results||[]){
    await env.BACKUPS.delete(row.object_key);
    await env.DB.prepare("DELETE FROM sync_snapshot_backups WHERE id=?").bind(row.id).run();
  }
}
async function createSession(env,user,request,mfaVerified){
  const token=randomToken(32),hash=await sha256Hex(token),now=nowIso(),expires=new Date(Date.now()+12*60*60*1000).toISOString();
  await env.DB.prepare("INSERT INTO app_sessions (id,user_id,token_hash,created_at,last_seen_at,expires_at,device_label,ip_hash,user_agent,mfa_verified) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(id(),user.id,hash,now,now,expires,String(request.headers.get("x-device-label")||"").slice(0,120),await sha256Hex(request.headers.get("cf-connecting-ip")||"unknown"),String(request.headers.get("user-agent")||"").slice(0,300),mfaVerified?1:0).run();
  await env.DB.prepare("UPDATE app_users SET last_login_at=?,updated_at=? WHERE id=?").bind(now,now,user.id).run();
  return {token,expires_at:expires};
}
async function loginThrottle(env,email,ip){
  const key=await sha256Hex(String(email||"").trim().toLowerCase()+"|"+String(ip||""));
  const row=await env.DB.prepare("SELECT failures,window_started_at,locked_until FROM app_login_attempts WHERE identity_key=?").bind(key).first();
  if(row&&row.locked_until&&Date.parse(row.locked_until)>Date.now())return {key,locked:true};
  if(row&&Date.now()-Date.parse(row.window_started_at)<15*60*1000&&Number(row.failures)>=5)return {key,locked:true};
  return {key,locked:false,row};
}
async function recordLoginFailure(env,throttle){
  const now=nowIso(),fresh=!throttle.row||Date.now()-Date.parse(throttle.row.window_started_at)>=15*60*1000;
  const failures=fresh?1:Number(throttle.row.failures)+1,locked=failures>=5?new Date(Date.now()+15*60*1000).toISOString():null;
  await env.DB.prepare("INSERT INTO app_login_attempts (identity_key,failures,window_started_at,locked_until) VALUES (?,?,?,?) ON CONFLICT(identity_key) DO UPDATE SET failures=excluded.failures,window_started_at=excluded.window_started_at,locked_until=excluded.locked_until")
    .bind(throttle.key,failures,fresh?now:throttle.row.window_started_at,locked).run();
  return locked;
}

export default {
  async fetch(request,env){
    const origin=request.headers.get("origin")||"";
    const send=(data,status=200)=>{
      const response=jsonReply(data,status);
      if(origin&&env.APP_ORIGIN&&origin===env.APP_ORIGIN){
        const headers=new Headers(response.headers);
        headers.set("access-control-allow-origin",origin);
        headers.set("access-control-allow-methods","GET, POST, OPTIONS");
        headers.set("access-control-allow-headers","Authorization, Content-Type, X-Bootstrap-Token, X-Device-Label");
        headers.set("access-control-max-age","600");
        headers.set("vary","Origin");
        return new Response(response.body,{status:response.status,headers});
      }
      return response;
    };
    if(request.method==="OPTIONS"){
      if(!origin||!env.APP_ORIGIN||origin!==env.APP_ORIGIN)return send({error:"Origin not allowed"},403);
      return new Response(null,{status:204,headers:{"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"Authorization, Content-Type, X-Bootstrap-Token, X-Device-Label","access-control-max-age":"600","vary":"Origin"}});
    }
    const url=new URL(request.url);

    if(!env.DB&&url.pathname.startsWith("/api/auth/"))return send({error:"Database binding is missing"},503);
    if(url.pathname==="/api/auth/bootstrap"&&request.method==="POST"){
      if(!env.BOOTSTRAP_TOKEN||!sameSecret(request.headers.get("x-bootstrap-token")||"",env.BOOTSTRAP_TOKEN))return send({error:"Bootstrap authorization failed"},403);
      const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM app_users").first();
      if(Number(count&&count.count)>0)return send({error:"Owner bootstrap has already been completed"},409);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const email=String(body.email||"").trim().toLowerCase(),displayName=String(body.display_name||"").trim();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!safeText(displayName,120)||typeof body.password!=="string"||body.password.length<12)return send({error:"Valid email, display name and password of at least 12 characters are required"},400);
      const pass=await hashPassword(body.password),user={id:id(),email,display_name:displayName,role:"owner",status:"active",mfa_enabled:0};
      const now=nowIso();
      await env.DB.prepare("INSERT INTO app_users (id,email,display_name,role,status,password_hash,password_salt,password_iterations,mfa_enabled,must_reset_password,created_at,updated_at,password_changed_at) VALUES (?,?,?,'owner','active',?,?,?,0,0,?,?,?)")
        .bind(user.id,email,displayName,pass.hash,pass.salt,pass.iterations,now,now,now).run();
      const session=await createSession(env,user,request,false);
      await auditSecurity(env,{userId:user.id,role:"owner",type:"owner.bootstrap",outcome:"success"});
      return send({ok:true,user:{id:user.id,email,display_name:displayName,role:"owner"},session_token:session.token,expires_at:session.expires_at,mfa_setup_required:true},201);
    }
    if(url.pathname==="/api/auth/login"&&request.method==="POST"){
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const email=String(body.email||"").trim().toLowerCase(),ip=request.headers.get("cf-connecting-ip")||"unknown";
      const throttle=await loginThrottle(env,email,ip);
      if(throttle.locked)return send({error:"Login temporarily unavailable. Try again later."},429);
      const user=await env.DB.prepare("SELECT id,email,display_name,role,status,password_hash,password_salt,password_iterations,mfa_enabled,mfa_secret_ciphertext,mfa_last_step FROM app_users WHERE email=? COLLATE NOCASE").bind(email).first();
      const stored=user?{hash:user.password_hash,salt:user.password_salt,iterations:user.password_iterations}:null;
      const valid=!!user&&user.status==="active"&&await verifyPassword(String(body.password||""),stored);
      if(!valid){
        await recordLoginFailure(env,throttle);
        await auditSecurity(env,{identityHash:throttle.key,type:"auth.login",outcome:"failure"});
        return send({error:"Email or password is incorrect"},401);
      }
      let mfaVerified=false;
      if(user.mfa_enabled===1){
        if(!env.MFA_ENCRYPTION_KEY)return send({error:"MFA service is not configured"},503);
        const secret=await decryptSecret(user.mfa_secret_ciphertext,env.MFA_ENCRYPTION_KEY);
        const matchedStep=await matchingTotpStep(secret,String(body.totp||""));
        let accepted=false;
        if(matchedStep!==null&&matchedStep>Number(user.mfa_last_step||0)){
          const consumed=await env.DB.prepare("UPDATE app_users SET mfa_last_step=? WHERE id=? AND mfa_last_step<?").bind(matchedStep,user.id,matchedStep).run();
          accepted=!!(consumed.meta&&consumed.meta.changes===1);
        }
        if(!accepted&&typeof body.recovery_code==="string"){
          const codeHash=await sha256Hex(body.recovery_code.trim().toUpperCase());
          const consumed=await env.DB.prepare("UPDATE app_recovery_codes SET used_at=? WHERE user_id=? AND code_hash=? AND used_at IS NULL").bind(nowIso(),user.id,codeHash).run();
          accepted=!!(consumed.meta&&consumed.meta.changes===1);
        }
        if(!accepted){await recordLoginFailure(env,throttle);await auditSecurity(env,{userId:user.id,role:user.role,type:"auth.mfa",outcome:"failure"});return send({error:"Email, password or authenticator code is incorrect"},401);}
        mfaVerified=true;
      }
      await env.DB.prepare("DELETE FROM app_login_attempts WHERE identity_key=?").bind(throttle.key).run();
      const session=await createSession(env,user,request,mfaVerified);
      await auditSecurity(env,{userId:user.id,role:user.role,type:"auth.login",outcome:"success"});
      return send({ok:true,user:{id:user.id,email:user.email,display_name:user.display_name,role:user.role,mfa_enabled:!!user.mfa_enabled},session_token:session.token,expires_at:session.expires_at,mfa_setup_required:["owner","accountant"].includes(user.role)&&!user.mfa_enabled});
    }
    if(url.pathname==="/api/auth/accept-invite"&&request.method==="POST"){
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const token=String(body.invite_token||""),tokenHash=await sha256Hex(token);
      const invite=await env.DB.prepare("SELECT id,email,role,expires_at,accepted_at,revoked_at FROM app_invites WHERE token_hash=?").bind(tokenHash).first();
      if(!invite||invite.accepted_at||invite.revoked_at||Date.parse(invite.expires_at)<=Date.now())return send({error:"Invitation is invalid or expired"},400);
      const displayName=String(body.display_name||"").trim();
      if(!safeText(displayName,120)||typeof body.password!=="string"||body.password.length<12)return send({error:"Display name and password of at least 12 characters are required"},400);
      const pass=await hashPassword(body.password),user={id:id(),email:invite.email,display_name:displayName,role:invite.role,status:"active",mfa_enabled:0},now=nowIso();
      try{
        await env.DB.prepare("INSERT INTO app_users (id,email,display_name,role,status,password_hash,password_salt,password_iterations,mfa_enabled,must_reset_password,created_at,updated_at,password_changed_at) VALUES (?,?,?,?, 'active',?,?,?,0,0,?,?,?)")
          .bind(user.id,user.email,user.display_name,user.role,pass.hash,pass.salt,pass.iterations,now,now,now).run();
      }catch{return send({error:"An account already exists for this invitation"},409);}
      await env.DB.prepare("UPDATE app_invites SET accepted_at=? WHERE id=? AND accepted_at IS NULL AND revoked_at IS NULL").bind(now,invite.id).run();
      const session=await createSession(env,user,request,false);
      await auditSecurity(env,{userId:user.id,role:user.role,type:"auth.invite.accept",outcome:"success"});
      return send({ok:true,user:{id:user.id,email:user.email,display_name:user.display_name,role:user.role},session_token:session.token,expires_at:session.expires_at,mfa_setup_required:["owner","accountant"].includes(user.role)},201);
    }
    if(url.pathname==="/api/auth/me"&&request.method==="GET"){
      const auth=await sessionFor(request,env,true);if(auth.error)return send({error:auth.error,code:auth.code},auth.status);
      return send({user:{id:auth.user.user_id,email:auth.user.email,display_name:auth.user.display_name,role:auth.user.role,mfa_enabled:!!auth.user.mfa_enabled,mfa_verified:!!auth.user.mfa_verified},permissions:auth.overrides});
    }
    if(url.pathname==="/api/auth/logout"&&request.method==="POST"){
      const auth=await sessionFor(request,env,true);if(auth.error)return send({error:auth.error},auth.status);
      await env.DB.prepare("UPDATE app_sessions SET revoked_at=? WHERE id=?").bind(nowIso(),auth.user.session_id).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:auth.user.role,type:"auth.logout",outcome:"success"});
      return send({ok:true});
    }
    if(url.pathname==="/api/auth/mfa/setup"&&request.method==="POST"){
      const auth=await sessionFor(request,env,true);if(auth.error)return send({error:auth.error},auth.status);
      if(!["owner","accountant"].includes(auth.user.role))return send({error:"MFA setup is only enabled for privileged financial accounts"},403);
      if(auth.user.mfa_enabled)return send({error:"MFA is already enabled for this account"},409);
      if(!env.MFA_ENCRYPTION_KEY)return send({error:"MFA encryption is not configured"},503);
      const secret=encodeBase32(randomBytes(20)),cipher=await encryptSecret(secret,env.MFA_ENCRYPTION_KEY),expires=new Date(Date.now()+10*60*1000).toISOString();
      await env.DB.prepare("UPDATE app_users SET mfa_pending_secret_ciphertext=?,mfa_setup_expires_at=?,updated_at=? WHERE id=?").bind(cipher,expires,nowIso(),auth.user.user_id).run();
      const label=encodeURIComponent("Prasad Business:"+auth.user.email),issuer=encodeURIComponent("Prasad Business");
      return send({ok:true,secret,otpauth_url:"otpauth://totp/"+label+"?secret="+secret+"&issuer="+issuer+"&algorithm=SHA1&digits=6&period=30",expires_at:expires});
    }
    if(url.pathname==="/api/auth/mfa/confirm"&&request.method==="POST"){
      const auth=await sessionFor(request,env,true);if(auth.error)return send({error:auth.error},auth.status);
      if(!["owner","accountant"].includes(auth.user.role)||!env.MFA_ENCRYPTION_KEY)return send({error:"MFA setup is unavailable"},403);
      const user=await env.DB.prepare("SELECT mfa_pending_secret_ciphertext,mfa_setup_expires_at,mfa_last_step FROM app_users WHERE id=?").bind(auth.user.user_id).first();
      if(!user||!user.mfa_pending_secret_ciphertext||Date.parse(user.mfa_setup_expires_at)<=Date.now())return send({error:"Start MFA setup again; the setup code expired"},409);
      const secret=await decryptSecret(user.mfa_pending_secret_ciphertext,env.MFA_ENCRYPTION_KEY);
      const confirmBody=await request.clone().json().catch(()=>({})),matchedStep=await matchingTotpStep(secret,String(confirmBody.totp||""));
      if(matchedStep===null||matchedStep<=Number(user.mfa_last_step||0))return send({error:"Authenticator code is invalid or already used"},401);
      const encrypted=await encryptSecret(secret,env.MFA_ENCRYPTION_KEY),codes=Array.from({length:10},()=>randomToken(9).toUpperCase()),now=nowIso();
      const enabled=await env.DB.prepare("UPDATE app_users SET mfa_secret_ciphertext=?,mfa_pending_secret_ciphertext=NULL,mfa_setup_expires_at=NULL,mfa_enabled=1,mfa_last_step=?,updated_at=? WHERE id=? AND mfa_enabled=0 AND mfa_last_step<?").bind(encrypted,matchedStep,now,auth.user.user_id,matchedStep).run();
      if(!enabled.meta||enabled.meta.changes!==1)return send({error:"MFA setup was already completed in another session; sign in again"},409);
      await env.DB.prepare("UPDATE app_sessions SET mfa_verified=1 WHERE id=?").bind(auth.user.session_id).run();
      for(const code of codes)await env.DB.prepare("INSERT INTO app_recovery_codes (user_id,code_hash,created_at) VALUES (?,?,?)").bind(auth.user.user_id,await sha256Hex(code),now).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:"owner",type:"auth.mfa.enable",outcome:"success"});
      return send({ok:true,mfa_enabled:true,recovery_codes:codes});
    }
    if(url.pathname==="/api/auth/invites"&&request.method==="POST"){
      const auth=await requirePermission(request,env,"users.manage");if(auth.error)return send({error:auth.error},auth.status);
      if(auth.user.role!=="owner")return send({error:"Only the owner can invite users"},403);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const email=String(body.email||"").trim().toLowerCase(),role=String(body.role||"");
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!["accountant","ca","manager","worker"].includes(role))return send({error:"Valid email and permitted role are required"},400);
      const token=randomToken(32),now=nowIso(),expires=new Date(Date.now()+72*60*60*1000).toISOString();
      await env.DB.prepare("INSERT INTO app_invites (id,email,role,token_hash,created_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?)").bind(id(),email,role,await sha256Hex(token),auth.user.user_id,now,expires).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:"owner",type:"auth.invite.create",outcome:"success",metadata:{email,role}});
      return send({ok:true,email,role,invite_token:token,expires_at:expires},201);
    }
    if(url.pathname==="/api/auth/users"&&request.method==="GET"){
      const auth=await requirePermission(request,env,"users.manage");if(auth.error)return send({error:auth.error},auth.status);
      if(auth.user.role!=="owner")return send({error:"Only the owner can view user administration"},403);
      const users=await env.DB.prepare("SELECT id,email,display_name,role,status,mfa_enabled,created_at,last_login_at FROM app_users ORDER BY created_at").all();
      return send({users:users.results||[]});
    }
    const permissionMatch=url.pathname.match(/^\/api\/auth\/users\/([^/]+)\/permissions$/);
    if(permissionMatch&&request.method==="POST"){
      const auth=await requirePermission(request,env,"users.manage");if(auth.error)return send({error:auth.error},auth.status);
      if(auth.user.role!=="owner")return send({error:"Only the owner can change permissions"},403);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      if(!safeText(body.permission,100)||typeof body.granted!=="boolean")return send({error:"Permission and boolean granted value are required"},400);
      const target=await env.DB.prepare("SELECT id,role FROM app_users WHERE id=?").bind(permissionMatch[1]).first();
      if(!target||target.role==="owner")return send({error:"Target user is unavailable"},404);
      await env.DB.prepare("INSERT INTO app_user_permissions (user_id,permission,granted,updated_by,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id,permission) DO UPDATE SET granted=excluded.granted,updated_by=excluded.updated_by,updated_at=excluded.updated_at")
        .bind(target.id,body.permission,body.granted?1:0,auth.user.user_id,nowIso()).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:"owner",type:"auth.permission.change",outcome:"success",resourceId:target.id,metadata:{permission:body.permission,granted:body.granted}});
      return send({ok:true});
    }
    const sessionsMatch=url.pathname.match(/^\/api\/auth\/users\/([^/]+)\/sessions$/);
    if(sessionsMatch&&request.method==="GET"){
      const auth=await requirePermission(request,env,"users.manage");if(auth.error)return send({error:auth.error},auth.status);
      if(auth.user.role!=="owner")return send({error:"Only the owner can inspect user sessions"},403);
      const target=await env.DB.prepare("SELECT id FROM app_users WHERE id=?").bind(sessionsMatch[1]).first();
      if(!target)return send({error:"Target user not found"},404);
      const sessions=await env.DB.prepare("SELECT id,device_label,created_at,last_seen_at,expires_at,revoked_at,mfa_verified FROM app_sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(target.id).all();
      return send({sessions:sessions.results||[]});
    }
    const revokeSessionsMatch=url.pathname.match(/^\/api\/auth\/users\/([^/]+)\/sessions\/revoke$/);
    if(revokeSessionsMatch&&request.method==="POST"){
      const auth=await requirePermission(request,env,"users.manage");if(auth.error)return send({error:auth.error},auth.status);
      if(auth.user.role!=="owner")return send({error:"Only the owner can revoke user sessions"},403);
      const target=await env.DB.prepare("SELECT id FROM app_users WHERE id=?").bind(revokeSessionsMatch[1]).first();
      if(!target)return send({error:"Target user not found"},404);
      const now=nowIso(),result=await env.DB.prepare("UPDATE app_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(now,target.id).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:"owner",type:"auth.sessions.revoke",outcome:"success",resourceId:target.id,metadata:{revoked:Number(result.meta&&result.meta.changes||0)}});
      return send({ok:true,revoked:Number(result.meta&&result.meta.changes||0)});
    }
    const statusMatch=url.pathname.match(/^\/api\/auth\/users\/([^/]+)\/status$/);
    if(statusMatch&&request.method==="POST"){
      const auth=await requirePermission(request,env,"users.manage");if(auth.error)return send({error:auth.error},auth.status);
      if(auth.user.role!=="owner")return send({error:"Only the owner can suspend users"},403);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      if(!["active","suspended"].includes(body.status))return send({error:"Status must be active or suspended"},400);
      const target=await env.DB.prepare("SELECT id,role FROM app_users WHERE id=?").bind(statusMatch[1]).first();
      if(!target||target.role==="owner")return send({error:"Target user is unavailable"},404);
      await env.DB.prepare("UPDATE app_users SET status=?,updated_at=? WHERE id=?").bind(body.status,nowIso(),target.id).run();
      if(body.status==="suspended")await env.DB.prepare("UPDATE app_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(nowIso(),target.id).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:"owner",type:"auth.user.status",outcome:"success",resourceId:target.id,metadata:{status:body.status}});
      return send({ok:true});
    }
    if(url.pathname==="/api/auth/change-password"&&request.method==="POST"){
      const auth=await sessionFor(request,env,false);if(auth.error)return send({error:auth.error},auth.status);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const user=await env.DB.prepare("SELECT password_hash,password_salt,password_iterations FROM app_users WHERE id=?").bind(auth.user.user_id).first();
      if(!await verifyPassword(String(body.current_password||""),{hash:user.password_hash,salt:user.password_salt,iterations:user.password_iterations}))return send({error:"Current password is incorrect"},401);
      if(typeof body.new_password!=="string"||body.new_password.length<12)return send({error:"New password must be at least 12 characters"},400);
      const pass=await hashPassword(body.new_password),now=nowIso();
      await env.DB.prepare("UPDATE app_users SET password_hash=?,password_salt=?,password_iterations=?,password_changed_at=?,updated_at=? WHERE id=?").bind(pass.hash,pass.salt,pass.iterations,now,now,auth.user.user_id).run();
      await env.DB.prepare("UPDATE app_sessions SET revoked_at=? WHERE user_id=? AND id<>? AND revoked_at IS NULL").bind(now,auth.user.user_id,auth.user.session_id).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:auth.user.role,type:"auth.password.change",outcome:"success"});
      return send({ok:true});
    }
    if(request.method==="GET"&&url.pathname==="/health")return send({ok:true,service:"Prasad Business API",whatsapp:"server integration foundation; requires Meta credentials and customer consent"});
    if(url.pathname==="/api/whatsapp/webhook"&&request.method==="GET"){
      const mode=url.searchParams.get("hub.mode"),token=url.searchParams.get("hub.verify_token"),challenge=url.searchParams.get("hub.challenge");
      if(mode==="subscribe"&&env.WHATSAPP_VERIFY_TOKEN&&token===env.WHATSAPP_VERIFY_TOKEN)return new Response(challenge||"",{status:200,headers:{"content-type":"text/plain"}});
      return send({error:"Webhook verification failed"},403);
    }
    if(url.pathname==="/api/whatsapp/webhook"&&request.method==="POST"){
      if(!env.WHATSAPP_APP_SECRET||!env.DB)return send({error:"Webhook is not configured"},503);
      const raw=await request.text();
      const signature=(request.headers.get("x-hub-signature-256")||"").replace(/^sha256=/,"");
      const expected=await hmacHex(env.WHATSAPP_APP_SECRET,raw);
      if(!constantTimeEqual(signature,expected))return send({error:"Invalid webhook signature"},401);
      let body;try{body=JSON.parse(raw);}catch{return send({error:"Invalid JSON"},400);}
      for(const entry of body.entry||[])for(const change of entry.changes||[]){
        const value=change.value||{};
        for(const status of value.statuses||[]){
          const state=["sent","delivered","read","failed"].includes(status.status)?status.status:"unknown";
          await env.DB.prepare("UPDATE wa_reminder_jobs SET status=?,provider_response=?,updated_at=? WHERE provider_message_id=?").bind(state,JSON.stringify(status).slice(0,4000),new Date().toISOString(),status.id).run();
        }
        for(const message of value.messages||[]){
          const bodyText=String(message.text&&message.text.body||"").trim().toUpperCase();
          if(["STOP","UNSUBSCRIBE","OPT OUT","OPTOUT"].includes(bodyText)){
            const waId=String(message.from||"");
            await env.DB.prepare("UPDATE wa_customer_contacts SET opted_in=0,consent_updated_at=? WHERE phone_e164=?").bind(new Date().toISOString(),waId).run();
          }
        }
      }
      return send({ok:true});
    }
    if(!["POST","GET"].includes(request.method))return send({error:"Method not allowed"},405);
    const backupRestoreMatch=url.pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
    const allowedPath=url.pathname==="/api/sync"||url.pathname==="/api/latest"||url.pathname==="/api/backups"||!!backupRestoreMatch||url.pathname==="/api/whatsapp/consent"||url.pathname==="/api/whatsapp/reminders";
    if(!allowedPath)return send({error:"Not found"},404);
    if(!env.DB)return send({error:"Database binding is missing"},503);
    let requestAuth=null;
    if(url.pathname.startsWith("/api/whatsapp/")){
      if(!await authorized(request,env,"WHATSAPP_SERVICE_TOKEN"))return send({error:"Unauthorized"},401);
    }else{
      const permission=backupRestoreMatch?"backups.restore":url.pathname==="/api/backups"?(request.method==="GET"?"backups.read":"backups.write"):(request.method==="POST"?"data.sync":"data.read");
      requestAuth=await requirePermission(request,env,permission);
      if(requestAuth.error)return send({error:requestAuth.error,code:requestAuth.code},requestAuth.status);
    }
    if(request.method==="GET"&&url.pathname==="/api/backups"){
      const auth=await requirePermission(request,env,"backups.read");if(auth.error)return send({error:auth.error},auth.status);
      const key=url.searchParams.get("company_key");if(!validKey(key))return send({error:"A valid company_key is required"},400);
      const rows=await env.DB.prepare("SELECT id,company_key,payload_sha256,size_bytes,reason,created_at,restored_at FROM sync_snapshot_backups WHERE company_key=? ORDER BY created_at DESC LIMIT 100").bind(key).all();
      return send({backups:rows.results||[],retention_days:(Number.isFinite(Number(env.BACKUP_RETENTION_DAYS||365))?Math.max(30,Math.min(3650,Number(env.BACKUP_RETENTION_DAYS||365))):365)});
    }
    if(request.method==="POST"&&url.pathname==="/api/backups"){
      const auth=await requirePermission(request,env,"backups.write");if(auth.error)return send({error:auth.error},auth.status);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      if(!validKey(body.company_key))return send({error:"A valid company_key is required"},400);
      const row=await env.DB.prepare("SELECT encrypted_payload FROM sync_snapshots WHERE company_key=?").bind(body.company_key).first();
      if(!row)return send({error:"No current encrypted snapshot exists for this company"},404);
      if(!env.BACKUPS)return send({error:"Independent R2 backup storage is not configured"},503);
      try{const backup=await storeSnapshotBackup(env,body.company_key,row.encrypted_payload,"manual",auth.user.user_id);await auditSecurity(env,{userId:auth.user.user_id,role:auth.user.role,type:"backup.create",outcome:"success",metadata:{backupId:backup.id,companyKey:body.company_key}});return send({ok:true,backup},201);}
      catch(error){return send({error:"Backup could not be stored; no snapshot was changed",detail:String(error).slice(0,300)},503);}
    }
    if(backupRestoreMatch&&request.method==="POST"){
      const auth=await requirePermission(request,env,"backups.restore");if(auth.error)return send({error:auth.error},auth.status);
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      if(body.confirm!==true||!validKey(body.company_key))return send({error:"Explicit confirmation and a valid company_key are required"},400);
      if(!env.BACKUPS)return send({error:"Independent R2 backup storage is not configured"},503);
      const backup=await env.DB.prepare("SELECT id,company_key,object_key,payload_sha256 FROM sync_snapshot_backups WHERE id=? AND company_key=?").bind(backupRestoreMatch[1],body.company_key).first();
      if(!backup)return send({error:"Backup was not found for this company"},404);
      const current=await env.DB.prepare("SELECT encrypted_payload FROM sync_snapshots WHERE company_key=?").bind(body.company_key).first();
      if(current){try{await storeSnapshotBackup(env,body.company_key,current.encrypted_payload,"pre-restore",auth.user.user_id);}catch(error){return send({error:"Pre-restore safety backup failed; restore was cancelled",detail:String(error).slice(0,300)},503);}}
      const object=await env.BACKUPS.get(backup.object_key);if(!object)return send({error:"Backup object is missing from R2; restore was cancelled"},503);
      const payload=await object.text();
      if(typeof payload!=="string"||payload.length<16||payload.length>1300000||!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)||await sha256Hex(payload)!==backup.payload_sha256)return send({error:"Backup integrity validation failed; restore was cancelled"},422);
      const now=nowIso();
      await env.DB.prepare("INSERT INTO sync_snapshots (company_key,encrypted_payload,synced_at) VALUES (?,?,?) ON CONFLICT(company_key) DO UPDATE SET encrypted_payload=excluded.encrypted_payload,synced_at=excluded.synced_at").bind(body.company_key,payload,now).run();
      await env.DB.prepare("UPDATE sync_snapshot_backups SET restored_at=? WHERE id=?").bind(now,backup.id).run();
      await auditSecurity(env,{userId:auth.user.user_id,role:auth.user.role,type:"backup.restore",outcome:"success",resourceId:backup.id,metadata:{companyKey:body.company_key}});
      return send({ok:true,restored_backup_id:backup.id,restored_at:now});
    }
    if(request.method==="POST"&&url.pathname==="/api/sync"){
      const length=Number(request.headers.get("content-length")||0);
      if(length>1400000)return send({error:"Payload too large"},413);
      let raw;try{raw=await request.text();}catch{return send({error:"Invalid request body"},400);}
      if(raw.length>1400000)return send({error:"Payload too large"},413);
      let body;try{body=JSON.parse(raw);}catch{return send({error:"Invalid JSON"},400);}
      const {company_key,encrypted_payload}=body||{};
      if(!validKey(company_key))return send({error:"company_key must be a SHA-256 hex identifier"},400);
      if(typeof encrypted_payload!=="string"||encrypted_payload.length<16||encrypted_payload.length>1300000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encrypted_payload))return send({error:"encrypted_payload must be base64 ciphertext within the size limit"},400);
      if(!env.BACKUPS)return send({error:"Independent R2 backup storage is not configured; sync was not saved"},503);
      let backup;try{backup=await storeSnapshotBackup(env,company_key,encrypted_payload,"sync-version",requestAuth&&requestAuth.user.user_id||null);}catch(error){return send({error:"Backup storage failed; sync was not saved",detail:String(error).slice(0,300)},503);}
      const now=nowIso();
      await env.DB.prepare("INSERT INTO sync_snapshots (company_key, encrypted_payload, synced_at) VALUES (?, ?, ?) ON CONFLICT(company_key) DO UPDATE SET encrypted_payload=excluded.encrypted_payload, synced_at=excluded.synced_at").bind(company_key,encrypted_payload,now).run();
      await auditSecurity(env,{userId:requestAuth&&requestAuth.user.user_id,role:requestAuth&&requestAuth.user.role,type:"data.sync",outcome:"success",metadata:{companyKey:company_key,backupId:backup.id}});
      return send({ok:true,synced_at:now,stored:"ciphertext",backup_id:backup.id});
    }
    if(request.method==="GET"&&url.pathname==="/api/latest"){
      const key=url.searchParams.get("company_key");
      if(!validKey(key))return send({error:"A valid company_key is required"},400);
      const row=await env.DB.prepare("SELECT encrypted_payload, synced_at FROM sync_snapshots WHERE company_key=?").bind(key).first();
      if(!row)return send({found:false});
      return send({found:true,encrypted_payload:row.encrypted_payload,synced_at:row.synced_at});
    }
    if(request.method==="POST"&&url.pathname==="/api/whatsapp/consent"){
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const {customer_ref,phone_e164,opted_in,consent_source}=body||{};
      if(!safeText(customer_ref,120)||!validPhone(phone_e164)||typeof opted_in!=="boolean")return send({error:"customer_ref, valid E.164 phone digits and opted_in boolean are required"},400);
      if(opted_in&&!safeText(consent_source,300))return send({error:"Record the source of customer opt-in before enabling reminders"},400);
      const now=new Date().toISOString();
      await env.DB.prepare("INSERT INTO wa_customer_contacts (customer_ref,phone_e164,opted_in,consent_source,consent_updated_at) VALUES (?,?,?,?,?) ON CONFLICT(customer_ref) DO UPDATE SET phone_e164=excluded.phone_e164,opted_in=excluded.opted_in,consent_source=excluded.consent_source,consent_updated_at=excluded.consent_updated_at").bind(customer_ref,phone_e164,opted_in?1:0,opted_in?consent_source:"customer opt-out",now).run();
      if(!opted_in)await env.DB.prepare("UPDATE wa_reminder_jobs SET status='cancelled',updated_at=? WHERE customer_ref=? AND status='queued'").bind(now,customer_ref).run();
      return send({ok:true,customer_ref,opted_in});
    }
    if(request.method==="POST"&&url.pathname==="/api/whatsapp/reminders"){
      let body;try{body=await request.json();}catch{return send({error:"Invalid JSON"},400);}
      const {reminder_id,customer_ref,invoice_ref,stage,template_name,language_code,parameters,scheduled_at}=body||{};
      if(!safeText(reminder_id,160)||!safeText(customer_ref,120)||!safeText(invoice_ref,120)||!safeText(stage,40)||!safeText(template_name,120)||!safeText(language_code,20)||!Array.isArray(parameters)||parameters.length>10||!parameters.every(v=>(typeof v==="string"||typeof v==="number")&&String(v).length<=500))return send({error:"Invalid reminder fields or template parameters"},400);
      const contact=await env.DB.prepare("SELECT opted_in FROM wa_customer_contacts WHERE customer_ref=?").bind(customer_ref).first();
      if(!contact||contact.opted_in!==1)return send({error:"Customer has not opted in to WhatsApp reminders"},409);
      const when=scheduled_at?new Date(scheduled_at):new Date();
      if(Number.isNaN(when.getTime()))return send({error:"Invalid scheduled_at"},400);
      const now=new Date().toISOString();
      try{
        await env.DB.prepare("INSERT INTO wa_reminder_jobs (id,customer_ref,invoice_ref,stage,template_name,language_code,parameters_json,status,scheduled_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'queued',?,?,?)").bind(reminder_id,customer_ref,invoice_ref,stage,template_name,language_code,JSON.stringify(parameters),when.toISOString(),now,now).run();
      }catch(error){
        if(String(error).toLowerCase().includes("unique"))return send({ok:true,duplicate:true,reminder_id});
        throw error;
      }
      return send({ok:true,queued:true,reminder_id,status:"queued"},202);
    }
    return send({error:"Not found"},404);
  },
  async scheduled(event,env,ctx){ctx.waitUntil(Promise.all([processWhatsAppQueue(env),cleanupSnapshotBackups(env)]));}
};
