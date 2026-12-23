# 25 — Softwater 3.0: Documents, Printing, Exports and Dashboards

Status: DRAFT rev 5 (2026-12-15; rev 5 adds the `report_job` table, a gap found while writing briefs OP15-02 and OP15-08; rev 4 OP15-10 names the owners' report cards; rev 3 the PO round 4 answers: the basic I&E and SoFP join the essential set), after
review round 1 (S15-R1-1 accepted). Slice 15 of the 3.0 spec rewrite. Depends on slices 1–14 (`11-…` to
`24-sw3-notifications.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-29 (Document, Printing & Output Management), FR-30 (Dashboard & Operational Reporting).
- PO1: Q32 (server-side or another cost-effective generation; PDF, Excel, ordinary printing, thermal bill and receipt
  printing, download and sharing; printer specifications and paper sizes later).
- PO2: Priority 03 (bill and receipt layouts, thermal printer specifications, Report & Dashboard Register; essential
  outputs and reports in 3.0, wider reporting in 3.1 Phase 1).
- PO3: §1.2 (Priority 03 by **15 January 2027**), R5 (the 17 essential reports).
- PO4 Q5 (`sw3-requirements/po-responses-round4.md`): the Basic Income & Expenditure Statement and the Basic Statement
  of Financial Position in 3.0 as well (slice 3 §4.7); below, "the essential reports" means these 19.

**Replaces** PI-14 (v1 bill print parameters, held in `sw3-held-baseline.csv`): the pre-printed bill field placement
becomes the bill layout's alignment settings (§4.3).

**Task disposition:** the held row `PI-14` is WITHDRAWN and replaced by OP15-01..12.

**This slice owns:** the rendering engine (HTML print, PDF, thermal, Excel); document layouts for every 3.0 document
type of FR-29 §83; reproduction marks; output history; sharing; the report output framework (Excel and PDF of the
owners' reports, common headers, filters, totals); the national, department and organization dashboards; the
Notification Bar presentation (data from spec 24).

**Does not own:**

| Item | Owner |
|---|---|
| The data on each document, its numbers, status and the rules behind it | the owning slice (their "document data", see the table of §4.2) |
| The content, columns, filters and totals of each report; their CSV export | the owning slice (each one's report section); PO3 R5 lists them |
| Dashboard indicator values | the owning slice, through `IndicatorProvider` (§4.6) |
| Org logo, stamp, signature and their protection | slice 1 (`org.logo_file_id`, `org_authorized_officer_restricted`) |
| SMS sending from document screens | spec 24 (manual sending) |
| Comprehensive financial statements and the wider report set | 3.1 Phase 1 (PO2, PO3 R5) |

**Amendments to agreed slices** (additive, in the same commit):

| Slice | Change | Card |
|---|---|---|
| 1 (rev 20) | `platform.api.output`: `DocumentDataProvider` (`type()`, `load(orgId, id)` → `DocumentData`), `ReportProvider` (`code()`, `run(scope, params)` → `ReportTable`), `IndicatorProvider` (`indicators(scope)` → `List<Indicator>`), with the records of §6; slice 1's own `IndicatorProvider` for support tickets and approval requests (FR-30 §59–§62) | PI3-01, PI3-10 |
| 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Each slice's existing "document data" is delivered as `DocumentDataProvider` implementations, its existing reports as `ReportProvider` implementations, its existing dashboard data as an `IndicatorProvider`; no new data, rule or query. Each spec's contracts section names this once. | the owner's report or document-data card |
| 3 (rev 20) | As above, plus a `DocumentDataProvider` for posted journals (Journal Voucher) and journal drafts, read from its journal tables (FR-29 §62–§64), and the `IndicatorProvider` for financial and month-end indicators | L3-07, L3-10 |

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-137 | **Output never changes a record.** Rendering reads the owner's document data and writes only output history; it never numbers, posts, settles or moves stock. A failed render leaves the transaction as it was and can be retried. | FR-29-007..010, -378..385 |
| D-S3-138 | **Server-side rendering:** HTML templates per document type and layout, rendered to PDF on the server (one engine, no designer); browser print uses the same HTML; thermal layouts are narrow HTML/PDF for 80 mm and 58 mm paper until Priority 03 gives the printer specification. | PO1 Q32, FR-29 §84 |
| D-S3-139 | **Layouts are code, settings are data.** Each document type has fixed layouts shipped with the release (Normal Bill, Red Bill, pre-printed bill, A4 and thermal receipt, …); the SA may change only alignment offsets for pre-printed paper, the org header lines and which optional sections show. | FR-29-017, -043..077, §84 |
| D-S3-140 | **The latest valid version is the document.** Bills render the latest statement version, with older versions only as marked history; a reversed receipt renders with a REVERSED mark; drafts render with a DRAFT mark and no official number. | FR-29 §10, §11, §23, §30 |
| D-S3-141 | **Reproduction marks:** a reprint of a bill or receipt is marked "Copy" with the reprint date (FR-29-384); other documents have no mark (FR-29-385). | FR-29-382..385 |
| D-S3-142 | **Scope is the RLS scope.** Reports and dashboards run under the caller's org or org-set scope (slice 1 §4.3); consolidated views include ACTIVE orgs only, and inactive orgs are visible to the SA alone. Filters can only narrow the scope. | FR-30-038..048 |

## 2. Scope

| Area | In 3.0 | Not in 3.0 |
|---|---|---|
| Documents | every document of FR-29 §83 (table of §4.2) in view, print, PDF and share; thermal for bills and receipts | a document designer; digital signatures; mass distribution |
| Reports | Excel and PDF for the owners' reports, beginning with the PO3 R5 set and the two basic statements (PO4 Q5) | reports outside PO3 R5 that the owners deferred; a report designer |
| Dashboards | national, department and organization dashboards; drill-down to an org; the Agent's own overview (slice 12) and the Meter Reading App progress (slice 11) stay in their slices | trend analytics beyond the comparisons of §4.6; predictive analysis |

## 3. Data model (schema `outputs`)

| Table | Columns and rules |
|---|---|
| `layout_setting` | **Global reference** with optional org override: `org_id` (null = global), `document_type`, `layout`, `offset_x_mm`, `offset_y_mm`, `paper` (`A4`, `A5`, `PREPRINTED`, `THERMAL_80`, `THERMAL_58`), `show_sections` (set), `header_lines` (EN/SI/TA), `version`. SA only (FR-29-017). |
| `output_event` | Append-only output history: `org_id`, `document_type`, `document_id`, `document_ref`, `activity` (`VIEW`, `PRINT`, `PDF`, `SHARE`, `REPRINT`, `EXPORT`), `format`, `user_id`, `at`. Written for bills, receipts and APCs on every activity, for other documents on PRINT, PDF and SHARE (FR-29-394..396; O3). |
| `share_link` | `token` (random, 128 bits), `org_id`, `document_type`, `document_id`, `created_by`, `expires_at` (default 7 days), `revoked_at`. Opens only that document's PDF (FR-29-373..377). |
| `layout_setting_change` | Append-only history of `layout_setting` (`before`, `after`, `by`, `at`). |
| `report_job` | Background report runs over 50,000 rows (§4.5): `id`, `org_id` (null for a consolidated run), `code`, `params`, `format`, `status` (`QUEUED`, `RUNNING`, `DONE`, `FAILED`), `requested_by`, `file_id`, `error`, `created_at`, `finished_at`, `expires_at` (24 h after finishing). Visible to the requester and the SA. |

## 4. Behaviour

### 4.1 Rendering (D-S3-137..141)

`GET /v1/orgs/{org}/documents/{type}/{id}?format=html|pdf|thermal80|thermal58&layout=` checks the caller's permission
on the owner's record (the provider's `load` runs under the caller's scope, so another org's record is not found,
FR-29-397..400), loads `DocumentData`, applies the layout and org header (logo from slice 1; stamp and signature images
only where the PO approves a document type, O4, never from the restricted table outside platform scope), and returns
the output. A render failure returns 503 `OUTPUT_FAILED` and changes nothing; the user retries (FR-29-378..381).
Numbers and dates are shown as the owner stores them: standard and monthly references, Billing Month, document date
(FR-29 §7–§9).

### 4.2 Document types (FR-29 §13–§63)

| Document | Owner (document data) | Layouts | Marks |
|---|---|---|---|
| Open Bill (field) | slice 11 §4.3 | pre-printed, A5 | pending consumption shown as blank fields (FR-29-078..089) |
| Closed Bill / Monthly Statement | slice 11 §4.6 | Normal, Red (from the bill), A5, thermal | Copy on reprint; corrected version noted (FR-29 §16–§23) |
| Customer Receipt | slice 6 §4.10 | A5, thermal | PROVISIONAL; REVERSED; Copy; settlement breakdown mandatory (FR-29 §24–§30) |
| Agency Payment Confirmation (APC) | slice 12 §4.3 | A5, thermal | not a receipt; charges apart (FR-29 §31) |
| Agency Top-Up Receipt, other receipt types | slice 6 §4.6 | A5, thermal | as receipts (FR-29 §32–§33) |
| Invoice, invoice batch summary, selected customer list | slice 5 | A4 | instalment schedule when present (FR-29 §34–§37) |
| Purchase Order, Service Order, GRN, SRN | slice 8 §4.9 | A4 | DRAFT / NOT ACCEPTED (FR-29 §38–§44) |
| Material Consumption Note, Internal Stock Return | slice 10 §4.12 | A4 | — (FR-29 §45) |
| Printable Work Order | slice 13 §4.5 | A4 | blank material and signature sections (FR-29 §46–§53) |
| Voucher Draft, Payment Voucher | slice 9 §4.8 | A4 | "Draft — not a payment" (FR-29 §54–§58) |
| Fund Transfer Voucher, transit documents | slice 4 §4.2, §4.3 | A4 | transit lifecycle shown (FR-29 §59–§61) |
| Journal Voucher, Journal Draft | slice 3 §4.4 (rev 20 provider) | A4 | DRAFT (FR-29 §62–§64) |
| Customer, supplier, employee and agency statements | slice 11 §4.6, slice 7 (SU7-09), slice 9 (Employee Payable), slice 12 §4.6 (wallet ledgers) | A4 | — (FR-29 §65–§66) |

Layout content follows the owner's document data field for field; Priority 03 layouts replace the seeded ones in
OP15-11 without changing the providers.

### 4.3 Pre-printed bills (FR-29 §14–§15)

The pre-printed layout prints values at fixed positions; the SA sets `offset_x_mm`/`offset_y_mm` per org and paper to
align with its stationery, replacing the 141 v1 parameters of PI-14. A test page prints the alignment marks.

### 4.4 Sharing, output history (FR-29 §74, §79)

`POST …/documents/{type}/{id}/share` (users with read access) returns a `share_link` URL for the PDF; the link reveals
only that document, expires, can be revoked, and writes `output_event` (SHARE). Channels (WhatsApp, e-mail) are the
device's own share sheet; the system sends nothing (O2). History: `GET …/documents/{type}/{id}/outputs`.

### 4.5 Reports (FR-29 §65–§73, FR-30 §68–§76)

`GET /v1/orgs/{org}/reports` lists the providers the caller may run; `GET /v1/reports/{code}?scope=…&params…&format=
csv|xlsx|pdf` runs the provider under the caller's scope (an org or an org-set within the caller's admin scope;
D-S3-142) and renders: a common header (report name, scope, period and date basis, generation time, user), the table,
the provider's totals by unit (never adding litres to cubic metres, FR-30-070), and a footer. Excel keeps numbers as
numbers and dates as dates; PDF paginates with repeated headers. Each run writes `output_event` (EXPORT). Large
reports (over 50,000 rows) run as a background job and are downloaded when ready.

### 4.6 Dashboards (FR-30 §3–§67, §77)

`GET /v1/dashboards/{level}` with level `national` (SA), `department` (SA, SUPERVISOR, OBSERVER in their admin unit),
`organization` (any of them for an org in scope; OPERATOR and MONITOR for their org). It calls every
`IndicatorProvider.indicators(scope)` with a 3 s budget each (a slow provider shows as unavailable) and groups them by
the FR-30 areas:

| Area (FR-30) | Provider |
|---|---|
| organizations, memberships, accounts, supply types, connection status, zones, tariffs (§10–§16) | slice 2 |
| billing, readings, consumption, statements, Normal and Red bills (§17–§27) | slice 11 |
| invoices, instalments, recurring (§28–§31) | slice 5 |
| customer financial indicators, revenue, collection and settlement, receipts (§32–§36) | slices 3, 5, 6 (each its own measure, never netted, FR-30 §83) |
| cheques, cash and bank, transit (§37, §51–§53) | slice 4 |
| agency operations and Advance Wallets (§38–§41); Subscription Wallet figures only at the national level for the SA, never in department or organization dashboards (agency-restricted data, slice 1 §4.3) | slice 12 |
| inventory and warnings, material consumption (§42–§45) | slice 10 |
| purchasing, suppliers, payments (§46–§50) | slices 8, 7, 9 |
| financial management, statements access, month-end and year-end readiness (§54–§55, §63–§65) | slice 3 |
| service requests and work orders (§56–§58) | slice 13 |
| support tickets and approval requests (§59–§62) | slice 1 |
| operational warnings (§66) | the Notification Bar of spec 24 |

The AGENT is not a user of these dashboards: its own agency's overview, both wallet balances and their histories
(FR-30-036) stay in slice 12's Agent overview (§4.6 there), under its agency scope (S15-R1-1).
Each indicator carries a link to its list or report; the link opens through the owner's permissions (FR-30 §67).
Comparisons are this month against the previous month and the same month last year where the provider supplies both
(FR-30 §71). Dashboards are computed on request; no stored snapshots in 3.0.

## 5. Migration rules

- PI-14 v1 bill print parameters are not migrated; each org's pre-printed alignment is set at go-live with the test
  page (§4.3).
- No v1 output history is migrated.

## 6. Contracts (task OP15-01)

**`platform.api.output`** (slice 1 rev 20):
- `DocumentData(type, id, ref, orgId, status, marks, header, sections)`: `sections` are named key-value groups and
  tables; values are typed (text, amount, quantity with unit, date, period).
- `ReportTable(columns, rows, totals, dateBasis, scopeLabel)`; `Indicator(area, code, label, value, unit, previous,
  sameMonthLastYear, link)`.
**`outputs.api`** (new module `outputs`): `DocumentOutputQuery` (history), `DashboardQuery`.
- **Settings:** none; layout settings are the table of §3.
- **`ErrorCode`:** 404 `DOCUMENT_NOT_FOUND`, `REPORT_NOT_FOUND`; 410 `SHARE_LINK_EXPIRED`; 503 `OUTPUT_FAILED`.

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| OP15-01 | Contracts in `platform.api.output` and `outputs.api`, `ErrorCode`, fakes (§6) | 1.0 | PI3-01 |
| OP15-02 | Schema, RLS; `validate-schema.sh` green (§3) | 1.0 | OP15-01, PI3-04 |
| OP15-03 | Rendering engine: HTML templates, PDF, thermal widths, fonts for SI and TA, org header (§4.1) | 3.0 | OP15-02 |
| OP15-04 | Bill layouts: Open, pre-printed with alignment, Normal and Red, reprint marks (§4.2, §4.3) | 2.5 | OP15-03, MB11-13 |
| OP15-05 | Receipt, APC and top-up layouts, A5 and thermal (§4.2) | 2.0 | OP15-03, RC6-11, AG12-09 |
| OP15-06 | Invoice, purchasing, inventory, Work Order, voucher, FTV and journal layouts (§4.2) | 3.0 | OP15-03, IN5-11, PU8-07, IV10-14, SR13-05, PV9-09, CB4-04, CB4-05, L3-07 |
| OP15-07 | Sharing and output history (§4.4) | 1.0 | OP15-03 |
| OP15-08 | Report framework: CSV, Excel, PDF, scope, background jobs (§4.5) | 2.5 | OP15-02 |
| OP15-09 | Dashboards: levels, scope, providers, drill-down (§4.6) | 2.5 | OP15-02, PI3-04 |
| OP15-10 | Providers wired in the owners' modules (document, report, indicator) for the PO3 R5 reports, the two basic statements (PO4 Q5) and §4.6 | 3.0 | OP15-08, OP15-09, PI3-10, C2-10, L3-10, CB4-09, IN5-11, RC6-11, SU7-09, PU8-07, PV9-09, IV10-14, MB11-13, AG12-10, SR13-10 |
| OP15-11 | Priority 03 bill and receipt layouts, thermal specification, report and dashboard register reconciled | 1.5 | OP15-04, OP15-05, OP15-06, OP15-10; client input Priority 03 (by 15 Jan) |
| OP15-12 | E2E and hardening (§8) | 1.5 | OP15-06, OP15-07, OP15-11 |

**Total: 24.5 ideal days.**

## 8. Acceptance

1. **No side effects:** printing, downloading and sharing a receipt 10 times leaves its number, settlements and the
   ledger unchanged and writes 10 history rows.
2. **Latest version:** a corrected bill prints its latest version; the earlier one only from history, marked.
3. **Marks:** a provisional receipt prints PROVISIONAL and no settlement wording; a reprint prints "Copy"; a voucher
   draft prints "Draft — not a payment" and no VOU number.
4. **Scope:** an OPERATOR cannot render another org's document (404); a SUPERVISOR's department report excludes
   inactive orgs and any org outside the unit; the SA sees inactive orgs.
5. **Restricted data:** Subscription Wallet figures appear in dashboards only for the SA; an Agent sees its own
   agency's wallets in its slice 12 overview and never another agency's; the officer's signature never appears in a
   document without PO approval.
6. **Exports:** each PO3 R5 report and each basic statement (PO4 Q5) exports to CSV, Excel and PDF with the same totals.
7. **Share link:** opens only its document, expires, and a revoked link returns 410.
8. **Thermal:** an 80 mm and a 58 mm receipt render without clipping in EN, SI and TA.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | Priority 03 layouts and thermal printer specification (15 Jan) | seeded layouts, 80 mm and 58 mm |
| O2 | Sharing channels (FR-29-377 note) | expiring PDF link and the device's share sheet |
| O3 | Recording every view and download (FR-29-396) | all activities for bills, receipts, APCs; print, PDF and share for others |
| O4 | Stamp and signature images on documents (FR-29 §6 note) | not printed until the PO approves per document type |
| O5 | Report & Dashboard Register (Priority 03) | the PO3 R5 reports, the two basic statements and the §4.6 areas |
