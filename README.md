> **Current product direction (supersedes older Tally roadmap text below):** Prasad Business is being built as the primary business system. Do not plan a live Tally integration or make app completion depend on Tally. After the app is ready, existing records will be migrated/imported into Prasad Business. Bank statement PDF/photo uploads must be read with OCR and reviewed before import. Approved packing slip is mandatory before billing, with one carton copy inside the box and one invoice copy accompanying the shipment. See `PRODUCT-DIRECTION-DECISIONS.md`, `BANK-STATEMENT-IMPORT.md`, and `SALES-PACKING-SLIP.md`.

# Prasad Apparels Business Analyst

A mobile-first installable web app for Prasad Apparels, with a simple navy-and-gold interface.

## Current app features
- Dashboard overview for the Prasad Business primary workspace.
- Barcode-assisted Sales Orders: scan a garment label (Code 128, EAN and QR supported by the camera library), add one unit per scan, and adjust quantities.
- Sales order drafts saved locally in the current browser/device; they are not yet part of a shared company ledger.
- Sales and purchase draft forms saved locally in the current browser/device.\n- First mandatory packing-slip prototype: confirm packed sales order, print price-free carton packing slip, then create a linked tax invoice within packed quantities.
- Apparel-focused stock analysis plan: style, colour, size, fast/slow movers and reorder watchlist.
- Customer and supplier management sections for outstanding, payables, ledgers and follow-ups.
- Business report catalogue for sales, purchases, profit, ageing and inventory.
- Responsive layout and installable PWA support.

## Windows desktop use
See [Windows setup & acceptance guide](WINDOWS-SETUP-AND-ACCEPTANCE.md) for Edge/Chrome installation, screen checks, invoice/report printing, CSV/Excel validation and barcode/thermal printer calibration. Windows physical-device acceptance is still pending.

## Security and user access
The approved model is one app with individual logins and Owner-controlled roles (Owner, Accountant, CA, Manager and Worker). See `SECURITY-AND-ACCESS-CONTROL.md` and `cloudflare/migrations/0002_security.sql`. Cloudflare Worker source now includes password authentication, Owner/Accountant TOTP MFA, session expiry/revocation, Owner-managed invitations and server-side permission checks for encrypted sync. These endpoints and D1 migrations are code only: the Worker is not deployed, the PWA login/session UI is not integrated, and operational modules still use browser-local storage. Do not treat the app as production-secure or move real financial data to shared cloud storage until deployment, front-end integration, role-enforced business APIs, backup/recovery and all security acceptance tests pass.

## Packing before billing — prototype\nSales invoices are now gated behind an approved packing slip for a saved sales order. The app confirms packing, creates a local packing-slip record, prints a price-free carton copy, caps invoice quantities to the approved packed quantities and prevents invoicing the same order twice. This is an early local prototype; it does not yet provide partial packing, shared multi-user controls, transporter/customer invoice copies, LR workflow, courier envelope or E-Way Bill duplex printing.\n\n

## Production routing and worker output

More → Production tracking & problems now includes a stage-wise routing register for Cutting, Stitching, Finishing, Ironing and Packing. Record worker/contractor, date, input, good output, rejects and rework. The register validates hand-off quantities between stages and links rework passes to their source batch. It is a separate operational record: it does not post stock, QC receipts, wages, contractor payables or accounting journals. Existing fabric cutting entries and production holds must still be recorded in their respective registers. Browser/device acceptance remains pending.

## Important: current app status
This version is a front-end preview with many local-first workflows. Dashboard figures and live balances are not yet verified company-wide. Most records are stored in this browser/device and are not yet part of a secure shared ledger. Do not use it as the sole accounting record or upload sensitive real bank statements until authenticated shared storage, access controls, encrypted document storage, audit logs, backups and recovery are implemented. Prasad Business is intended to become the primary system; historical information will be imported after the app's core workflows are ready. A live Tally integration is not planned.

## Publish this existing repository with GitHub Pages
1. Open this repository's **Settings → Pages**.
2. Under Build and deployment, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then Save.
4. Wait for GitHub Pages to publish, then open the Pages URL on your phone.
5. In Safari, use Share → Add to Home Screen.

Do not create another repository; this project is already `rohanrm18/business-analyst-prasad`.

## previous accounting system connection phase
Before enabling live data or voucher posting, confirm:
- Whether the office computer runs Tally.ERP 9 or TallyPrime and the exact release.
- Which company is to be connected and whether the operator can enable Tally's supported integration interface.
- Whether the office computer can run a small local connector service.

The planned design is an office-side connector that initiates an outbound encrypted connection to an authenticated backend. Never expose Tally's XML/HTTP port directly to the public internet. Implement user roles, least-privilege access, audit logs, backups, validation, and explicit confirmation before posting vouchers. Test against a copy/backup company before live use.

## Reference
The feature direction is inspired by common Tally companion workflows such as live reports, ledger/outstanding review, transaction entry, invoice sharing and team access. This is an independent Prasad Apparels project, not affiliated with Biz Analyst or Tally.

