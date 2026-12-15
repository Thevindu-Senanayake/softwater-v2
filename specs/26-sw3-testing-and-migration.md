# 26 — Softwater 3.0: Data Migration, January Carry-Over, Go-Live Cutover and System Tests

Status: DRAFT rev 7 (2026-12-15; rev 7 MG16-13 names the E2E card of each slice; rev 6 MG16-18 facility card and MG16-19 early org setup (PO4-R1-1..3 fixes); rev 5 the PO round 4 answers), after review rounds 1–4 (S16-R1-1..4 accepted, -5
partly; S16-R2-1..3, S16-R3-1 accepted; agreed at rev 4). Slice 16 of the 3.0 spec
rewrite. Depends on slices 1–15 (`11-…` to
`25-sw3-outputs.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- PO1 F (cut-off 31 Dec 2026; history for reporting only; verified opening balances; eligible backdated transactions
  from 1 Jan 2027) and Q20–Q29.
- PO2 B1–B6 (opening stock and ledger, instalments, loans, non-water customers, master data by 5 Jan, extract on 1 Jan,
  reconciliation report by 10 Jan, approval by 17 Jan), F4 (transition backdating).
- PO3 R6 (imported and manual opening balances), R7 (item master), R11 (transition backdating), §1.1 (integrated
  testing from 11 Jan), §1.5 (readiness review 24 Jan; access without affecting live operations).
- PO4 (`sw3-requirements/po-responses-round4.md`): Q1 (manual opening window 2–8 Jan, facility by 2 Jan), Q2 (opening
  stock), Q3 (missed extract), Q4 (premises reassigned), Q6 (account statuses), Q10 (mixed zones split).
- FR-05-105, FR-06 (migrated accounts), FR-13-058..062 (migrated meters), FR-14-045..049 (migrated previous statement
  balance), ANN-01 (opening balances, migration).

**Replaces** `07-testing-and-migration.md` §2–§5 and §8 for 3.0: the v1-parity golden master, the v1 ledger rebuild,
the shadow run and the v1 contract compatibility do not apply, because the client's 3.0 rules replace v1 behaviour
(slice 1 §0). §1 (test strategy, CI, Testcontainers, time control, tenancy tests) and §7 (non-functional tests) stay
as the method, re-targeted by the cards below.

**Task disposition** (`sw3-task-disposition.csv`; the held rows of `sw3-held-baseline.csv` are each decided):

| v2 card | Disposition | 3.0 card | Reason |
|---|---|---|---|
| TM-02 | WITHDRAWN | MG16-12 | architecture and tenancy suites re-specified on the 3.0 modules and RLS families |
| TM-04, TM-05 | WITHDRAWN | — | golden-master capture: 3.0 is not v1-parity (slice 1 §0) |
| TM-06A | AMEND | MG16-03 | engine kept; mapping re-targeted to the 3.0 schemas and the slices' §5 rules |
| TM-06B | WITHDRAWN | MG16-03 | anomalies, dry-run and reload guards fold into the engine card |
| TM-07 | WITHDRAWN | — | no v1 ledger or stock rebuild: history goes to `legacy_entry` (slice 3 D-S3-36), stock starts empty |
| TM-08 | AMEND | MG16-09 | reconciliation re-targeted to the 3.0 opening position (§4.5) |
| TM-09 | WITHDRAWN | — | golden-master replay (as TM-04) |
| TM-10 | WITHDRAWN | MG16-15 | v1 contract compatibility replaced by 3.0 OpenAPI contract tests |
| TM-11A, TM-11B | WITHDRAWN | MG16-13 | system scenarios rebuilt from the slices' §8 acceptance |
| TM-12 | WITHDRAWN | MG16-14 | performance re-targeted (3.0 bill run, receipts, reports) |
| TM-13 | WITHDRAWN | MG16-16 | security suite on the 3.0 permissions and RLS families |
| TM-14 | WITHDRAWN | MG16-17 | resilience tests; the DR drill evidence goes with the release plan's backup policy |
| TM-15 | WITHDRAWN | MG16-11 | go-live cutover per org instead of a shadow run |

TM-00, TM-01 and TM-03 (contracts in CI, test infrastructure, anonymised snapshot pipeline) stay KEEP.

**This slice owns:** the extract and the migration tool (staging, mapping, anomalies, dry-run, reload, run order); the
load runs that call each owner's import entry point; the operational reconciliation and its merge with the ledger
reconciliation of slice 3 into one report per org; the sign-off record; the January carry-over; the go-live cutover
runbook; the cross-slice system, contract, performance, security and resilience suites.

**Does not own:**

| Item | Owner |
|---|---|
| Each area's mapping rules and import entry points | the owning slice's §5 and its migration card: PI3-11, C2-11, L3-09/L3-11, IN5-10, RC6-10, SU7-08, PV9-07, IV10-08, MB11-14, AG12-11, SR13-11 |
| Opening balance posting, duplicate-recognition guard, legacy history, ledger reconciliation and evidence | slice 3 (§4.6, §5; L3-09, L3-11) |
| Manual opening entries and Opening Stock | the orgs, through slices 3 and 10 |
| Integrated testing with the PO, readiness review, backup policy, go/no-go | release plan |

**Amendments to agreed slices** (additive, in the same commit):

| Slice | Change | Card |
|---|---|---|
| 6 (rev 9) | `receipt.legacy_ref` (nullable, unique per org) and `source` (`NORMAL`, `CARRY_OVER`); a CARRY_OVER receipt (SA, migration job only) posts through the normal receipt service on its v1 date: the period must be OPEN, the slice 1 backdating limit does not apply to it (§4.6); `ReceiptIssued` carries `source` | RC6-10 |
| 12 (rev 6) | `apc.legacy_ref` (nullable, unique per org) and `source` as above; a CARRY_OVER payment (migration job only) takes its v1 date under the same period rule; `AgencyPaymentConfirmed` carries `source` | AG12-11 |
| 11 (rev 7) | `first_billing_month` uses the zone's last v1 bill **on or before** 2026-12-31; `bill_task.carry_over` flag for a January run at go-live (§4.6); `BillClosed` carries `carryOver`; v1 readings of January are imported with `source = MIGRATION` | MB11-14 |
| 14 (rev 4) | Events with `source = CARRY_OVER` (receipts, agency payments) or `carryOver = true` (bills) create no SMS and no in-app notification (§4.6) | NT14-05 |

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-143 | **Migrate masters, verified opening balances and reporting history; never replay v1 transactions.** v1 transactions up to the cut-off become reporting history (slice 3 `legacy_entry`, v1 stock history); the 3.0 books open on 2027-01-01. | PO1 F, Q29; PO2 B1 |
| D-S3-144 | **One tool, owners' entry points.** `tools/migrate` reads one frozen extract and writes staging tables of schema `migration`; every 3.0 record is created by the owning slice's import entry point (under `runAs(org)`, source IMPORT or MIGRATION), never by direct writes to another module's tables. | D-029; slice 1 §0 (ownership) |
| D-S3-145 | **Anomalies stop or list.** Every ERROR is found by the preflight before any write; a load that still fails leaves the org `LOAD_FAILED` until a reload clears it (§4.2); a WARN is listed in the org's report for a decision. Every anomaly code of the slices' §5 is in one catalogue (§3). | PO1 Q23, Q29 |
| D-S3-146 | **The cut-off boundary is exactly 2027-01-01 00:00 Asia/Colombo, whatever the snapshot time.** The extract is one consistent v1 snapshot taken at or after the boundary (refused before it; actual time in `sw3-actuals.csv`); rows are classified by business date alone: before it → openings and history; at or after it → carry-over, never part of an opening figure (S16-R1-1); dated before it but entered after the snapshot → later-identified opening corrections with PO approval (S16-R2-1). | PO1 F; PO2 B6 |
| D-S3-147 | **Go-live is per org and needs its PO approval.** An org opens in 3.0 only after its reconciliation is approved (PO sign-off, 17 Jan) and its carry-over is verified; until then v1 stays its live system and 3.0 is test-only for it. | PO2 B6; PO3 §1.5 |
| D-S3-148 | **January carry-over.** At an org's go-live, money received in v1 after the extract (customer receipts, agency payments, agency top-ups) is carried into 3.0 on its v1 date through the owners' normal services; January readings come from v1 and January billing runs in 3.0; everything else of January is entered by the org as backdated transactions under the transition rules. Carried transactions send nothing to customers. | PO1 F ("eligible backdated transactions from 1 January"); PO3 R11 |

## 2. Scope

| Area | In 3.0 | Not in 3.0 |
|---|---|---|
| Migration | orgs, users, geography and addresses, memberships, accounts, zones, premises, tariffs, meters, employees, suppliers, agencies, v1 complaints, imported opening balances, instalment schedules, wallets, previous statement balances, legacy GL and stock history | v1 transactions as 3.0 transactions; v1 SMS history; v1 settings flags; passwords |
| Carry-over | receipts, agency payments and top-ups after the extract; January readings | v1 January bills as 3.0 bills (replaced by the 3.0 January run, O1) |
| Tests | architecture and tenancy, system scenarios, OpenAPI contracts, performance, security, resilience | golden master; v1 shadow run |

## 3. Data model (schema `migration`, platform scope only)

| Table | Columns and rules |
|---|---|
| `run` | `id`, `kind` (`EXTRACT`, `LOAD`, `CARRY_OVER`, `RECONCILE`), `mode` (`DRY_RUN`, `LOAD`, `RELOAD`), `org_codes`, `started_at`, `finished_at`, `status` (`RUNNING`, `OK`, `FAILED`), `source_fingerprint` (snapshot id and time), `by`. |
| `stage_*` | one staging table per v1 source table of the extract, read-only after the extract run. |
| `id_map` | `kind`, `v1_id`, `org_id`, `v3_id`; unique (`kind`, `v1_id`). |
| `anomaly` | `run_id`, `org_id`, `code`, `severity` (`ERROR`, `WARN`, `INFO`), `entity`, `v1_ref`, `detail` (no secrets, no full NIC or mobile), `decision`, `decided_by`, `decided_at`. |
| `anomaly_code` | the catalogue: code, severity, owning slice, meaning (seeded from the slices' §5, e.g. `ORG_CODE_UNMAPPED` ERROR, `NIC_INVALID` WARN, `COA_CODE_UNMAPPED` ERROR when non-zero). |
| `org_state` | `org_id`, `state` (`NOT_LOADED`, `LOAD_FAILED`, `LOADED`, `RECONCILED`, `APPROVED`, `LIVE`), `approved_by`, `approved_at`, `approval_evidence`, `v1_frozen_at`, `carry_over_run_id`, `live_at`. |
| `recon_line` | `org_id`, `area`, `measure`, `v1_value`, `v3_value`, `difference`, `explanation`, `status` (`MATCHED`, `EXPLAINED`, `PENDING`, `OPEN`). |

RLS: platform scope only (slice 1 family "platform"); the PO and the orgs read the report through the outputs slice.

## 4. Behaviour

### 4.1 Extract (D-S3-146; deliverable Extract, 1 Jan)

`migrate extract` takes a consistent snapshot of every v1 database (`START TRANSACTION WITH CONSISTENT SNAPSHOT` with
the read-only user, or a restored copy), fills the `stage_*` tables, NFC-normalises text and converts datetimes from
`--source-zone Asia/Colombo` (rules of `07` §3.3, kept). It writes the fingerprint and refuses to run before 2027-01-01
00:00 Asia/Colombo. **Boundary** (D-S3-146; S16-R2-1). Every v1 row is classified by its **business date** (receipt,
payment, bill, reading or entry date) alone, never by its creation time:
- **Before the boundary and in the snapshot** → openings and history. The v1 balances used for openings are recomputed
  from those rows (v1 balance minus the rows dated at or after the boundary), so a snapshot taken later changes nothing.
- **At or after the boundary** → the carry-over set (§4.6), whenever it was entered; listed per org with its count and
  total from the first day.
- **Before the boundary but created after the snapshot** (late backdated entry in v1) → the **late set**. It is not
  carried as a January transaction: each row becomes a later-identified opening correction through slice 3 §4.6
  (effective date in an open period, reason = the v1 reference), on the same `item_ref` as the item it changes, so it
  is recognised once. The late set is listed in the carry-over report with count and value and needs the PO's
  approval before `LIVE`.

**A missed 1 January extract** (S16-R2-3, decided by PO4 Q3): the extract is due on 1 January (PO2 B6). A failed or
missed run is reported to the PO immediately (a critical risk, slice 17 D-S3-152) and retried at the earliest
opportunity, never before 1 January; the cut-off stays 31 December whatever the extract date (D-S3-146). The 10 and
17 January targets are not postponed automatically: any unavoidable change is agreed jointly with the PO and recorded
in the release change log. The anonymised copy for development comes from the same snapshot (TM-03).

From the extract, by 5 Jan: the **Organization list** (400101–400117 with the v1 ids, for PO confirmation) and the
**Address and postal master** (PO2 B5).

### 4.2 Load (D-S3-143..145)

**Preflight** (S16-R1-2): before any write, `migrate load` runs, for the whole org, every mapping and anomaly check of
all steps on the staging tables (the owners expose their checks as `validate` operations of their import entry
points). Any ERROR → nothing is written. Then the steps run in order, one transaction per step, each calling the
owner's import entry point with the owner's §5 rules:

| Step | Owner and rules |
|---|---|
| 1. Org, divisions, users and roles | slice 1 §4.10 (PI3-11) |
| 2. Geography and addresses | slice 1 / slice 2 masters |
| 3. Memberships, accounts, zones, premises, tariffs, employees | slice 2 §5 (C2-11) |
| 4. COA mapping applied, legacy history | slice 3 §5 (L3-11) |
| 5. Suppliers | slice 7 §5 (SU7-08) |
| 6. Agencies and Agent users | slice 12 §5 (AG12-11) |
| 7. Meters, reading history, billing state, item ages, zone months | slice 11 §5 (MB11-14) |
| 8. Instalment schedules (non-posting, before the opening entries) | slice 5 §5 (IN5-10) |
| 9. Imported opening balances: receivables (as charge items), advances, Instalments Receivable, Agency Advance Wallets; Subscription Wallets outside the GL | slice 3 §4.6 with the handlers of slices 5, 6, 12 (L3-09, RC6-10, AG12-06) |
| 10. v1 complaints, v1 stock history (reporting) | slice 13 §5 (SR13-11), slice 10 §5 |
| 11. Counters set after import | slice 1 §4.6, slice 2 §4.2 |

- A write step can then fail only for a technical reason. The org is set `LOAD_FAILED`; its users cannot sign in,
  nothing of it is reconciled or approved, and `--mode reload` (allowed in that state) deletes the org's load-created
  3.0 rows through the owners' reload hooks and loads again.
- **Manual entries survive a reload** (PO4 Q1): the owners' reload hooks delete only rows created by load runs; the
  org's manual opening entries and Opening Stock, with their users, dates and source references, are kept. The
  preflight of the reload checks them against the new load by `item_ref`, and a clash is an ERROR listed for decision,
  never a silent drop or a double recognition.
- **COA mapping approval** (S16-R2-2; PO1 Q28): a production load needs the six-to-seven-digit `code_mapping` of
  slice 3 (L3-11, L3-12) with the PO's approval recorded (who, when, reference); the approval reference is part of the
  run fingerprint and the report. A dry run may use an unapproved mapping and is marked so.
- `--dry-run` runs everything in transactions that roll back and writes the anomaly report and timings; a real load
  needs a dry run of the same fingerprint without ERROR anomalies.
- Re-running a step is idempotent by `id_map` and the owners' keys (`OB:` keys of slice 3, `INSTALMENT:` keys of slice
  5). `--mode reload --org X` recreates one org only while its state is `LOAD_FAILED`, `LOADED` or `RECONCILED`
  (never `APPROVED` or `LIVE`).
- Opening items are imported with the source-independent `item_ref` of slice 3 §4.6, so an imported balance and a
  manual entry of the same item cannot both be recognised (PO3 R6).

### 4.3 Manual opening window (facility by 2 Jan; entries 2–8 Jan; PO4 Q1)

The entry facility is available on production by 2 January (MG16-18; PO4-R1-1). Each org enters, from 2 to 8
January and effective 1 January, its manual balances through slice 3 §4.6:
- **Early org setup** (MG16-19): as soon as the COA Master is bound (L3-12), the tool creates every org on production
  from the extract (code, names, users, COA copy, periods, monetary accounts), with the division null until the
  Province District Division mapping arrives (5 Jan; slice 1 §4.10). From then the org enters its non-party balances
  (Cash & Bank, FDs, loans, other balances). The load (§4.2) completes the same org by its code and never recreates it.
- **Party balances** (supplier and employee payables) follow its production load (MG16-07), when those parties exist.
- A COA Master that arrives on 2 January rather than before it puts the first entries on 3 January; that, or any later
  delay, shortens the window and is a critical risk reported at once.

Actual opening data is entered only in production, never copied from staging or the review environment, and is kept
through any reload (§4.2). 8 January is the target of this first exercise, not a bar: later authorised entries follow
slice 3 §4.6 with the duplicate controls. Once the item master is approved, each org enters its Opening Stock through
slice 10 (PO4 Q2). The tool lists, per org, what is still missing against the v1 trial balance (§4.5), daily during the
window. The SA closes the window per org by disabling `opening_balance_entry_enabled`; later identified balances follow
slice 3 §4.6.

### 4.4 Previous statement balances

Slice 11 §5 sets `opening_statement_balance` from the v1 last bill on or before the cut-off and records the explained
`opening_difference` against the imported ledger lines (FR-14-045..049). The report lists every non-zero difference
for PO approval.

### 4.5 Reconciliation report and sign-off (deliverables 10 Jan and 17 Jan)

`migrate reconcile --org …` merges, per org, into `recon_line` and one report (through the outputs slice):
- the **ledger reconciliation** of slice 3 §5 (mapped v1 TB vs the 3.0 opening TB; every manual entry with its
  responsible user, entry date and available source reference (PO4 Q1); Cumulative Fund derivation; when Opening Stock
  is later, an inventory pending line with the v1 inventory value for comparison only, never recognised (PO4 Q2));
- the **structure changes** (PO4 Q4, Q10): every split mixed zone with the accounts moved to each new zone, and every
  account's previous and new premises number;
- the **operational reconciliation** of this slice: counts per entity (v1 rows, migrated, excluded with reason);
  per-account receivable, advance and instalment balances vs v1; previous statement differences (§4.4); Agency
  Advance and Subscription Wallet balances, negatives included; instalment schedules (lines and amounts left);
  meters and last readings; duplicate-membership candidates (FR-05-105, PO1 Q23).

Every line is MATCHED, EXPLAINED (with the explanation), PENDING (a later stage, e.g. stock) or OPEN. Unknown
differences are never posted to Suspense or Cumulative Fund (PO1 Q29, PO2 B1). The PO approves per org
(`POST /v1/platform/migration/orgs/{org}/approve {evidence}`, SA records it); approval needs no OPEN line. A
supplementary stock reconciliation follows before 17 Jan where Opening Stock came after 10 Jan (slice 3 §5).

### 4.6 January carry-over and go-live (D-S3-147, D-S3-148)

For an APPROVED org, at its go-live (runbook, MG16-11):
1. **Freeze v1** for the org (v1 users set read-only); record `v1_frozen_at`.
2. **Carry-over extract** (S16-R3-1), taken after the freeze: **every** v1 row of the org with a business date at or
   after the boundary up to the freeze watermark (`v1_frozen_at`), **whenever it was entered**, including rows entered
   after the 1 January snapshot: customer receipts, agency payments, agency top-ups, meter readings. Its watermark,
   count and amount per kind are reconciled against v1 before `LIVE`.
3. **Money**, per org in v1 chronological order (top-ups before payments at the same instant), each with
   `legacy_ref` = the v1 code and `source = CARRY_OVER`; a duplicate `legacy_ref` is skipped (idempotent):
   - customer receipts: slice 6 receipt service on the v1 date (OPEN period), method and monetary account mapped,
     allocations by the normal seniority;
   - agency top-ups: slice 6 `AGENCY_TOPUP` receipts (slice 6 rev 9) crediting the Advance Wallet through slice 12
     `AgencyWalletHandler` (AG12-06); a top-up into a negative wallet covers the deficit first by arithmetic (PO1 Q27);
   - agency payments: slice 12 APC path (slice 12 rev 6) with the ordinary wallet rules (D-S3-120: both wallets must
     cover it). A carried payment the wallets cannot cover is not forced: it is an ERROR
     `CARRY_OVER_WALLET_INSUFFICIENT` that stops the org's carry-over until the PO decides (for example an
     authorised slice 3 adjustment) (S16-R1-3);
   - an unmapped account, agency or monetary account is an ERROR. The carry-over is preflighted like a load.
4. **Billing:** v1 readings taken after the extract are imported as slice 11 readings (`source = MIGRATION`); January
   bill tasks run in 3.0 with `carry_over = true` for zones whose `first_billing_month` is January. The 3.0 statement
   is the account's January statement; the v1 January bill stays history and the report compares the two (O1).
5. **Everything else** (cash and bank movements, purchases, vouchers, stock, journals) is entered by the org as
   backdated transactions under the transition rules (slice 3 §4.3, PO3 R11; slice 10 §4.10). The runbook records,
   per org, that `transition_backdating_enabled` is on, the January period is OPEN, and stock entries follow the
   chronology after Opening Stock (S16-R1-4).
6. **Carry-over report:** v1 totals from the boundary vs 3.0 per area (receipts by method and account, agency payments,
   top-ups, both wallet balances per agency, bills); differences explained before `LIVE`.
7. Set `LIVE`; the org's users sign in to 3.0 (welcome SMS of slice 1 §5).

No customer SMS or in-app notification is created for carried transactions (amendment to slice 14).

### 4.7 System and non-functional suites

- **Architecture and tenancy (MG16-12):** module boundaries (`*.api` only across modules), no cross-schema foreign
  keys, every table in an RLS family of slice 1 §4.3, cross-org and cross-agency reads denied, org-set scope cannot
  write.
- **System scenarios (MG16-13):** one scenario per slice composed from its §8 acceptance, run end to end on one
  seeded org and one migrated org, including month-end close and the Notification Bar.
- **OpenAPI contracts (MG16-15):** the generated OpenAPI covers every endpoint of the slices' §6, error codes are those
  of the slices' `ErrorCode` lists, and a breaking change between builds fails unless recorded.
- **Performance (MG16-14):** bill task of 10,000 accounts ≤ 2 min in CI; receipt posting p95 ≤ 500 ms; the PO3 R5
  reports for the largest org ≤ 30 s; dashboards within the outputs slice budget.
- **Security (MG16-16):** authorization matrix from the slices' permissions and roles, restricted data (NIC, officer
  data, Subscription Wallet), injection, PII in logs, dependency and image scans.
- **Resilience (MG16-17):** restart during a bill task, outbox restart, DB connection loss, concurrent runs.

## 5. Migration rules

This slice adds none of its own beyond §4; the area rules are in each slice's §5.

## 6. Contracts (task MG16-01)

- **Import entry points used** (owners' cards): slice 1 `OrgImport`, `UserImport`; slice 2 `CustomerImport`; slice 3
  `OpeningBalanceService` (source IMPORT), `LegacyHistoryImport`; slice 5 `InstalmentImport`; slice 7
  `SupplierImport`; slice 10 `StockHistoryImport`; slice 11 `MeterImport`, `ReadingImport`; slice 12 `AgencyImport`;
  slice 13 `ServiceRequestImport`. An owner without a named entry point names it in its migration card.
- **Endpoints:** `GET /v1/platform/migration/runs`, `GET …/orgs/{org}/report`, `POST …/orgs/{org}/approve`,
  `POST …/orgs/{org}/go-live` (SA only).
- **`ErrorCode`:** 409 `CARRY_OVER_WALLET_INSUFFICIENT`, `MIGRATION_ORG_NOT_APPROVED`, `MIGRATION_RELOAD_REFUSED`,
  `MIGRATION_EXTRACT_TOO_EARLY`, `MIGRATION_MAPPING_NOT_APPROVED`; 422 `MIGRATION_OPEN_LINES`.

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| MG16-01 | Contracts, `ErrorCode`, the anomaly catalogue (§3, §6) | 1.0 | PI3-01 |
| MG16-02 | Extract: snapshot, staging, zone and NFC rules, date guard; Organization list and Address master (§4.1) | 1.5 | MG16-01, TM-03 |
| MG16-03 | Engine re-targeted (TM-06A): run order, dry-run, reload guards, id map, anomaly report (§4.2) | 3.0 | MG16-02, TM-06A |
| MG16-04 | Load runs, steps 1–6 with the owners' entry points (§4.2) | 2.0 | MG16-03, PI3-11, C2-11, L3-11, SU7-08, AG12-11; client input Province District Division mapping (5 Jan) |
| MG16-05 | Load runs, steps 7–11 (§4.2) | 2.0 | MG16-04, MB11-14, IN5-10, L3-09, RC6-10, AG12-06, SR13-11 |
| MG16-06 | Manual window support: per-org missing-balance list, window close, reload keeps manual entries (§4.2, §4.3) | 1.0 | MG16-05 |
| MG16-07 | Production loads of all 17 orgs, dry runs first; refused without the approved COA mapping (§4.2) | 1.5 | MG16-05, L3-12; client input COA Master (2 Jan) |
| MG16-08 | Previous statement differences listed (§4.4) | 0.5 | MG16-07 |
| MG16-09 | Reconciliation (TM-08 amended): operational lines, merge with slice 3, report, approval record (§4.5) | 2.5 | MG16-07, L3-11, OP15-08, TM-08 |
| MG16-10 | Supplementary stock reconciliation and the 17 Jan sign-off pack (§4.5) | 1.0 | MG16-09, IV10-08 |
| MG16-11 | Go-live cutover per org: freeze, carry-over money and readings, January run, carry-over report (§4.6) | 3.0 | MG16-09, RC6-10, AG12-11, MB11-14, NT14-05 |
| MG16-12 | Architecture and tenancy suites (§4.7) | 1.5 | TM-01, PI3-04 |
| MG16-13 | System scenarios from the slices' §8 (§4.7) | 3.0 | MG16-12, PI3-12, C2-12, L3-13, CB4-10, IN5-12, RC6-12, SU7-11, PU8-09, PV9-10, IV10-15, MB11-15, AG12-12, SR13-12, NT14-12, OP15-12 |
| MG16-14 | Performance (§4.7) | 2.0 | MG16-07, MB11-15 |
| MG16-15 | OpenAPI contract tests (§4.7) | 1.0 | TM-01 |
| MG16-16 | Security suite and scanners (§4.7) | 2.0 | MG16-12 |
| MG16-17 | Resilience tests (§4.7) | 1.5 | MG16-12 |
| MG16-18 | Opening entry facility on production by 2 Jan: opening balance entry (slice 3 §4.6) deployed, settings and roles ready, smoke-tested with a test org that is then removed (§4.3; PO4 Q1) | 0.5 | L3-09, RP17-02 |
| MG16-19 | Early org setup on production: orgs, users, COA copy, periods and monetary accounts from the extract, division left null until the mapping (§4.3) | 1.0 | MG16-18, MG16-02, L3-12, PI3-11 |

**Total: 31.5 ideal days** (rev 5: MG16-18, MG16-19). Milestone bindings (`sw3-card-milestones.csv`): MG16-02 delivers
Extract (on 1 Jan), Organization list and Address and postal master (by 5 Jan); MG16-04 needs the Province District
Division mapping (5 Jan); MG16-07 needs the COA Master (2 Jan) and the approved mapping; MG16-18 delivers the Manual
opening balance window (facility by 2 Jan, PO4 Q1); MG16-19 needs the COA Master; MG16-09 delivers the Reconciliation
report (by 10 Jan); MG16-10 delivers PO sign-off (by 17 Jan) and needs the Item master approval.

## 8. Acceptance

1. **Extract guard:** an extract started at 2026-12-31 23:59 Asia/Colombo is refused; at 2027-01-01 00:00 it runs and
   records its fingerprint. A missed 1 January extract is reported to the PO that day and retried; the retry keeps
   the 31 December cut-off.
2. **Ownership:** every 3.0 row created by a load has its owner's audit record and source IMPORT or MIGRATION; no
   load writes another module's table directly (architecture test).
3. **Stop on ERROR:** an unmapped org code or a non-zero unmapped COA code is found by the preflight and nothing of
   that org is written; a write step failing for a technical reason leaves the org `LOAD_FAILED`, and a reload
   restores a clean load.
4. **No duplicate recognition:** importing a receivable and then entering it manually for the same item is refused.
5. **Reconciliation:** each org's report has every line MATCHED, EXPLAINED or PENDING before approval; an OPEN line
   blocks it (`MIGRATION_OPEN_LINES`); nothing is posted to Suspense or Cumulative Fund for an unknown difference.
6. **Reload:** refused for an APPROVED or LIVE org.
7. **Carry-over:** a v1 receipt of 15 Jan appears once in 3.0 dated 15 Jan, settles by seniority, sends no SMS; a
   second run skips it; the carry-over report balances to v1 per method and account. A top-up into a negative Advance
   Wallet covers the deficit; a carried payment the wallets cannot cover stops the carry-over with
   `CARRY_OVER_WALLET_INSUFFICIENT`.
8. **January bill:** a zone last billed in v1 for December gets its January statement from the 3.0 run with the v1
   January reading and no SMS.
9. **Suites:** architecture, tenancy, system scenarios, contract, performance, security and resilience suites pass in
   CI.
10. **Boundary:** a v1 receipt at 2026-12-31 23:59 is in the opening receivable; one at 2027-01-01 00:00 is carried
   over; with the snapshot taken at 03:00, a receipt at 01:00 is carried over once and is not in any opening figure.
11. **Late entries:** a v1 receipt dated 30 Dec but entered on 3 Jan (after the snapshot) is not in the opening and
   not carried as a January receipt; it appears in the late set and becomes one opening correction on its item after
   PO approval.
12. **COA mapping:** a production load with an unapproved mapping is refused (`MIGRATION_MAPPING_NOT_APPROVED`).
13. **Entered after the snapshot:** a receipt, an agency top-up, an agency payment and a reading dated 20 Jan and
   entered in v1 on 20 Jan (after the 1 January snapshot, before the freeze) are each carried exactly once; the
   reading is an input of the January bill; the carry-over count and amount match v1 up to the watermark.
14. **Reload keeps manual entries:** a LOADED org with a manual FD opening entry is reloaded; the entry, its user and
   date are still there, and an imported row with the same `item_ref` is refused in the preflight.
15. **Zones and premises:** a v1 zone with 30 STANDARD and 5 BULK accounts becomes two zones; account numbers and the
   v1 reading order are kept; premises run 00010, 00020, … per zone with the v1 numbers in `legacy_premises_no`; the
   report lists both changes.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | v1 bills issued in January before an org's go-live (PO1 F, PO2 B6 silent) | the 3.0 January run replaces them with the v1 readings, no SMS; the report lists consumption and amount differences; alternative: the org stops v1 billing after the cut-off |
| O2 | ~~Manual opening window dates~~ | **Closed** (PO4 Q1): 2–8 Jan, effective 1 Jan, facility by 2 Jan |
| O3 | Go-live order of the 17 orgs | all on 31 Jan after their approval; a late org stays on v1 until approved |
| O4 | v1 read-only access after go-live | kept read-only for reference for 12 months |
