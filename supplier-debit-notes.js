/* Supplier debit-note claims and bill reconciliation helpers. */
(function(root){
'use strict';
const round=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
function validateClaim(input,returns,bills,notes){
 const r=(returns||[]).find(x=>x.id===input.returnId),b=(bills||[]).find(x=>x.id===input.billId);
 if(!r)return 'Choose a recorded material supplier return.';
 if(!b)return 'Choose a valid supplier purchase bill.';
 const supplier=String(input.supplier||'').trim().toLowerCase(),returnSupplier=String(r.supplier||'').trim().toLowerCase();
 if(!returnSupplier)return 'This legacy material return has no supplier identity. Record a new return with its supplier selected.';
 if(!supplier||supplier!==returnSupplier)return 'The selected supplier must match the supplier recorded on the material return.';
 if(supplier!==String(b.supplier||'').trim().toLowerCase())return 'The material return supplier and purchase bill supplier must match.';
 if(r.supplierId&&b.supplierId&&String(r.supplierId)!==String(b.supplierId))return 'The supplier master ID on the material return and purchase bill must match.';
 if(r.sourcePoId&&String(r.sourcePoId)!==String(b.poId||''))return 'Choose a purchase bill linked to the original PO for this material return.';
 if((notes||[]).some(x=>x.returnId===r.id))return 'This material return is already linked to a debit-note claim.';
 const amount=Number(input.amount);
 if(!Number.isFinite(amount)||amount<=0)return 'Enter a positive debit-note amount.';
 if(!String(input.debitNoteNo||'').trim())return 'Enter the supplier debit-note / claim reference.';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(input.date||'')))return 'Enter a valid debit-note date.';
 return '';
}
function billCredits(billId,notes){return round((notes||[]).filter(x=>x.billId===billId&&x.status==='Adjusted').reduce((n,x)=>n+Number(x.amount||0),0));}
function audit(returns,bills,notes){
 const issues=[],ids=new Set(),linked=new Set(),returnIds=new Set((returns||[]).map(x=>String(x.id)));
 (notes||[]).forEach(x=>{
  if(!x.id||ids.has(String(x.id)))issues.push({code:'duplicate-or-missing-debit-note-id',id:x.id});ids.add(String(x.id));
  const linkedReturn=(returns||[]).find(r=>String(r.id)===String(x.returnId));
  if(!linkedReturn)issues.push({code:'debit-note-missing-return',id:x.id});
  else if(!String(linkedReturn.supplier||'').trim()||String(linkedReturn.supplier).trim().toLowerCase()!==String(x.supplier||'').trim().toLowerCase())issues.push({code:'debit-note-return-supplier-mismatch',id:x.id});
  else if(linkedReturn.supplierId&&x.supplierId&&String(linkedReturn.supplierId)!==String(x.supplierId))issues.push({code:'debit-note-return-supplier-id-mismatch',id:x.id});
  const linkedBill=(bills||[]).find(b=>String(b.id)===String(x.billId));
  if(linkedReturn&&linkedReturn.sourcePoId&&linkedBill&&String(linkedReturn.sourcePoId)!==String(linkedBill.poId||''))issues.push({code:'debit-note-return-po-mismatch',id:x.id});
  if(linked.has(String(x.returnId)))issues.push({code:'return-linked-to-multiple-debit-notes',id:x.id});linked.add(String(x.returnId));
  if(!(bills||[]).some(b=>String(b.id)===String(x.billId)&&String(b.supplier||'').trim().toLowerCase()===String(x.supplier||'').trim().toLowerCase()))issues.push({code:'debit-note-bill-supplier-mismatch',id:x.id});
  if(!Number.isFinite(Number(x.amount))||Number(x.amount)<=0||!String(x.debitNoteNo||'').trim())issues.push({code:'invalid-debit-note-amount-or-reference',id:x.id});
  if(!['Pending supplier credit','Accepted','Adjusted','Disputed'].includes(x.status))issues.push({code:'invalid-debit-note-status',id:x.id});
  if(x.status==='Adjusted'&&!String(x.adjustmentReference||'').trim())issues.push({code:'adjusted-debit-note-missing-adjustment-reference',id:x.id});
 });
 (bills||[]).forEach(b=>{const credits=billCredits(b.id,notes);if(credits>Number(b.total||0)+.009)issues.push({code:'debit-note-credits-exceed-bill-total',id:b.id,credits});});
 return {notes:(notes||[]).length,adjustedCredits:(notes||[]).filter(x=>x.status==='Adjusted').reduce((n,x)=>n+Number(x.amount||0),0),issues,ok:issues.length===0};
}
root.PASupplierDebitNotes={validateClaim,billCredits,audit};
if(typeof module!=='undefined'&&module.exports)module.exports={validateClaim,billCredits,audit};
})(typeof globalThis!=='undefined'?globalThis:this);