## Tally integration preparation (ERP 9 + TallyPrime)

Both products support XML over HTTP integration. This repository now includes a **local, read-only Windows diagnostic connector** under `connector/`:
- `server.py` sends a company-list export request to the configured local Tally HTTP endpoint.
- `start-connector.bat` starts it with the common default Tally URL `http://127.0.0.1:9000`.
- `README.md` in the connector folder explains the first test.

The connector listens only on `127.0.0.1:8765`; it is intentionally not exposed to the LAN or internet. It does not create, edit, or delete vouchers. It does not reliably identify the exact Tally product build; confirm the version in Tally's About screen. The initial test verifies XML response and company list only.

Official integration references:
- Tally.ERP 9 XML interface: https://help.tallysolutions.com/article/DeveloperReference/integration-capabilities/using_XML_interface.htm
- TallyPrime XML integration: https://help.tallysolutions.com/xml-integration/
- Integration prerequisites: https://help.tallysolutions.com/pre-requisites-for-integrations/

Do not expose port 9000 publicly. Remote access from the phone is a later phase requiring a secured outbound office agent, authenticated backend, encrypted transport, access control and audit logging. Do not enable voucher posting until tested on a backup/test company.


## Free-first cloud sync foundation

The `cloudflare/` folder contains an initial Cloudflare Worker + D1 backend foundation. It has authenticated endpoints for uploading and retrieving encrypted snapshot strings. It does **not** yet connect to Tally, implement encryption/decryption, or provide phone offline sync. Follow `cloudflare/README.md` for setup. Do not upload real accounting data until client-side encryption, device authorization, recovery and backups are implemented and tested.


## Barcode sales orders (preview)
Open the **Orders** tab, enter the customer and date, then tap **Scan item barcode** and allow camera access. Each successful scan adds one unit; scanning the same barcode again increases its quantity. Quantities can be adjusted with plus/minus, and the barcode can also be entered manually. The scanner library is loaded from a public CDN when the camera is started, so internet access is needed for the first scanner load. Barcode-to-stock-item lookup, item rates and customer/item master sync are not connected yet; scanned rows remain local drafts and are not posted to Tally. Label Studio now records each successful print in a local barcode-history list (including barcode, style, model, colour, size and timestamp) and exports `prasad-barcode-history.json`. In the Orders screen, import that JSON once; subsequent scans can resolve the imported style/colour/size details. This is a file-based first bridge, not automatic cloud sync.


### Share sales orders
Saved sales orders include a Share / WhatsApp action. On supported phones it opens the native share sheet (WhatsApp, Messages, email and other installed apps); otherwise it opens WhatsApp with a prefilled order summary. Shared summaries show customer, date, item names, barcode values, quantities and notes. They are order summaries, not GST invoices.


## ERP expansion — Windows + phone foundation

The app now includes an initial unified operations layer:
- **Inward/outward movement register:** dated IN/OUT records with purpose, party/location, reference/challan, lot/batch note, unit and a calculated balance per entered item name. Outward entries are blocked when they exceed that recorded balance.
- **Production control tower:** order-stage overview plus an issue/hold register for material shortage, quality, machine, contractor, approval, alteration, transport and quantity problems. Open holds can be marked resolved.
- **Integrated garment label centre:** save label batches and reprint them from inside this same app. Label layouts include Prasad Apparels, style, product, colour, size, optional MRP and Code 128 barcode generation. Barcode rendering loads JsBarcode from a public CDN; internet is required when printing. Print through the browser/system print dialog and select the correct thermal printer, paper size and darkness/alignment settings.
- **Wider desktop layout:** responsive workspace for Windows screens, tablets and phones.

### Important limits — this is not yet a complete live ERP

These additions are a first operational foundation, not a completed production-grade system. Records still live in the current browser/device local storage. They do **not** automatically synchronize between Windows and phones. Use the backup/restore function to move a snapshot manually, and do not treat separate browser copies as one shared database.

The movement register currently calculates balances by the exact item text entered; it is not yet linked to supplier purchase orders, GRNs, material masters, warehouse/bin/lot stock, production consumption, finished-goods SKUs, sales dispatch or accounting. Do not use these balances as audited stock figures yet. The production hold tracker records exceptions, but full stage-to-stage quantity reconciliation, bundles, job-work challans, material issue/return, wages, QC/rework and production costing are still to be implemented. Label printing is integrated in the app, but direct Bluetooth printer control from every browser/device is not guaranteed; the current method uses the system print dialog.

### Remaining build plan

