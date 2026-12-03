/* Read-only purchase-to-material-stock reconciliation. */
(function(root){
'use strict';
const n=v=>Number(v||0),s=v=>String(v??'').trim(),k=v=>s(v).toLowerCase();
function audit(x){
 x=x||{};const pos=x.purchaseOrders||[],grns=x.grns||[],fabrics=x.fabricLots||[],accessories=x.accessories||[],cuts=x.fabricCuts||[],trim=x.trimMoves||[],legacyMoves=x.legacyMovements||[],supplierReturns=x.supplierReturns||[],stockCounts=x.stockCounts||[],issues=[];
 const poById=new Map(pos.map(p=>[String(p.id),p])),grnById=new Map(grns.map(g=>[String(g.id),g]));
 const fabricPostingByQc=new Map(),trimByQc=new Map();
 fabrics.forEach(f=>(f.qcPostings||[]).forEach(p=>{const a=fabricPostingByQc.get(s(p.qcId))||[];a.push({fabric:f,posting:p});fabricPostingByQc.set(s(p.qcId),a)}));
 trim.forEach(m=>{if(m.qcId){const a=trimByQc.get(s(m.qcId))||[];a.push(m);trimByQc.set(s(m.qcId),a)}});
 legacyMoves.forEach(m=>{
  const purpose=k(m.purpose),isReturn=purpose==='supplier return'||purpose==='purchase return',isAdjustment=purpose==='stock adjustment';
  if(!isReturn&&!isAdjustment)return;
  if(!s(m.reference)||!s(m.item)||!s(m.unit))issues.push({area:'Legacy stock movement',code:'return-or-adjustment-missing-reference-or-item',id:m.id});
  if(isReturn&&String(m.direction).toUpperCase()!=='OUT')issues.push({area:'Supplier return',code:'supplier-return-not-outward',id:m.id});
  issues.push({area:isReturn?'Supplier return':'Stock adjustment',code:'legacy-movement-not-linked-to-material-master',id:m.id});
 });
 const returnIds=new Set(),fabricReturnTotals=new Map(),accessoryReturnTotals=new Map(),sourceReturnTotals=new Map();
 supplierReturns.forEach(r=>{
  const id=s(r.id),type=s(r.materialType),materialId=s(r.materialId),qty=Number(r.qty);
  if(!id||returnIds.has(id))issues.push({area:'Supplier return',code:'duplicate-or-missing-return-id',id});returnIds.add(id);
  if(!s(r.reference)||!s(r.reason)||!Number.isFinite(qty)||qty<=0)issues.push({area:'Supplier return',code:'invalid-return-reference-reason-or-quantity',id});
  if(!s(r.supplier)||!s(r.supplierId))issues.push({area:'Supplier return',code:'supplier-return-missing-supplier-identity',id});
  if(type==='Fabric'){const rows=fabricReturnTotals.get(materialId)||[];rows.push(r);fabricReturnTotals.set(materialId,rows);}
  else if(type==='Accessory'){const rows=accessoryReturnTotals.get(materialId)||[];rows.push(r);accessoryReturnTotals.set(materialId,rows);}
  else issues.push({area:'Supplier return',code:'unsupported-return-material-type',id});
  if(r.sourceGrnId){
   const grn=grnById.get(String(r.sourceGrnId)),po=grn&&poById.get(String(grn.poId));
   if(!grn)issues.push({area:'Supplier return',code:'return-source-grn-not-found',id,sourceGrnId:r.sourceGrnId});
   else{
    if(!po||String(r.sourcePoId||'')!==String(grn.poId||''))issues.push({area:'Supplier return',code:'return-source-po-mismatch',id,sourceGrnId:grn.id});
    if(po&&((po.supplierId&&String(po.supplierId)!==String(r.supplierId))||(!po.supplierId&&k(po.vendor)!==k(r.supplier))))issues.push({area:'Supplier return',code:'return-source-supplier-mismatch',id,sourceGrnId:grn.id});
    const fabricSource=type==='Fabric'?fabrics.find(f=>String(f.id)===materialId&&String(f.grnId)===String(grn.id)):null,accessorySource=type==='Accessory'?trim.find(m=>String(m.itemId)===materialId&&String(m.grnId)===String(grn.id)&&String(m.kind).toUpperCase()==='IN'&&m.category==='Purchase GRN'):null,materialLinked=type==='Fabric'?!!fabricSource:!!accessorySource;
    if(!materialLinked)issues.push({area:'Supplier return',code:'return-source-material-mismatch',id,sourceGrnId:grn.id});
    const poLine=po&&Array.isArray(po.lines)?po.lines[Number(grn.lineIndex)]:null;
    if(!poLine)issues.push({area:'Supplier return',code:'return-source-po-line-not-found',id,sourceGrnId:grn.id,lineIndex:grn.lineIndex});
    else if(type==='Fabric'&&(String(poLine.itemType||'').toLowerCase()!=='fabric'||k(poLine.code)!==k(fabricSource&&fabricSource.code)))issues.push({area:'Supplier return',code:'return-source-po-line-material-mismatch',id,sourceGrnId:grn.id});
    else if(type==='Accessory'&&(String(poLine.itemType||'').toLowerCase()!=='accessory'||String(poLine.itemId||'')!==materialId))issues.push({area:'Supplier return',code:'return-source-po-line-material-mismatch',id,sourceGrnId:grn.id});
    const sourceKey=type+'|'+String(grn.id)+'|'+materialId,rows=sourceReturnTotals.get(sourceKey)||{qty:0,grn,materialId,type};rows.qty+=Number.isFinite(qty)?qty:0;sourceReturnTotals.set(sourceKey,rows);
   }
  }else if(r.sourcePoId)issues.push({area:'Supplier return',code:'return-source-po-without-grn',id,sourcePoId:r.sourcePoId});
 });
 sourceReturnTotals.forEach(v=>{if(v.qty>Number(v.grn.accepted||0)+.0001)issues.push({area:'Supplier return',code:'returns-exceed-source-grn-accepted',id:v.grn.id,materialId:v.materialId,type:v.type,returned:v.qty,accepted:Number(v.grn.accepted||0)});});
 const countIds=new Set(); const countPostingIds=new Set();

 stockCounts.forEach(c=>{const id=s(c.id),type=s(c.materialType),materialId=s(c.materialId),book=Number(c.bookQty),counted=Number(c.countedQty),variance=Number(c.variance);
  if(!id||countIds.has(id))issues.push({area:'Physical stock count',code:'duplicate-or-missing-count-id',id});countIds.add(id);
  if(!s(c.reference)||!s(c.reason)||!Number.isFinite(book)||!Number.isFinite(counted)||counted<0||!Number.isFinite(variance)||Math.abs((counted-book)-variance)>.001)issues.push({area:'Physical stock count',code:'invalid-count-reference-or-variance',id});
  if(!['Pending review','Approved','Rejected'].includes(s(c.status)))issues.push({area:'Physical stock count',code:'invalid-count-review-status',id});
  if(c.status==='Approved'&&(!c.posted||!s(c.postingId)||countPostingIds.has(s(c.postingId))))issues.push({area:'Physical stock count',code:'approved-count-missing-or-duplicate-posting',id});
  if(c.status!=='Approved'&&(c.posted===true||s(c.postingId)))issues.push({area:'Physical stock count',code:'unapproved-count-has-stock-posting',id});
  if(c.status==='Approved'&&s(c.postingId))countPostingIds.add(s(c.postingId));
  if(type==='Fabric'&&!fabrics.some(f=>String(f.id)===materialId))issues.push({area:'Physical stock count',code:'count-references-missing-fabric-roll',id});
  if(type==='Accessory'&&!accessories.some(a=>String(a.id)===materialId))issues.push({area:'Physical stock count',code:'count-references-missing-accessory',id});
  if(!['Fabric','Accessory'].includes(type))issues.push({area:'Physical stock count',code:'unsupported-count-material-type',id});
 });
 const rollIds=new Set(fabrics.map(f=>String(f.id))),rollBalance=new Map();
 fabrics.forEach(f=>{const opening=n(f.meters);if(!Number.isFinite(opening)||opening<0)issues.push({area:'Fabric balance',code:'invalid-roll-opening-balance',id:f.id});rollBalance.set(String(f.id),opening)});
 fabricReturnTotals.forEach((rows,id)=>{if(!rollIds.has(id))issues.push({area:'Supplier return',code:'return-references-missing-fabric-roll',id});const total=rows.reduce((n,r)=>n+Number(r.qty||0),0);rollBalance.set(id,(rollBalance.get(id)||0)-total)});
 const cutIds=new Set();
 cuts.forEach(c=>{const id=String(c.id||'');if(!id||cutIds.has(id))issues.push({area:'Fabric balance',code:'duplicate-or-missing-cut-id',id});cutIds.add(id);const rollId=String(c.rollId||'');if(!rollIds.has(rollId)){issues.push({area:'Fabric balance',code:'cut-references-missing-roll',id,rollId});return}const issued=n(c.issued),returned=n(c.returned),used=n(c.used),waste=n(c.waste);if(![issued,returned,used,waste].every(Number.isFinite)||issued<0||returned<0||used<0||waste<0||Math.abs(issued-returned-used-waste)>.001)issues.push({area:'Fabric balance',code:'invalid-cut-meter-reconciliation',id});rollBalance.set(rollId,(rollBalance.get(rollId)||0)-issued+returned)});
 rollBalance.forEach((balance,id)=>{if(balance<-.001)issues.push({area:'Fabric balance',code:'negative-roll-balance',id,balance})});
 const accessoryIds=new Set(accessories.map(a=>String(a.id))),accessoryBalance=new Map();
 accessories.forEach(a=>{const opening=n(a.opening);if(!Number.isFinite(opening)||opening<0)issues.push({area:'Accessory balance',code:'invalid-opening-balance',id:a.id});accessoryBalance.set(String(a.id),opening)});
 accessoryReturnTotals.forEach((rows,id)=>{if(!accessoryIds.has(id))issues.push({area:'Supplier return',code:'return-references-missing-accessory',id});const total=rows.reduce((n,r)=>n+Number(r.qty||0),0);accessoryBalance.set(id,(accessoryBalance.get(id)||0)-total)});
 trim.forEach(m=>{const id=String(m.itemId||''),kind=String(m.kind||'').toUpperCase(),qty=n(m.qty);if(!accessoryIds.has(id)){issues.push({area:'Accessory balance',code:'movement-missing-accessory-master',id:m.id,itemId:id});return}if(!['IN','OUT'].includes(kind)||!Number.isFinite(qty)||qty<=0){issues.push({area:'Accessory balance',code:'invalid-accessory-quantity',id:m.id});return}accessoryBalance.set(id,(accessoryBalance.get(id)||0)+(kind==='IN'?qty:-qty))});
 accessoryBalance.forEach((balance,id)=>{if(balance<-.001)issues.push({area:'Accessory balance',code:'negative-accessory-balance',id,balance})});
 const seenRolls=new Map();fabrics.forEach(f=>{const roll=k(f.roll);if(!roll)return;const a=seenRolls.get(roll)||[];a.push(f.id);seenRolls.set(roll,a)});
 seenRolls.forEach((ids,roll)=>{if(ids.length>1)issues.push({area:'Fabric inward',code:'duplicate-roll-number',id:ids.join(',')})});
 const qcIds=new Set();
 grns.forEach(g=>{
  const po=poById.get(String(g.poId)),line=po&&po.lines&&po.lines[Number(g.lineIndex)];
  if(!po||!line){issues.push({area:'GRN',code:'missing-purchase-order-line',id:g.id});return}
  const received=n(g.received),accepted=n(g.accepted),rejected=n(g.rejected);
  if(received<0||accepted<0||rejected<0||accepted+rejected>received+.0001)issues.push({area:'GRN',code:'invalid-received-qc-quantities',id:g.id});
  const inspections=Array.isArray(g.inspections)?g.inspections:[];
  const inspectAccepted=inspections.reduce((a,q)=>a+n(q.accepted),0),inspectRejected=inspections.reduce((a,q)=>a+n(q.rejected),0);
  if(Math.abs(inspectAccepted-accepted)>.0001||Math.abs(inspectRejected-rejected)>.0001)issues.push({area:'GRN',code:'inspection-total-mismatch',id:g.id});
  inspections.forEach(q=>{
   const qcId=s(q.id);if(!qcId){issues.push({area:'QC',code:'missing-qc-id',id:g.id});return}
   if(qcIds.has(qcId))issues.push({area:'QC',code:'duplicate-qc-id',id:qcId});qcIds.add(qcId);
   if(n(q.accepted)<=0&&n(q.rejected)>0){
    const fabricRejected=(fabricPostingByQc.get(qcId)||[]).length;
    const accessoryRejected=(trimByQc.get(qcId)||[]).length;
    if(fabricRejected||accessoryRejected)issues.push({area:'Rejected material',code:'rejected-quantity-posted-to-usable-stock',id:qcId});
   }
   if(n(q.accepted)<=0)return;
   if(line.itemType==='Fabric'){
    const matches=fabricPostingByQc.get(qcId)||[];
    if(matches.length!==1){issues.push({area:'Fabric inward',code:matches.length?'duplicate-fabric-qc-posting':'missing-fabric-qc-posting',id:qcId});return}
    const {fabric,posting}=matches[0];
    if(String(fabric.grnId)!==String(g.id)||String(fabric.poId)!==String(po.id)||n(posting.qty)!==n(q.accepted)||k(fabric.roll)!==k(g.roll)||k(fabric.code)!==k(line.code))issues.push({area:'Fabric inward',code:'fabric-qc-posting-mismatch',id:qcId});
   }else if(line.itemType==='Accessory'){
    const matches=trimByQc.get(qcId)||[];
    if(matches.length!==1){issues.push({area:'Accessory inward',code:matches.length?'duplicate-accessory-qc-posting':'missing-accessory-qc-posting',id:qcId});return}
    const m=matches[0];
    if(String(m.grnId)!==String(g.id)||String(m.poId)!==String(po.id)||String(m.itemId)!==String(line.itemId)||String(m.kind).toUpperCase()!=='IN'||n(m.qty)!==n(q.accepted)||String(m.category)!=='Purchase GRN')issues.push({area:'Accessory inward',code:'accessory-qc-posting-mismatch',id:qcId});
   }else issues.push({area:'GRN',code:'unsupported-item-type',id:g.id});
  });
 });
 pos.forEach(p=>(p.lines||[]).forEach((line,i)=>{
  const rows=grns.filter(g=>String(g.poId)===String(p.id)&&Number(g.lineIndex)===i);
  const received=rows.reduce((a,g)=>a+n(g.received),0);
  if(received>n(line.qty)+.0001)issues.push({area:'Purchase order',code:'grn-exceeds-po-quantity',id:p.id,line:i,received,ordered:n(line.qty)});
 }));
 fabrics.forEach(f=>{if(f.grnId&&!grnById.has(String(f.grnId)))issues.push({area:'Fabric inward',code:'orphan-grn-fabric-lot',id:f.id})});
 trim.filter(m=>m.category==='Purchase GRN').forEach(m=>{if(m.grnId&&!grnById.has(String(m.grnId)))issues.push({area:'Accessory inward',code:'orphan-grn-accessory-movement',id:m.id})});
 return {purchaseOrders:pos.length,grns:grns.length,fabricLots:fabrics.length,fabricCuts:cuts.length,accessoryReceipts:trim.filter(m=>m.category==='Purchase GRN').length,accessoryItems:accessories.length,legacyReturnAdjustments:legacyMoves.filter(m=>['supplier return','purchase return','stock adjustment'].includes(k(m.purpose))).length,supplierReturns:supplierReturns.length,stockCounts:stockCounts.length,pendingStockCounts:stockCounts.filter(c=>c.status==='Pending review').length,issues,ok:issues.length===0};
}
root.PAProcurementStockAudit={audit};if(typeof module!=='undefined'&&module.exports)module.exports={audit};
})(typeof globalThis!=='undefined'?globalThis:this);
