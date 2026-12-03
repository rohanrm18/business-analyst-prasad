# Historical Data Migration into Prasad Business

**Approved direction:** Import existing records into Prasad Business after its core workflows are ready. No live Tally connection is required.

## Import areas
- Customers and customer opening balances.
- Suppliers and supplier opening balances.
- Item/style, colour, size, HSN and GST masters.
- Sales invoices and invoice line details.
- Purchase bills and purchase line details.
- Customer receipts and invoice allocations.
- Supplier payments and bill allocations.
- Credit/debit adjustments and returns, with original references.
- Bank/cash opening balances and transaction history.
- Stock opening quantities by item/style/colour/size/location where reliable.
- Expenses and other agreed ledgers.

## Import workflow
1. Download a blank, versioned CSV/XLSX template for each data area.
2. Export historical data from the existing accounting system as spreadsheet/CSV; manually map columns if required.
3. Upload the prepared file.
4. Validate required fields, dates, duplicate document numbers, GSTIN/PAN formats, customer/supplier references, debit/credit direction, quantities and totals.
5. Show a row-by-row preview with errors and warnings; allow download of rejected rows.
6. Require explicit confirmation before importing.
7. Record batch ID, source file name, imported-by identity, timestamp, row counts, totals, skipped rows and errors.
8. Make imports idempotent: re-uploading the same batch must not duplicate records. Provide controlled rollback of an import batch before its records are used in later transactions.
9. Reconcile opening balances and control totals before go-live.

## Cutover controls
- Choose and record a cut-off date.
- Preserve original invoice/bill numbers and dates; never fabricate missing source documents.
- Import opening balances only for periods where full transaction history is not imported. Do not import both full history and duplicate opening balances.
- Validate customer/supplier subledger totals against control accounts and bank opening/closing balances.
- Keep original source files and a signed-off migration report.
- Do not claim migration is complete until all control totals reconcile and the user approves the final report.

## Acceptance tests
- Valid and invalid rows in the same batch.
- Duplicate invoice/payment import detection.
- Missing customer/supplier references.
- Decimal, date and negative-value handling.
- GST and total reconciliation.
- Partial import recovery and rollback.
- Re-import of the same batch does not duplicate records.
- Opening balances do not double count full transaction history.


## Tally XML staging prototype — 3 December 2026

The More → Historical Data Import screen now accepts one or more Tally XML export files (maximum 10 MB per file), defaults the voucher window to 2018-04-01 through 2026-03-31, and builds a downloadable JSON staging package. It extracts first-pass ledger masters (group, GSTIN/PAN and opening balance), stock item masters (group, unit and opening values), and voucher headers with ledger entries, bill allocations and inventory entries. Voucher date/type/number keys are deduplicated in the staging package, with duplicate keys and unparsed voucher dates reported.

**This is not the completed migration.** The parser does not yet map every Tally release/report shape, GST tax breakup, cost centres, batches, godowns, payroll, bill-wise settlement, stock allocation, vouchers outside the configured period, or app-specific customer/supplier/style/size references. It does not write into production modules or the cloud database. The staging package must be checked against the source Tally company and reconciled before any import. CSV/XLSX templates, row-level mapping, idempotent import batches, rollback, opening-balance reconciliation and sign-off remain required.
