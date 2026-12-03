'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeDate,voucherKey,dedupeVouchers}=require('../tally-import-core.js');
test('normalizes supported Tally dates and rejects invalid calendar dates',()=>{
 assert.equal(normalizeDate('20180401'),'2018-04-01');
 assert.equal(normalizeDate('2026-03-31'),'2026-03-31');
 assert.equal(normalizeDate('20240229'),'2024-02-29');
 assert.equal(normalizeDate('20230229'),'');
 assert.equal(normalizeDate('31-03-2026'),'');
});
test('voucher keys include date type and number',()=>{
 assert.equal(voucherKey({date:'20260401',type:'Sales',number:'INV-1'}),'2026-04-01|sales|inv-1');
 assert.equal(voucherKey({date:'bad',type:'Sales',number:'INV-1'}),'');
 assert.equal(voucherKey({date:'20260401',type:'Sales'}),'');
});
test('deduplicates only vouchers with complete stable source keys and reports both source positions',()=>{
 const rows=[{date:'20260401',type:'Sales',number:'INV-1',sourceFile:'FY26.xml',sourceIndex:2},{date:'2026-04-01',type:'sales',number:'inv-1',sourceFile:'Sales.xml',sourceIndex:8},{date:'20260402',type:'Sales',number:'',sourceFile:'NoNo.xml',sourceIndex:9}];
 const result=dedupeVouchers(rows);
 assert.equal(result.unique.length,2);
 assert.equal(result.duplicates.length,1);
 assert.equal(result.duplicates[0].first,'FY26.xml');
 assert.equal(result.duplicates[0].duplicate,'Sales.xml');
 assert.equal(result.duplicates[0].duplicateIndex,8);
});