1. Shared data foundation, business masters, login/roles, audit trail, secure cloud sync and validated backup/recovery.
2. Item/style/size/colour/material masters, suppliers, customers, workers, contractors, warehouses and BOM/size-set costing.
3. Purchase orders, inward GRN, inspection/accepted/rejected quantities, purchase invoices/returns, supplier balances and raw-material stock ledger.
4. Production routing and size-wise plans, material reservation/issue/return, cutting markers, bundles, stitching, in-house work and outsourced challans/receipts/shortages.
5. Finishing, accessories, ironing, measurement/QC, alteration/rework, packing, cartons, barcode labels and QC-approved finished-goods stock.
6. Sales quotations/orders, finished-stock reservation, picking, dispatch challans/LR/**customer invoice-linked E-Way Bill workflow**, GST invoices, returns, collections and customer balances.
7. Expenses, cash/bank, worker/contractor payments, cost sheets, stock valuation, profit reports, GST checks and then Tally integration.

Do not add a live Tally integration. Build the operational workflows, security, audit and historical data migration into Prasad Business.


## Fabric, cutting and accessory traceability

The unified app now has an initial material-tracking workflow:
- Fabric inward in **meters**, with type (plain, design/jacquard, printed), item code, design/print reference, unique roll number, colour/shade, width, GSM, supplier and supplier lot.
- Cutting issue linked to a production order and exact fabric roll. Records meters issued, consumed, reusable leftover returned, wastage/scrap, marker reference and pieces cut. Validation requires consumed + returned + wastage to reconcile to issued meters; only reusable returned meters increase the roll balance.
- Button, brooch and other trim item codes with garment category, colour/finish, size/specification and opening/inward quantity.
- Order-wise accessory issue and unused return, with category matching and an expected requirement check based on order quantity × pieces per garment.
- These records are included in local backup/restore.

This is still a local-first foundation. The fabric and trim ledgers are not yet connected to formal purchase orders/GRNs, full BOM reservations, barcode scanning, warehouse locations or multi-device shared stock. The current category match is a text match and requires the operator to enter the same approved category wording. Those integrations and user/device synchronization remain in the next development stages.


## Style BOM and pre-cut material gate

The **Bill of Materials (BOM)** page is available from More. Add one component row per style for every required material:
- Fabric: fabric item code, optional shade, meters required per garment and wastage percentage. Available meters are totalled from matching inward fabric rolls, less cutting issues and reusable returns.
- Buttons, brooches and other accessories: select the registered accessory item and enter pieces required per garment plus any allowance.
- For a production order, the system multiplies per-garment usage by the order quantity and applies the wastage allowance. It displays required quantity, current available quantity and shortage for each BOM component.
- The cutting form now blocks a cutting entry if the order has no matching style BOM or any BOM component is short.
- BOM records are included in manual backup/restore.

Important operating rule: use the same style identifier in the BOM and production order, register fabric inward against the exact fabric item code (and shade where specified), and create accessory masters before adding them to a BOM. Add multiple BOM rows for multiple fabrics, button types, brooches or other trims.

This is an initial local-device BOM control. It is not yet a reserved/committed stock ledger, multi-user shared stock, purchase/GRN-linked material planning, size-specific BOM, or full production costing. BOM availability is a live check against the current local fabric and accessory balances; it does not reserve materials when the check is run.


## Size-wise BOM

BOM components can now be configured for **ALL SIZES** or for one exact garment size. Add separate rows for each size when fabric consumption or button/brooch quantity differs by size. For example, the same style can have fabric usage of 0.85 m for size 20, 0.95 m for size 22 and 1.05 m for size 24.

Production orders already have a size-wise plan field. Enter it in the format `20:10, 22:20, 24:30` (size:pieces). The BOM requirement is calculated per selected size from that plan, including its wastage allowance. A size-specific BOM cannot pass the pre-cut check if the production order has no readable size plan. Cutting remains blocked when a size-wise quantity is missing or material stock is insufficient.

For a component with identical usage across all sizes, use the ALL SIZES option. Do not add both an ALL SIZES row and a size-specific row for the same material unless the intention is to add both quantities together.

This is still a local-device availability check, not a reservation ledger. Production order size-plan totals are not yet automatically reconciled against the order's total quantity; operators should ensure the size quantities add up to the production order quantity.


## Automated purchase planning (initial)

The **More → Automated purchase planning** screen totals BOM requirements across open production orders, groups matching materials, compares the total against the current fabric-roll/accessory balances and calculates shortages. It supports both BOM approaches: common **ALL SIZES** usage multiplied by the order quantity, and size-specific/per-garment usage multiplied by each size quantity in the production plan. It creates a reviewable purchase-request draft and can open WhatsApp with the vendor, item, shade, shortage quantity and delivery instructions prefilled. The request is an enquiry/draft only; the user must review and send it, and vendor confirmation/approval is still manual. Purchase request history is saved only in the current browser/device. Supplier master linkage, automatic vendor selection, formal PO approval, PO-to-GRN stock posting and shared cloud records are not yet implemented. Planning is only as accurate as the entered production orders, BOM and local stock records; it is not a reserved-stock or audited procurement ledger.


## Supplier master and vendor-aware purchase planning

The **More → Supplier master** page stores supplier/firm name, WhatsApp number (with country code), GSTIN, comma-separated materials supplied / material codes, payment terms, address and notes. Supplier records can be edited or deleted; purchase-request history remains in the local device record. The automated purchase planner matches BOM material type/code/name/colour against supplier keywords, preselects the strongest match, and lets the user override the vendor per shortage line. It groups shortage lines into separate supplier requests and opens WhatsApp with each vendor's request prefilled. Requests remain drafts/enquiries and require human review and sending; this does not place a purchase order, verify GSTIN against government records, negotiate rates, or confirm vendor availability. Supplier master and purchase requests are included in manual backup/restore, but remain browser-local until a shared backend is implemented.


## Purchase orders, GRN, quality inspection and supplier payments

The **More → Purchase Orders & procurement** workflow can convert a saved vendor purchase request into a formal Purchase Order. The operator enters each material's rate and GST percentage, reviews the order value, and explicitly approves the PO before goods can be received. A purchase request is not itself a purchase order, and a Draft PO is not approved.

- **Purchase Order:** Converts a vendor request into a numbered PO with supplier, item, quantity, rate, GST percentage, delivery date and payment terms. The initial conversion supports material lines that can be matched to a registered fabric code/colour or accessory master. Unmatched materials must be set up in the relevant material master before conversion.
- **GRN:** Records received quantities against approved PO lines, with supplier challan/invoice reference and a unique roll number for fabric. Cumulative receipts cannot exceed the ordered quantity. GRN receipt alone does not increase usable stock.
- **Quality inspection:** Records accepted and rejected quantities separately. Accepted fabric is added as a new traceable fabric roll; accepted accessories are posted as inward movements against the linked accessory master. Rejected quantities are excluded from usable stock. Pending inspection quantities can be inspected in later entries.
- **Supplier payments:** Records bank/UPI/cash/cheque payments independently of the PO, supports part-payments, and calculates supplier outstanding from approved/received purchase orders less recorded payments.
- Purchase Orders, GRNs, inspection records and supplier payments are included in manual backup/restore.

**Important limits:** This is an initial browser-local procurement workflow, not a production-grade shared ERP or statutory accounting system. Records remain on the current browser/device and do not sync automatically to other devices. It does not yet create supplier purchase invoices, debit notes, purchase returns, e-way bills, Tally vouchers or bank reconciliation. Rates, GST and quantities must be checked against the supplier's actual tax invoice. Supplier invoice payments now allocate cash and any confirmed contractor TDS against the selected purchase bill. Partial settlement updates that invoice's outstanding balance; TDS deductions are linked into the existing quarterly TDS register. Records remain local to this browser/device. Use a backup and test with sample records before relying on it operationally.


## Job work, TDS, photo purchase entry and GST working for CA (initial)

- **Job work:** Contractor master (PAN/GSTIN/contact/operations), production-order linked challans, quantities sent/received, good and rejected/rework quantities. This initial register does not yet create a full statutory delivery challan, job-work material ledger or contractor payment settlement.
- **TDS:** Contractor bill register records bill/credit dates, TDS base, constitution, earlier FY payments and an indicative 1% / 2% calculation. Supplier invoice settlement also offers an automatic contractor/job-work TDS suggestion after the operator selects the payment nature, confirms applicability, enters a valid supplier PAN and reviews the TDS base. Cash paid and TDS withheld are saved against the same purchase invoice; the linked deduction appears in the existing monthly due tracker and quarterly Form 140 working calendar/export. Goods purchases are not automatically treated as contractor payments. The app distinguishes pre-1 April 2026 transactions (Income-tax Act, 1961, section 194C) from later transactions (Income-tax Act, 2025, section 393(1), Table 6(i)). These are review aids, not statutory advice or filing: deductor eligibility, threshold interpretation, PAN consequences, GST exclusion and Form 16A are not fully automated. Have the accountant/CA verify before deduction or filing.
- **Photo purchase entry:** Browser-side Tesseract OCR reads a photographed image and suggests supplier, GSTIN, invoice number/date and tax totals. User review is mandatory. OCR may misread values; line-item extraction, PDF/multi-page support, automatic stock posting and supplier invoice matching are not yet implemented. Internet is required to load OCR.
- **GST returns centre:** Monthly summaries use saved sales tax invoices and reviewed photo purchase bills. CSV working exports are provided. They are not GSTN upload JSON files. GSTR-1 JSON must be prepared/validated using the official GST Returns Offline Tool. GSTR-3B needs reconciliation of liability, GSTR-2B ITC eligibility, reverse charge, exempt supplies, blocked credits, amendments, interest and cash/credit ledgers before portal filing.
- New contractor, job-work, purchase-bill and TDS records are included in manual backup/restore.

**Not yet enabled:** Shared cloud sync and user login. The app remains browser-local; the new compliance records do not sync between devices. Cloud sync requires a secured backend, authentication and row-level access controls, which must be configured and tested before moving business records online. Do not place service-role secrets in this public static repository.


## Purchase order, GRN and incoming QC workflow

- Convert a vendor purchase request into a draft Purchase Order, enter material rates/GST, and explicitly approve it.
- Receive against an approved PO line using one or more GRNs. Partial deliveries are supported; over-receipt is blocked.
- GRNs remain in quality inspection and do not increase usable stock.
- QC records accepted and rejected quantities separately. Only accepted fabric meters or accessory pieces are posted to their corresponding stock registers. Fabric roll, shade, width, GSM and supplier-lot details are retained; partial QC acceptance adds to the same GRN roll.
- Accessory receipt and QC quantities must be whole pieces. Fabric quantities can be fractional meters.
- Supplier-level PO payment/advance records use a separate storage key from invoice-wise supplier payment allocations. The PO payment summary is a procurement tracker, not a statutory accounts-payable ledger.
- Purchase bills captured by photo OCR still require review and are not automatically linked to GRNs or posted to stock.
- These procurement records remain local to the current browser/device and are included in manual backup; cross-device cloud sync is not active.
- This is an initial workflow and has not yet had a complete live-business acceptance test. Check every material, quantity, lot and QC result before using it for operational decisions.




## GST working for CA only — no filing in this phase

The **More → GST Working & CA Export** screen is for preparing monthly working files and basic data-quality checks for the CA. It can export outward invoice working, an indicative purchase-tax summary and a review checklist from locally saved sales invoices and reviewed purchase bills. These exports are working CSVs only; they are not validated GST portal JSON or official offline-tool upload files. The current data scope does not yet cover every GST adjustment, credit/debit note, return, amendment, GSTR-2B reconciliation or full Tally book reconciliation. The CA must verify and reconcile all figures before use.

**No GST portal filing, return submission or automatic filing is included now.** GST filing can be considered later as a separate approved phase. The app must never claim that a GST return has been filed.

## TDS working pack for CA (not statutory filing)
The **More → Job work & contractor TDS** page includes a CA handover working pack. It exports an Excel-compatible workbook with TDS transaction details, supplier summary, quarter summary and a CA-review worksheet. It includes supplier invoice payment records where job-work / contract-service nature was selected, including records with no TDS withheld so the CA can review them. The internal tracker records whether the working file was sent to the CA, the handover date and CA remarks.

This feature is **only internal TDS working and handover**. The app does not prepare or file the statutory TDS return, does not submit anything to the Income Tax portal, and does not certify legal applicability or calculations. The CA must verify the source records and determine the correct statutory treatment and file the return. Exports are generated from local browser/device records; they are not automatically shared or cloud-synced. The workbook is an Excel 2003 XML .xls file that opens in Excel; use Save As .xlsx if a newer workbook format is required.


## Approved next feature — E-Way Bill from saved sales tax invoice

The user has approved adding a direct E-Way Bill action to each saved sales tax invoice. This is a **planned feature, not yet implemented or connected to the government system**.

### Intended workflow
1. Open a saved sales tax invoice and tap **Generate E-Way Bill**.
2. The app prepares a review screen using the saved invoice data: invoice number/date, supplier and recipient GSTIN/details, dispatch and delivery addresses, item descriptions, HSN, quantity, taxable value, tax and total consignment value.
3. The user enters or confirms the required transport information: supply/transaction type, transporter ID/GSTIN where applicable, transport mode, vehicle number/type or transport document/LR number and date, and approximate distance.
4. Run pre-submission checks and clearly list missing, invalid or inconsistent details. Show an applicability review (likely required / likely not required / needs review) using current rules and exemptions; do not present the estimate as a legal determination.
5. Show the complete E-Way Bill payload summary and require an explicit **Review & Confirm Submission** action before any government submission.
6. Only after confirmation, send the request from a secure server-side integration to an authorised E-Way Bill GSP. Never put GSP credentials, API secrets or tokens in browser JavaScript, local storage or this public repository.
7. Save and display only the genuine E-Way Bill number, generated date/time, validity, status and QR code returned by the authorised service. Never fabricate an E-Way Bill number or QR code.
8. Provide an invoice-linked E-Way Bill register with statuses such as Draft, Review Required, Ready to Submit, Generated, Rejected, Cancelled, Expiring and Expired, plus response/error details and audit history.
9. Design for supported follow-up operations such as Part-B vehicle/transporter updates, cancellation, validity extension and bulk generation, subject to the selected GSP's API capabilities and government rules.

### Integration and safety prerequisites
- Prasad Apparels uses **Tally.ERP 9 in accounting-invoice-only mode**. The E-Way Bill workflow must therefore use the saved invoice data in Prasad Business, not depend on ERP 9 inventory-mode E-Way Bill fields.
- Choose and onboard an authorised GSP; confirm pricing, API coverage, production approval, rate limits and support before enabling live submission. Tally's own GSP credentials are not assumed to be reusable by this independent app.
- If e-invoicing/IRN is legally required for a particular invoice, enforce the required IRN dependency before or with E-Way Bill generation as applicable.
- Keep a human review and confirmation step before submission. Log who confirmed, when, the submitted invoice snapshot, GSP request reference and government response.
- Do not assume a saved local invoice is securely available across devices. Before live production use, implement authenticated backend storage, access controls, encrypted transport, backups and recovery. Until then, this feature must remain a non-submitting preview/demo.
- Do not hard-code the ₹50,000 threshold as the only rule. Apply current central/state rules, exemptions, transaction type and applicable exceptions, and require operator review where applicability is uncertain.


## Official WhatsApp Business Platform — reminder delivery foundation

The Worker now includes a **server-side WhatsApp Cloud API adapter**. It is intentionally not live until Meta onboarding, D1 migration and secrets are configured, and a secure application backend is connected.

### What this foundation supports
- Queueing approved WhatsApp template reminders through an authenticated server-to-server endpoint.
- Customer opt-in records and opt-out handling (STOP / UNSUBSCRIBE).
- A 15-minute scheduled queue worker with limited retries and duplicate protection.
- Meta webhook verification using the configured verify token and signed webhook requests using the Meta app secret.
- Message status updates (accepted, sent, delivered, read, failed) linked to provider message IDs.
- No WhatsApp access token or app secret in browser code or Git.

### Required Meta assets
1. A Meta business portfolio.
2. A WhatsApp Business Account (WABA).
3. A business phone number connected to the WhatsApp Cloud API.
4. A permanent/system-user access token with the required WhatsApp messaging permissions.
5. An approved **UTILITY** message template for payment reminders in each language used.
6. A Meta app webhook subscription for WhatsApp message/status events.

Official Meta documentation: https://developers.facebook.com/documentation/business-messaging/whatsapp/overview

### Cloudflare setup
1. Apply `cloudflare/whatsapp-schema.sql` to the existing D1 database (it includes the original `sync_snapshots` table, so it can also initialise a fresh database).
2. Configure these Worker secrets with Wrangler; never commit them:
   - `WHATSAPP_SERVICE_TOKEN` — long random server-to-server credential used only by a trusted backend job/service.
   - `WHATSAPP_ACCESS_TOKEN` — Meta Cloud API access token.
   - `WHATSAPP_PHONE_NUMBER_ID` — Meta phone-number ID.
   - `WHATSAPP_VERIFY_TOKEN` — random value entered in Meta webhook configuration.
   - `WHATSAPP_APP_SECRET` — Meta app secret used to verify webhook signatures.
3. Optionally set Worker variable `WHATSAPP_GRAPH_API_VERSION` to a currently supported Graph API version. The code defaults to `v27.0`; confirm the version available to your Meta app before production.
4. Deploy the Worker. Configure the Meta webhook callback URL as `https://YOUR-WORKER-DOMAIN/api/whatsapp/webhook` and subscribe to the WhatsApp account's message/status webhook field.
5. Create and get Meta approval for a payment reminder template. Template name and parameter order must exactly match the approved template.
6. Test with Meta's test number and opted-in test recipient before any real customer messaging.

### Internal API contract (server-to-server only)
- `POST /api/whatsapp/consent` — authenticated with `WHATSAPP_SERVICE_TOKEN`; body: `{ "customer_ref": "CUST-001", "phone_e164": "919876543210", "opted_in": true, "consent_source": "signed customer form, 2026-11-22" }`. Use `opted_in:false` to record opt-out.
- `POST /api/whatsapp/reminders` — authenticated with `WHATSAPP_SERVICE_TOKEN`; body: `{ "reminder_id": "REM-001", "customer_ref": "CUST-001", "invoice_ref": "INV-001", "stage": "due_today", "template_name": "prasad_payment_reminder", "language_code": "en", "parameters": ["Customer", "Invoice", "₹ amount", "Due date", "Total due"], "scheduled_at": "2026-11-22T10:00:00.000Z" }`.
- These endpoints are **not for browser calls**. Do not put `WHATSAPP_SERVICE_TOKEN` in app JavaScript, localStorage, GitHub Pages or the mobile device. Only a trusted authenticated backend should call them.
- `GET /api/whatsapp/webhook` handles Meta subscription verification; `POST` verifies the Meta signature and records message status callbacks and opt-out keywords.

### Important production boundary
The current Prasad app stores customer, invoice and receipt data in browser localStorage. It does not yet have secure shared customer/invoice storage, a user-login/role system or a trusted server-side reminder scheduler that calculates live balances. Therefore **automatic customer reminders are not yet enabled**: this commit provides the protected provider/queue/webhook foundation only. Do not send real reminders until the shared backend reads reconciled invoice-wise balances, checks consent and duplicate rules, applies customer reminder preferences/quiet hours, and builds the approved template parameters. Manual WhatsApp share remains the fallback. A successful API acceptance is not proof of delivery; use webhook status.


Setup instructions for Meta onboarding, template approval, Cloudflare secrets and go-live checks: [`WHATSAPP-CLOUD-API-SETUP.md`](WHATSAPP-CLOUD-API-SETUP.md).

Customer profitability, gross-margin, style-performance and payment-behaviour roadmap: [`CUSTOMER-PROFITABILITY-ANALYSIS.md`](CUSTOMER-PROFITABILITY-ANALYSIS.md).

## Purchase cost entry and style cost history

See [Purchase Cost Entry & Style Cost History](PURCHASE-COST-AND-STYLE-HISTORY.md) for the approved workflow specification covering supplier-bill cost capture, manual verified style costs, effective-dated history, landed-cost allocation, costing-method safeguards and integration with customer/style/month profitability reports. This is a roadmap, not a live feature yet. Effective-dated style costs must be labelled as estimated COGS until batch or reconciled stock traceability supports actual cost matching.


## Master requirements and usability checklist

See [Master Requirements Register & Usability Audit](MASTER-REQUIREMENTS-AND-USABILITY-AUDIT.md) for the complete owner-approved feature checklist, what is currently prototype code versus specification/foundation only, GST-for-CA-only scope, and the usability and final acceptance requirements. This register must be kept current as implementation progresses.


## Garment stock and inventory control

See [Garment Stock & Inventory Control](GARMENT-STOCK-INVENTORY-CONTROL.md) for the approved style/colour/size stock ledger workflow, supplier inward/GRN, production movements, reservations, dispatch, returns, transfers, physical counts, costing safeguards and Tally.ERP 9 accounting-only boundary. This is a workflow specification; the complete stock screens, movement engine and shared ledger are not yet implemented.


## Supplier purchase workflow — linked records (implementation update)

The supplier workflow now has a first linked path across existing browser-local screens:
1. Supplier Master stores supplier contact, GSTIN, PAN, constitution, payment terms and materials supplied.
2. Approved Purchase Orders and GRNs can be selected when reviewing a supplier purchase bill.
3. A bill link is validated against the selected PO supplier and the selected GRN's PO; a GRN cannot be linked to a second bill.
4. The GRN link is a document relationship only. Physical stock is still posted only by the QC-acceptance workflow, not by entering a bill.
5. Invoice-wise supplier payments are allocated to a specific purchase bill. Confirmed contractor/job-work TDS is captured in the same payment workflow and appears in the TDS working register / CA export.
6. PO-level advances remain separately labelled from invoice-wise accounts-payable allocations; do not add both figures together as a single supplier balance until advance-to-invoice allocation is implemented.

This is a browser-local workflow improvement, not a shared multi-user ledger. It does not post purchase vouchers to Tally, verify GSTIN/PAN with government services, file GST/TDS returns, or replace CA review. Supplier PAN/constitution defaults are aids only; applicability and deduction must be verified by the CA.


### Production acceptance and QC stock control

Record valid Packing-stage good output in **More → Production tracking & problems** before posting an accepted QC batch into saleable garment stock. Accepted QC quantities cannot exceed packed good output. The routing workboard shows packed, QC-accepted and receipt-verified quantities separately. Manufacturing costing shows cost per verified accepted garment only when required material rates, routing and exact posted QC receipts reconcile. This local workflow currently compares packed output at MO-total level; browser/device and shop-floor acceptance testing is still required.


Production routing now records garment size against each operation. QC accepted stock is limited by packed good output for the same manufacturing order, colour and size. Legacy route entries without a size are flagged for review; the app does not allocate them automatically.


### Multi-colour production planning

Manufacturing orders support a colour × size matrix using `Colour|Size:Qty,Size:Qty; Colour|Size:Qty`. All cells must total the MO quantity. Routing and QC reconcile by exact colour and size. BOM/cutting/accessory/job-work cost allocation still needs matrix integration before live production use.


### Colour-size material planning and cutting control (implementation update)

- The locked MO colour × size matrix is validated for duplicate cells, positive whole-piece quantities and exact total against the MO quantity.
- BOM material requirements aggregate each size across the MO's colour cells, so size-specific consumption is calculated from all planned colours rather than a legacy single-colour size string. Common BOM components continue to apply across the full MO.
- The production cutting register now captures garment colour separately from the fabric roll shade and blocks cutting for a colour-size cell not in the MO matrix or above that cell's planned pieces. Existing legacy single-colour size-plan behaviour remains as fallback.
- Cutting quantities are recorded per garment colour and size for reconciliation.
- Accessory issues now capture garment colour and size for matrix orders, calculate the cell-specific expected trim quantity and block cumulative issue beyond that variant's requirement; legacy orders retain their existing flow.
- Job-work challans now validate garment colour and size against the MO matrix and cap sent pieces independently for each colour-size-operation combination. Legacy single-colour MOs retain their previous size-plan check. Fabric roll issue/used/waste/return remains the existing fabric ledger movement; it is not yet an automatic colour-wise fabric consumption allocation or a full variant-level reservation ledger. Accessory issue and contractor job-work still need the same variant-level enforcement before live use.
- Added a unit test for colour aggregation into size-specific BOM demand and duplicate-cell rejection. Browser/shop-floor acceptance testing remains pending.


### Variant-level manufacturing costing (implementation update)

- Added colour-size cost reconciliation using garment-colour/size-tagged fabric cutting records, net accessory issue/return movements, and contractor job-work costs attached to colour-size challans.
- Material rates remain MO/material-specific. Missing rates and unallocated variant movements are explicit costing exceptions; no guessed variant cost is published.
- MO-wide other production charges without a colour-size tag are allocated by planned quantity across the MO variants. Charges carrying a valid colour and size are assigned directly to that cell.
- Cost per verified accepted garment is shown per colour-size cell only when that cell's costing inputs and the MO's production/QC receipt audit are clean. The MO-level accepted denominator now uses total variant acceptance, including multi-colour MOs.
- This is a costing worksheet, not accounting or stock valuation. Historical untagged cutting, trim or job-work rows remain unallocated and need correction; material reservation and automatic consumption posting are not yet implemented. Browser/shop-floor testing remains pending.


### Variant-specific BOM demand and material reservation (implementation update)

- BOM components can now be tagged with a garment colour separately from the component's own fabric shade/colour, plus an optional garment size.
- For colour-size MOs, the material requirement calculator filters each BOM line to its exact garment-colour/size cell; size-only lines aggregate that size across colours, colour-only lines aggregate that colour across sizes, and untagged lines apply to the whole MO.
- The existing reservation workflow now uses these calculated quantities and reserves the resulting shared physical material requirement by material identity. This avoids double-reserving the same shared fabric/trim stock across colour cells while preserving variant-specific demand calculation.
- This is still a material reservation gate, not automatic variant-wise stock issue. Fabric cutting and accessory issue movements remain separately recorded; legacy BOM snapshots without garment-colour tags continue to behave as shared/common components.


### Variant-wise material consumption audit

The production costing workspace now includes a read-only colour-size material reconciliation. It compares BOM demand with exact-variant fabric cutting movements (issue, return, used and wastage) and accessory OUT/IN movements. Fabric shade is mapped through the fabric roll master and is not confused with garment colour. Fabric issue is not treated as consumption when used quantity is absent; accessory net issue is labelled custody, not proven consumption. Untagged legacy movements and missing mappings remain exceptions rather than being guessed or auto-posted. Shop-floor acceptance testing is still required.


### Variant-specific cutting and accessory issue controls

For colour-size manufacturing orders, cutting records require garment colour and size and cannot exceed the remaining planned quantity for that cell. Accessory OUT/IN movements require the exact garment variant, whole-piece quantities and valid dates; returns are capped at the outstanding issue for that same cell. BOM matching includes garment colour and size. Legacy untagged records are not guessed into a variant. These are local-record controls pending browser/shop-floor acceptance testing.


### Cutting-to-stitching output reconciliation (implementation update)

- Production routing now displays a colour-size reconciliation of MO planned quantity, actual saved cutting-batch pieces, Cutting-stage good/rejected/rework output, first-pass Stitching input, and good pieces awaiting handover.
- The same view shows fabric issued, used, wastage and reusable returns from cutting batches.
- New Cutting-stage good-output entries are blocked when they exceed the recorded cutting-batch piece balance for that exact garment colour and size. Existing Stitching input remains constrained by the prior stage's good output through the production-route audit.
- Unmatched or untagged cutting and routing records are reported as exceptions; no retrospective allocation or automatic stock transfer is performed. Browser and shop-floor acceptance testing remains pending.


### Stitching-to-finishing handover and desktop workspace (implementation update)

- Production tracking now shows colour-size Stitching input, good, rejected and rework quantities; Finishing input, good, rejected and rework; and Ironing input. It calculates good pieces awaiting Finishing and awaiting Ironing. Rework-pass entries are excluded from first-pass handover totals to avoid double counting.
- The reconciliation flags downstream input above upstream good output, output above received input, unallocated legacy entries and variant plan issues. The production route validation remains the save-time control for stage input.
- A wide-screen desktop layout is included in the same responsive web/PWA app: at 1200px and above navigation becomes a persistent left sidebar, with a wider workspace. Tablet and mobile layouts remain available. This is not a separate Windows .exe/native desktop package.
- The separate Windows Tally connector is a different component; its earlier setup was not completed because the expected connector `server.py` file was missing from the PC folder. Tally live integration is not claimed.
- Browser testing on actual desktop hardware remains pending.


### Final packing stage and desktop installation

- Production tracking now reconciles Ironing good output against Packing input, then Packing good/rejected/rework quantities for each MO colour-size variant. It calculates good pieces awaiting packing and flags input/output above the preceding stage quantities.
- The production Packing stage is an operational output record. It does not itself create a sales-order carton packing slip, post finished stock, or authorize invoicing. Existing approved carton packing slips and invoice controls remain the separate commercial fulfilment process; explicit MO-to-sales-order traceability and full carton-level production allocation remain to be integrated.
- Added a desktop-install action for supported Chrome/Edge PWA installation, plus fallback installation instructions. The app remains the same responsive web app, installable as a desktop app window; this is not a compiled Windows `.exe`.
- Desktop install depends on the deployed HTTPS site, valid manifest icons, browser install eligibility and successful service-worker registration. Verify on an actual Windows desktop after Pages deployment.


## Cloud backend preparation

The Cloudflare Worker now contains authentication/MFA/permission endpoints and R2 encrypted snapshot backup routes, but it is not deployed or connected to the PWA. See [Cloudflare deployment and security acceptance checklist](CLOUDFLARE-DEPLOYMENT-CHECKLIST.md) before configuring a Cloudflare account. Do not use real business data until the checklist and the remaining PWA integration gates are complete.
