(function(root){
 'use strict';
 function normalizeDate(value){
  const raw=String(value||'').trim();
  let iso='';
  if(/^\d{8}$/.test(raw))iso=raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8);
  else if(/^\d{4}-\d{2}-\d{2}$/.test(raw))iso=raw;
  if(!iso)return '';
  const [y,m,d]=iso.split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));
  return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?iso:'';
 }
 function voucherKey(v){
  const date=normalizeDate(v&&v.date),type=String(v&&v.type||'').trim().toLowerCase(),number=String(v&&v.number||'').trim().toLowerCase();
  if(!date||!type||!number)return '';
  return [date,type,number].join('|');
 }
 function dedupeVouchers(vouchers){
  const seen=new Map(),unique=[],duplicates=[];
  (Array.isArray(vouchers)?vouchers:[]).forEach(v=>{
   const key=voucherKey(v);
   if(!key){unique.push(v);return;}
   if(seen.has(key))duplicates.push({key,first:seen.get(key).sourceFile||'',duplicate:v.sourceFile||'',firstIndex:seen.get(key).sourceIndex||null,duplicateIndex:v.sourceIndex||null});
   else{seen.set(key,v);unique.push(v);}
  });
  return {unique,duplicates};
 }
 const api={normalizeDate,voucherKey,dedupeVouchers};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 root.PrasadTallyImportCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
