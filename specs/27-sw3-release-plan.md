# 27 — Softwater 3.0: Release Plan, Environments, Integrated Testing and Go-Live

Status: DRAFT rev 6 (2026-12-15; rev 6 D-S3-158 honest plan and re-dated milestones; rev 5 the AE Master card is L3-14; rev 4 the PO round 4 commitments), after review rounds 1–3 (S17-R1-1..4, S17-R2-1 accepted; agreed at rev 3). Slice 17 of the 3.0 spec rewrite. Depends on slices 1–16 (`11-…` to
`26-sw3-testing-and-migration.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- PO2 A3 (3.0 scope, 31 Jan; 3.1 Phase 1, 28 Feb; 3.1 Phase 2, 31 Mar), A4 (service requests in 3.0), the change
  control of A3 ("secondary refinements may be scheduled by mutual agreement").
- PO3 §1.1 (target kept; acknowledged risk is not acceptance of incomplete essential functions; integrated testing
  from 11 Jan; any change of date or essential scope reviewed jointly before go-live), §1.2 (client documents),
  §1.3 (backup, recovery and retention policy by 5 Jan), §1.4 (daily clarifications), §1.5 (progress report at least
  every three days, continuous PO access, immediate critical-risk reports, readiness review on 24 Jan).
- PO4 (`sw3-requirements/po-responses-round4.md`) §1.1 (the same commitments confirmed; integrated testing from
  11 Jan **until go-live**; a successful restoration drill is part of release acceptance; clarification log with the
  dates raised and answered; item master draft 5 Jan for approval by 12 Jan), §1.2 (document dates unchanged), Q3
  (10 and 17 Jan move only by joint agreement), Q5 (the basic I&E and SoFP join the essential reports).
- Slice 1 §0 (milestone files, planner, held-card rules; release cards come only from this §7 through the graph),
  PI3-00R (PO review environment, synthetic data).

**Replaces** `08-delivery-plan.md` §9 and the v2 release candidate of 2026-12-31 (REL-01..04).

**Task disposition:** REL-01..REL-04 are WITHDRAWN (the v2 RC of 2026-12-31 no longer exists; slice 1 removed its
calendar) and replaced by RP17-08 (release candidate and verification) and RP17-09 (go/no-go and go-live).

**This slice owns:** the release scope register and its change control; the staging and production environments and
the deploy path; the backup, recovery and retention policy; integrated testing with the PO; progress and risk
reporting; the readiness review; the 3.0 release candidate; the go/no-go; hypercare.

**Does not own:** the PO review environment (PI3-00R, slice 1); migration runs, approvals and the per-org cutover
(slice 16); the automated suites (slice 16 §4.7 and each slice's E2E card); card scheduling (the planner of slice 1
§0 from the DAG and the milestone files).

**Amendments to agreed slices** (S17-R1-4: every Priority 02 and Priority 03 register has an applying card bound to
its input):

| Slice | Change | Card |
|---|---|---|
| 4 (rev 7) | New card CB4-11: reconcile the Priority 02 Cheque Fields register into the received and issued cheque validation | CB4-11 |
| 11 (rev 8) | New card MB11-16: reconcile the Priority 02 Meter Serial Rules into the serial validation of §4.1 | MB11-16 |
| 13 (rev 5) | New card SR13-13: reconcile the Priority 02 Service Request Categories into `issue_category` and its eligibility (closes O2) | SR13-13 |

Register to card map (bound in `sw3-card-milestones.csv`): Priority 02 Role & Permission, Settings, Security / Password
/ OTP / Session, Numbering & Status → PI3-14; Supplier Fields → SU7-10; Cheque Fields → CB4-11; Meter Serial Rules →
MB11-16; Service Request Categories → SR13-13. Priority 03 SMS templates → PI3-15, NT14-11; Bill & Receipt layouts,
Thermal specifications, Essential Report Register → OP15-11. The COA Master → L3-12, the AE Master → L3-14.

**Release milestones** (S17-R2-1): `3.0` is bound by RP17-09 and, by default, every 3.0 card; `3.1-P1` by RP17-10.
`3.1-P2` (full Non-Water Supply, Loan Management, Fixed Assets, the Agent Mobile App; PO2 A3) has **no card in this
graph on purpose**: none of the 3.0 slices specifies that work, and its cards come with the 3.1 Phase 2 specs. It is
recorded as exempt in `docs/release/scope-register.csv` (`3.1-P2, EXEMPT, specified in the 3.1 Phase 2 specs`), and
no 3.0 card may carry release `3.1-P2`.

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-149 | **The 3.0 scope is PO2 A3 and A4, mapped to cards.** The release scope register maps every A3 item to its slices and cards; a card can leave 3.0 only through a recorded joint decision (change control), never because it is late, and never for core daily operations, posting integrity or mandatory validations. | PO2 A3; PO3 §1.1 |
| D-S3-150 | **Three environments with separate data.** The PO review environment keeps synthetic data (PI3-00R); staging holds the migrated data for integrated testing and rehearsals, with production-grade access control; production holds live data from go-live. No live or migrated personal data reaches the review environment. | PO3 §1.5; slice 1 PI3-00R |
| D-S3-151 | **One release candidate, verified before go/no-go.** The 3.0 RC is cut from `main` after the freeze; every automated suite runs on the RC tag; the go/no-go needs all gates green, the readiness review actions closed or jointly accepted, and each org's migration approval (slice 16 D-S3-147). | PO3 §1.1, §1.5 |
| D-S3-152 | **Risks are reported when found.** A critical risk (an essential function at risk for 31 Jan, a data integrity defect, a missed client input or a missed migration date) is reported to the PO the same day, without waiting for the three-day report; the report lists the decision needed. | PO3 §1.5 |
| D-S3-158 | **Honest plan; milestones re-dated (2026-12-15).** The planner (`specs/plan.js`, PI3-00) schedules with 12 streams (about twice the v2 capacity of 6), 1 working day per ideal day, from 2026-12-16, weekly sprints W01.. from Mon 2026-12-14, and the v2 holidays (24 and 25 Dec, 1 Jan). The longest prerequisite chain is 65.5 ideal days, so the client dates could not hold. By the user's decision the overrun milestones in `sw3-milestones.csv` move to the planned dates: 3.0 31 Jan → 22 Mar; 3.1-P1 28 Feb → 24 Mar; Item master draft 5 → 15 Jan; Manual opening balance window 2 → 28 Jan; Integrated testing start 11 Jan → 5 Mar; Reconciliation report 10 Jan → 9 Mar; PO sign-off 17 Jan → 10 Mar; Readiness review 24 Jan → 12 Mar. Client input dates and the 1 Jan extract stay. Where a spec's prose states one of the old dates, `sw3-milestones.csv` and this decision apply. An `on_date` card's estimate is its preparation, which finishes before the event date; its dependants start after the event. This is a critical risk (D-S3-152): the user reports the new dates to the PO, and a PO answer that differs is applied to `sw3-milestones.csv` and re-planned. | user decision 2026-12-15 |

## 2. Scope

| Area | In this slice | Not here |
|---|---|---|
| Planning | scope register, change control, milestone bindings of the release events | per-card scheduling (planner) |
| Environments | staging, production, deploy path, monitoring and alerts | the review environment (PI3-00R) |
| Quality | integrated testing with the PO, defect triage, RC verification | automated suites (slice 16, slice E2E cards) |
| Operations | backup, restore drill, retention, go/no-go, hypercare | migration runs and cutover steps (slice 16) |

## 3. Data and records

No application tables. Records are files in the repository, each reviewed like code:

| Record | Content |
|---|---|
| `docs/release/scope-register.csv` | `a3_item, slice, cards, status (IN, DEFERRED-AGREED), decision_ref` |
| `docs/release/change-log.md` | every joint scope or date decision: date, item, decision, PO reference |
| `docs/release/progress/<date>.md` | the three-day report (§4.4) |
| `docs/release/risks.csv` | `id, raised_at, severity, description, decision_needed, owner, status, reported_at` |
| `docs/release/clarifications.csv` | `id, asked_at, question, area, asked_by, answered_at, answer_ref, working_days_open, status (OPEN, ANSWERED, OVERDUE), escalated_at` (S17-R1-2) |
| `docs/release/capacity.md` | the agreed capacity (about twice the normal team capacity) and the parallel streams, the planner's stream count set from them, the accountable owner (the user), and each change (S17-R1-3) |
| `docs/release/backup-policy.md` | the policy of §4.3 with the PO approval reference |
| `docs/release/restore-drill-<date>.md` | the drill evidence (RTO, RPO measured) |
| `docs/release/readiness-review.md` | the 24 Jan pack and its actions |
| `docs/release/rc-verification.md` | every gate of the RC with its result |
| `docs/signoff/go-no-go-3.0.md` | the decision, per org, with the approvals |

## 4. Behaviour

### 4.1 Scope register and change control (D-S3-149)

The register lists each PO2 A3 3.0 item (organization, users and access, membership, customers, zones, addresses,
tariffs, invoices, instalments and recurring invoices, billing, statements, meters and the Meter Reading App,
receipts and cheques, cash and bank, fund transfers, GL and JVs, agency, item master, inventory, MCN, purchasing,
suppliers, payment vouchers, employees, service requests and work orders, migration, essential outputs and reports,
Trial Balance and basic financial reports) with its slices and cards. A proposed deferral names the item, the
reason, the effect on daily operations and the 3.1 phase; it is valid only once the PO agrees in writing and it is
in the change log. The register is checked against the DAG: every 3.0 card is in it, and no DEFERRED item has a card
with release `3.0` in `sw3-card-milestones.csv`.

### 4.2 Environments and deploy (D-S3-150)

- **Staging:** production-like (same versions, RLS on, TLS, backups), restricted to the team and the PO users with
  their own accounts; holds the migration loads of slice 16 from the 1 Jan extract; deployed from `main` on demand
  and nightly; the database is reloaded only through slice 16 (`--mode reload`).
- **Production:** provisioned and hardened before the RC; access by named administrators; the deploy is the RC tag
  only; schema migrations by Flyway at deploy; secrets from the hosting secret store, never in the repository.
- **Monitoring and alerts:** health, error rate, outbox lag, SMS dead and unknown counts (spec 24), bill task
  failures, backup success; alerts to the team on call.
- The hosting choice is the user's (ops), as for PI3-00R.

### 4.3 Backup, recovery and retention (deliverable by 5 Jan)

The policy (PO3 §1.3) proposes: continuous WAL archiving with point-in-time recovery; a daily full backup kept 35
days and a monthly backup kept 7 years (financial records); backups encrypted and copied off the host; a restore
drill on staging before the RC with measured RTO (target 4 h) and RPO (target 15 min); retention of business
records never shortened by deletion (the slices keep history append-only). The PO approves it; the approval
reference is recorded. A successful restore drill (RP17-04) is an RC gate and part of release acceptance (PO4 §1.1).

### 4.4 Progress and risk reporting (D-S3-152)

Every three calendar days from the start of development to go-live, a report with: completed and outstanding cards
by slice, integrated testing progress and open defects by severity, dependencies (client documents of PO3 §1.2,
migration dates), risks and the PO decisions needed. Critical risks are reported the same day (D-S3-152). The latest
report is visible in the review environment (PI3-00R).

**Clarification log** (PO3 §1.4, PO4 §1.1; S17-R1-2): every question to the PO is logged with the date it is raised
and the date it is answered; it is OVERDUE after one
working day without an answer, listed in the next report, and when it blocks a card it is raised as a risk at once.
Each report shows open, overdue and answered questions.

**Capacity** (PO3 §1.1; S17-R1-3): `capacity.md` records the accepted capacity and streams, with the user accountable.
The planner's stream count is set from it. A shortfall (fewer people or streams than recorded, or a plan that no longer
fits a milestone with the recorded capacity) is a critical risk (D-S3-152): reported the same day with its effect on
dates and scope and the decision needed.

### 4.5 Integrated testing with the PO (from 11 Jan)

- On staging with the loaded orgs; continuous from 11 Jan until go-live (PO4 §1.1), the RC included.
- A test plan per A3 item built from the slices' §8 acceptance and the PO's own scenarios; the PO and the team run it.
- Defects (S17-R1-1): **S1** is any defect in an essential function (PO2 A3 core daily operations), accounting or
  data integrity, posting, a mandatory validation or security, **whatever workaround exists**; **S2** a defect in a
  secondary feature that stops it; **S3** a secondary defect with a workaround; **S4** cosmetic. Every S1 is fixed and
  retested before go-live; it can never be accepted, deferred or waived, by risk acceptance or otherwise (PO3 §1.1).
  S2–S4 may be deferred only by a recorded joint decision (change log).
- Fixes reach staging the same day where possible.

### 4.6 Readiness review (24 Jan)

The pack: scope register status, open defects by severity, suites status, migration state per org (approved or
not), carry-over rehearsal results on staging, backup drill evidence, production readiness, open client inputs. The
review records, per affected module, the corrective actions or jointly agreed decisions (PO3 §1.5). Actions have an
owner and a date before the RC. A joint decision may defer only secondary items; an S1 can only be fixed.

### 4.7 Release candidate and go/no-go (D-S3-151)

- **Freeze** on 27 Jan: `main` takes only defect fixes afterwards, S1 first.
- **RC** `v3.0.0-rc1` on 28 Jan; the verification run executes every automated suite on the tag (each slice's E2E,
  slice 16 §4.7 suites) and the deploy to staging; results in `rc-verification.md`. A failed gate means a new RC
  (`rc2`) after the fix, not a waiver.
- **Go/no-go** on 30 Jan with the PO: gates green, **no open S1**, every readiness action closed (a deferral only for
  a secondary item, by recorded joint decision), backup policy approved and
  drill passed, per-org migration approvals. The decision is per org: an org without approval stays on v1 (slice 16
  O3).
- **Go-live** 31 Jan: the RC is deployed to production, then each approved org goes through slice 16 §4.6 (freeze,
  carry-over, live).

### 4.8 Hypercare (February)

Daily review of errors, outbox lag and SMS failures; the first 3.0 billing month and month-end close of January
watched per org; S1 and S2 fixed as hotfix releases `v3.0.n` through the same verification; v1 kept read-only (slice
16 O4).

## 5. Migration rules

None (slice 16).

## 6. Contracts

None. The release records of §3 are files.

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| RP17-01 | Scope register, change log, DAG check (§4.1) | 1.0 | PI3-00 |
| RP17-02 | Staging and production environments, deploy path, monitoring and alerts (§4.2) | 2.5 | PI3-00R |
| RP17-03 | Backup, recovery and retention policy for PO approval (§4.3) | 1.0 | RP17-02 |
| RP17-04 | Restore drill on staging with measured RTO and RPO (§4.3) | 1.0 | RP17-03, MG16-07 |
| RP17-05 | Integrated testing with the PO: plan, runs, defect triage (§4.5) | 4.0 | RP17-02, MG16-07 |
| RP17-06 | Progress and risk reporting template and register (§4.4) | 0.5 | PI3-00R |
| RP17-07 | Readiness review pack and actions (§4.6) | 1.0 | RP17-05, MG16-09 |
| RP17-08 | Release candidate: freeze, tag, verification run (§4.7) | 1.0 | RP17-07, RP17-04, MG16-13, MG16-14, MG16-15, MG16-16, MG16-17 |
| RP17-09 | Go/no-go and go-live with the per-org cutover (§4.7) | 1.0 | RP17-08, MG16-10, MG16-11 |
| RP17-10 | Hypercare for February (§4.8) | 2.0 | RP17-09 |
| RP17-11 | Clarification log and capacity record, with their report sections (§4.4) | 0.5 | RP17-06 |
| RP17-12 | Binding check: every Priority 02 and 03 register and the COA and AE Masters have an applying card with the input bound; every milestone of `sw3-milestones.csv` is bound by a card row or listed as exempt with its reason (only `3.1-P2` today); the planner check fails otherwise (§0) | 0.5 | RP17-01 |

**Total: 16.0 ideal days.** Milestone bindings (`sw3-card-milestones.csv`): RP17-03 delivers the Backup and recovery
policy (by 5 Jan); RP17-05 delivers Integrated testing start (from 11 Jan); RP17-07 delivers the Readiness review
(on 24 Jan); RP17-09 has release `3.0` (by 31 Jan); RP17-10 has release `3.1-P1`.

## 8. Acceptance

1. **Scope:** every PO2 A3 3.0 item maps to cards; a DEFERRED item has a change-log entry with the PO reference; the
   DAG check fails when a 3.0 card is missing from the register.
2. **Data separation:** the review environment holds no migrated or live personal data; staging and production
   access is by named accounts only.
3. **Backup:** the policy is approved and the drill restores staging to a point in time within the targets.
4. **Reporting:** a report exists for every third day from the start to go-live; each critical risk has
   `reported_at` on the day it was raised.
5. **RC:** every suite passes on the RC tag; `rc-verification.md` lists each with its result.
6. **Go/no-go:** the record names each org's decision and approval; no unapproved org is set LIVE; with one open S1
   the decision is no-go, whatever its workaround.
7. **Clarifications:** a question unanswered after one working day shows as OVERDUE in the next report.
8. **Capacity:** a recorded shortfall appears in `risks.csv` as critical with `reported_at` on the same day.
9. **Registers:** removing the input binding of CB4-11 makes the binding check fail; so does a new milestone with no
   card row and no exemption.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | Hosting for staging and production | the user's choice (ops), as for PI3-00R |
| O2 | Backup targets (RTO, RPO, retention) | 4 h, 15 min, 35 days daily and 7 years monthly; final with the PO approval |
| O3 | Go-live on Sunday 31 Jan | production deploy on 30 Jan evening after the go/no-go; org cutovers on 31 Jan |
| O4 | Hypercare length | February (to the 3.1 Phase 1 release on 28 Feb) |
