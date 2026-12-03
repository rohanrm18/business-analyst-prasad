/* Read-only purchase-bill reconciliation across procurement and supplier settlement. */
(function(root){
'use strict';
const n=v=>Number(v||0), s=v=>String(v??'').trim(), key=v=>s(v).toLowerCase(), round=v=>Math.round((n(v)+Number.EPSILON)*100)/100;
function audit(x){
 x=x||{};const pos=x.purchaseOrders||[],grns=x.grns||[],bills=x.bills||[],payments=x.payments||[],poPayments=x.poSupplierPayments||[],suppliers=x.suppliers||[],tds=x.tdsEntries||[],advances=x.advancePayments||[],allocations=x.advanceAllocations||[],returns=x.purchaseReturns||[],notes=x.debitNotes||[],issues=[],rows=[];
 const poById=new Map(pos.map(p=>[String(p.id),p])), billById=new Map(bills.map(b=>[String(b.id),b]));
 const returnIds=new Set(), validReturns=[], debitReturnIds=new Set(), linkedNotes=new Map();
 returns.forEach(r=>{
  const rid=String(r.id||''),bill=billById.get(String(r.billId||'')),amount=Number(r.amount);
  if(!rid||returnIds.has(rid))issues.push({area:'Purchase return',code:rid?'duplicate-return-id':'missing-return-id',id:rid});
  if(rid)returnIds.add(rid);
  if(String(r.status||'').toLowerCase()!=='approved')return;
  if(!bill)issues.push({area:'Purchase return',code:'approved-return-missing-bill',id:rid,billId:r.billId});
  if(!Number.isFinite(amount)||amount<=0)issues.push({area:'Purchase return',code:'invalid-approved-return-amount',id:rid,amount:r.amount});
  if(bill&&r.supplier&&key(r.supplier)!==key(bill.supplier))issues.push({area:'Purchase return',code:'return-supplier-bill-mismatch',id:rid,billId:bill.id});
  if(bill&&Number.isFinite(amount)&&amount>0&&(!r.supplier||key(r.supplier)===key(bill.supplier)))validReturns.push(r);
 });
 notes.forEach(note=>{
  if(!note.returnId)return;
  const rid=String(note.returnId),group=linkedNotes.get(rid)||[];
  group.push(note);linkedNotes.set(rid,group);
  if(!returnIds.has(rid))issues.push({area:'Supplier debit note',code:'debit-note-return-not-found',id:note.id,returnId:rid});
 });
 linkedNotes.forEach((group,rid)=>{
  if(group.length>1){group.forEach(note=>issues.push({area:'Supplier debit note',code:'multiple-debit-notes-for-same-return',id:note.id,returnId:rid}));return;}
  const note=group[0],ret=returns.find(r=>String(r.id)===rid),bill=ret&&billById.get(String(ret.billId||''));
  if(String(note.status)!=='Adjusted')return;
  if(!ret||!bill||String(note.billId||'')!==String(ret.billId||'')){
   issues.push({area:'Supplier debit note',code:'debit-note-return-bill-mismatch',id:note.id,returnId:rid,billId:note.billId});return;
  }
  if(note.supplier&&key(note.supplier)!==key(bill.supplier)){
   issues.push({area:'Supplier debit note',code:'debit-note-return-supplier-mismatch',id:note.id,returnId:rid});return;
  }
  if(ret.supplierId&&note.supplierId&&String(ret.supplierId)!==String(note.supplierId)){
   issues.push({area:'Supplier debit note',code:'debit-note-return-supplier-id-mismatch',id:note.id,returnId:rid});return;
  }
  if(ret.sourcePoId&&String(ret.sourcePoId)!==String(bill.poId||'')){
   issues.push({area:'Supplier debit note',code:'debit-note-return-po-mismatch',id:note.id,returnId:rid});return;
  }
  if(!Number.isFinite(Number(note.amount))||Number(note.amount)<=0){
   issues.push({area:'Supplier debit note',code:'invalid-adjusted-debit-note-amount',id:note.id,returnId:rid});return;
  }
  debitReturnIds.add(rid);
 });
 const duplicateKeys=new Map();
 const allocationIds=new Set(), validAllocations=[];
 allocations.forEach(a=>{
  const aid=String(a.id||''),duplicateId=!!aid&&allocationIds.has(aid),adv=advances.find(v=>String(v.id)===String(a.paymentId)),bill=bills.find(v=>String(v.id)===String(a.billId));
  if(!aid||allocationIds.has(aid))issues.push({area:'Supplier advance',code:aid?'duplicate-allocation-id':'missing-allocation-id',id:aid});
  if(aid)allocationIds.add(aid);
  const amount=Number(a.amount);
  if(!Number.isFinite(amount)||amount<=0)issues.push({area:'Supplier advance',code:'invalid-allocation-amount',id:aid,amount:a.amount});
  if(!adv)issues.push({area:'Supplier advance',code:'allocation-missing-advance',id:aid});
  if(!bill)issues.push({area:'Supplier advance',code:'allocation-missing-bill',id:aid,billId:a.billId});
  if(adv&&bill){
   if(key(adv.supplier)!==key(bill.supplier))issues.push({area:'Supplier advance',code:'allocation-supplier-bill-mismatch',id:aid});
   const po=pos.find(v=>String(v.id)===String(bill.poId));
   const ref=key(adv.poReference||adv.poId);
   if(!po||!ref||![key(po.id),key(po.number)].includes(ref))issues.push({area:'Supplier advance',code:'allocation-po-reference-mismatch',id:aid,billId:bill.id});
   if(String(a.poId||'')!==String(bill.poId||''))issues.push({area:'Supplier advance',code:'allocation-po-bill-mismatch',id:aid,billId:bill.id});
   if(!['posted','already-posted'].includes(String(a.accountingPosting||'')))issues.push({area:'Supplier advance',code:'allocation-journal-not-confirmed',id:aid});
   if(Number.isFinite(amount)&&amount>0&&key(adv.supplier)===key(bill.supplier)&&po&&ref&&[key(po.id),key(po.number)].includes(ref)&&String(a.poId||'')===String(bill.poId||'')&&['posted','already-posted'].includes(String(a.accountingPosting||''))&&!duplicateId)validAllocations.push(a);
  }
 });
 bills.forEach(b=>{const k=key(b.supplier)+'|'+key(b.invoiceNo);if(key(b.invoiceNo)){const a=duplicateKeys.get(k)||[];a.push(b.id);duplicateKeys.set(k,a)}});
 duplicateKeys.forEach(ids=>{if(ids.length>1)issues.push({area:'Purchase bill',code:'duplicate-supplier-invoice-number',ids})});
 const linkedGrnPo=new Set(grns.map(g=>String(g.poId)));
 bills.forEach(b=>{
  const id=String(b.id||''),po=poById.get(String(b.poId||'')),billPayments=payments.filter(p=>String(p.billId)===id);
  if(!id)issues.push({area:'Purchase bill',code:'missing-bill-id',id});
  if(!s(b.supplier)||!s(b.invoiceNo)||!Number.isFinite(Number(b.total))||Number(b.total)<=0)issues.push({area:'Purchase bill',code:'invalid-bill-supplier-number-or-total',id});
  if(!b.poId||!po)issues.push({area:'Purchase bill',code:'bill-missing-valid-po-link',id});
  else if(key(po.supplier||po.vendor)!==key(b.supplier))issues.push({area:'Purchase bill',code:'bill-po-supplier-mismatch',id,poId:po.id});
  if(po&&Array.isArray(b.items)){
   const mapped=b.items.filter(v=>v.poLineIndex!==null&&v.poLineIndex!==undefined&&Number.isInteger(Number(v.poLineIndex))&&Number(v.poLineIndex)>=0&&Number(v.poLineIndex)<(po.lines||[]).length).length;
   const described=b.items.filter(v=>v.description||v.qty||v.rate).length;
   if(described>mapped)issues.push({area:'Purchase bill',code:'bill-has-unmapped-po-lines',id});
  }
  if(po&&(po.lines||[]).length&&bills.find(v=>String(v.poId)===String(po.id)&&key(v.supplier)===key(b.supplier))?.id===b.id){
   (po.lines||[]).forEach((line,lineIndex)=>{
    const linkedItems=bills.filter(v=>String(v.poId)===String(po.id)&&key(v.supplier)===key(b.supplier)).flatMap(v=>(v.items||[]).filter(it=>it.poLineIndex!==null&&it.poLineIndex!==undefined&&Number(it.poLineIndex)===lineIndex));
    const billedQty=linkedItems.reduce((a,it)=>a+n(it.qty),0),acceptedQty=grns.filter(g=>String(g.poId)===String(po.id)&&Number(g.lineIndex)===lineIndex).reduce((a,g)=>a+n(g.accepted),0);
    if(billedQty>acceptedQty+.001)issues.push({area:'Purchase bill',code:'billed-quantity-exceeds-qc-accepted',id,poId:po.id,lineIndex,billedQty,acceptedQty});
    if(linkedItems.length&&billedQty>0){const rate=linkedItems.reduce((a,it)=>a+n(it.qty)*n(it.rate),0)/billedQty;if(Math.abs(rate-n(line.rate))>.01)issues.push({area:'Purchase bill',code:'bill-rate-differs-from-po',id,poId:po.id,lineIndex,poRate:n(line.rate),billRate:round(rate)});}
   });
  }
  const billGrns=grns.filter(g=>String(g.poId)===String(b.poId));
  if(b.poId&&po&&!billGrns.length)issues.push({area:'Purchase bill',code:'linked-po-has-no-grn',id,poId:b.poId});
  const cash=round(billPayments.reduce((a,p)=>a+n(p.amountPaid),0)),withheld=round(billPayments.reduce((a,p)=>a+n(p.tdsWithheld),0));
  const allocated=round(validAllocations.filter(a=>String(a.billId)===id).reduce((a,v)=>a+n(v.amount),0));
  const approvedReturns=round(validReturns.filter(r=>String(r.billId)===id&&!debitReturnIds.has(String(r.id))).reduce((a,v)=>a+n(v.amount),0));
  const adjustedCredits=round(notes.filter(v=>String(v.billId)===id&&v.status==='Adjusted'&&!v.returnId).reduce((a,v)=>a+n(v.amount),0)+notes.filter(v=>String(v.billId)===id&&v.status==='Adjusted'&&v.returnId&&debitReturnIds.has(String(v.returnId))).reduce((a,v)=>a+n(v.amount),0));
  const total=round(b.total),settled=round(cash+withheld+allocated+approvedReturns+adjustedCredits),due=round(total-settled);
  if(settled>total+.009)issues.push({area:'Purchase bill',code:'bill-settlements-exceed-total',id,total,settled});
  billPayments.forEach(p=>{if(key(p.supplier)!==key(b.supplier))issues.push({area:'Supplier payment',code:'payment-supplier-mismatch',id:p.id,billId:id});if(n(p.amountPaid)<0||n(p.tdsWithheld)<0)issues.push({area:'Supplier payment',code:'negative-payment-or-tds',id:p.id});});
  const billAllocations=validAllocations.filter(a=>String(a.billId)===id);
  billAllocations.forEach(a=>{const adv=advances.find(v=>String(v.id)===String(a.paymentId));if(!adv)issues.push({area:'Supplier advance',code:'allocation-missing-advance',id:a.id});else {if(key(adv.supplier)!==key(b.supplier))issues.push({area:'Supplier advance',code:'allocation-supplier-mismatch',id:a.id});if(String(a.poId||'')!==String(b.poId||''))issues.push({area:'Supplier advance',code:'allocation-po-bill-mismatch',id:a.id,billId:id});const linkedPo=pos.find(v=>String(v.id)===String(b.poId));const ref=key(adv.poReference||adv.poId);if(linkedPo&&ref&&ref!==key(linkedPo.id)&&ref!==key(linkedPo.number))issues.push({area:'Supplier advance',code:'advance-po-reference-mismatch',id:adv.id,poId:linkedPo.id});if(linkedPo&&!ref)issues.push({area:'Supplier advance',code:'advance-missing-po-reference',id:adv.id});}});

  rows.push({billId:id,supplier:s(b.supplier),invoiceNo:s(b.invoiceNo),poId:s(b.poId),grnCount:billGrns.length,total,cash,tds:withheld,advance:allocated,returns:approvedReturns,debitNotes:adjustedCredits,settled,due});
 });
 grns.forEach(g=>{if(!bills.some(b=>String(b.poId)===String(g.poId)))issues.push({area:'GRN',code:'grn-po-has-no-purchase-bill',id:g.id,poId:g.poId})});
 const poPaymentRefs=new Set(),poPaymentTotals=new Map();
 poPayments.forEach(p=>{
  const id=String(p.id||''),sid=String(p.supplierId||''),amount=Number(p.amount);
  if(!id||!sid||!Number.isFinite(amount)||amount<=0)issues.push({area:'PO supplier payment',code:'invalid-po-payment-id-supplier-or-amount',id});
  const ref=key(p.reference),refKey=sid+'|'+ref;
  if(ref&&poPaymentRefs.has(refKey))issues.push({area:'PO supplier payment',code:'duplicate-po-payment-reference',id});
  if(ref)poPaymentRefs.add(refKey);
  const master=suppliers.find(v=>String(v.id)===sid);
  if(!master)issues.push({area:'PO supplier payment',code:'po-payment-missing-supplier-master',id});
  else if(key(master.name)!==key(p.supplier))issues.push({area:'PO supplier payment',code:'po-payment-supplier-name-mismatch',id});
  const prior=poPaymentTotals.get(sid)||{supplier:s(p.supplier),amount:0,count:0};prior.amount=round(prior.amount+n(p.amount));prior.count++;poPaymentTotals.set(sid,prior);
 });
 const tdsPaymentIds=new Set();
 tds.forEach(t=>{if(!t.paymentId)return;const p=payments.find(v=>String(v.id)===String(t.paymentId));if(!p)issues.push({area:'TDS',code:'tds-entry-missing-payment',id:t.id});else{if(tdsPaymentIds.has(String(t.paymentId)))issues.push({area:'TDS',code:'duplicate-tds-entry-for-payment',id:t.id});tdsPaymentIds.add(String(t.paymentId));if(Math.abs(n(t.tds)-n(p.tdsWithheld))>.009)issues.push({area:'TDS',code:'tds-entry-payment-amount-mismatch',id:t.id});if(String(t.billId||'')!==String(p.billId||''))issues.push({area:'TDS',code:'tds-entry-bill-mismatch',id:t.id});}});
 let advanceAllocated=0,advanceUnallocated=0;
 advances.forEach(a=>{const used=round(validAllocations.filter(v=>String(v.paymentId)===String(a.id)).reduce((z,v)=>z+n(v.amount),0));advanceAllocated=round(advanceAllocated+used);advanceUnallocated=round(advanceUnallocated+Math.max(0,n(a.amount)-used));if(used>n(a.amount)+.009)issues.push({area:'Supplier advance',code:'advance-overallocated',id:a.id,amount:n(a.amount),allocated:used});const ref=key(a.poReference||a.poId);if(ref){const matches=pos.filter(p=>ref===key(p.id)||ref===key(p.number));if(matches.length!==1)issues.push({area:'Supplier advance',code:matches.length?'advance-po-reference-ambiguous':'advance-po-reference-not-found',id:a.id,reference:a.poReference||a.poId});else if(key(matches[0].vendor||matches[0].supplier)!==key(a.supplier))issues.push({area:'Supplier advance',code:'advance-po-supplier-mismatch',id:a.id,poId:matches[0].id});}});

 return {bills:bills.length,grns:grns.length,rows,advancePayments:advances.length,advanceAllocated,advanceUnallocated,poPayments:poPayments.length,poPaymentTotal:round(poPayments.reduce((a,p)=>a+n(p.amount),0)),poPaymentSuppliers:[...poPaymentTotals.entries()].map(([supplierId,v])=>({supplierId,...v})),issues,ok:issues.length===0};
}
root.PAPurchaseBillReconciliation={audit};
if(typeof module!=='undefined'&&module.exports)module.exports={audit};
})(typeof globalThis!=='undefined'?globalThis:this);
