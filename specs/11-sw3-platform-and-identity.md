# 11 — Softwater 3.0: Platform and Identity (replaces the identity half of spec 01)

Status: DRAFT rev 25 (2026-12-15; rev 25 PI3-02 gains PI3-00R, review seed files `docker/review/seed/NN-<module>.sql`, fifth initializer `CUSTOMER_REFERENCE`; rev 24 PI-05 gains TF-1 (FakePrincipalLoader), PI-02 and PI-03 amendments spelled out; rev 23 TF-1 gains PI3-01, the 3.0 fakes in `sw3-fakes.csv`; rev 22 ticket document link in every status, tested for CANCELLED (PO4-R2-1) and the early-setup division (PO4-R1-1..3 fixes); rev 21 the PO round 4 answers, `sw3-requirements/po-responses-round4.md`; rev 18 adds the agency slice hooks, spec 22; rev 19 the notification hooks, spec 24, with
the round 1 gateway change; rev 20 the output contracts, spec 25), after review rounds 1–15 and the PO round 3 answers (`sw3-requirements/po-responses-round3-impact.md`) (`sw3-requirements/review-loop/`). Slice 1 of the 3.0 spec
rewrite.
Release target: 3.0 go-live **2027-01-31** (full client scope, user decision 2026-12-14 "Option C").

## 0. How this file relates to the rest of `specs/`

**Source of requirements:**
- The client's Softwater 3.0 requirement set (`sw3-requirements/compact/`: FR-01, FR-02, FR-04, FR-27, ANN-01,
  ANN-04, ANN-05).
- The Product Owner answers: round 1 (`po-responses.md`, cited "PO1 …") and round 2 (`po-responses-round2.md`, cited
  "PO2 …"); round 4 (`po-responses-round4.md`, "PO4 …"): Q3 (missed extract), Q8 (tariffs per org), Q11 (ticket
  cancellation and supporting documents), Q12 (unsynced readings warn).
- Where the client's 3.0 rules differ from v1 behaviour, **the client's rule wins**. v1 is a data source for migration
  only, not a behaviour reference for these areas.

**Task disposition.** Every existing task card's disposition (KEEP, AMEND, WITHDRAWN, HELD), with its replacement, is
in `specs/sw3-task-disposition.csv`.
- `task-dag.csv` is regenerated from the specs only after every 3.0 slice is written.
- Until then the orchestrator stays stopped, and no Jira task is closed or created.

**Kept from spec 01 unchanged:** §2.2 shared kernel, §3.0/§3.1 platform Flyway, §4.1–§4.3 as amended below,
§4.5–§4.15, and the cards T0-SPIKE-A..E, PI-01, PI-06, PI-07, PI-08, PI-18 and PI-19.

**Amended (brief rewritten to this file before dispatch):**

| Card | Change |
|---|---|
| PI-02, PI-03 | Gain prerequisite PI3-01. PI-02 seeds `platform.permission` with the 163 names of §6 item 1 in place of the 65 v1 names; PI-03 maps `Nic` and `MobileNumber` and pins the 3.0 `Permission` and `ErrorCode` lists (rev 24) |
| PI-04 | Tenancy policies of §4.3 |
| PI-05 | Softwater JWT validation of §4.1, with no Firebase at any stage; gains prerequisite TF-1, whose `FakePrincipalLoader` its tests use (rev 24) |
| TF-1 | Fakes of §6; gains prerequisite PI3-01, which creates the §6 contracts (rev 23) |

**Replaced:** spec 01 §2.3, the identity rows of §2.4, §3.2, §4.4 and §5; cards PI-09..PI-13, PI-15..PI-17 and
PI-20.

**Held:** PI-14 (bill print configuration), until the client's layouts arrive (PO2 G Priority 03).

**Owned by later slices:**

| Item | Owner |
|---|---|
| Address, zones, location lists | slice 2 (`12-sw3-customer-master.md`) |
| Complaint reference data | service request slice |
| Chart of accounts and account masters | slice 3 (`13-sw3-ledger-foundation.md`) and the cash & bank slice |

**Cut-over order** (finding 11). PI-02..PI-05 have not started (only PI-01 is in review), so the 3.0 contracts land
first. Firebase and v1 role types are never built.
1. PI-01.
2. PI3-01: contracts and fakes.
3. PI-02 and PI-03.
4. PI-04 and PI-05, as amended. What they build is below.
5. PI3-02 onwards.

| Card | Builds | Leaves to later cards |
|---|---|---|
| amended PI-04 | `TenantContext` with org, org-set and platform scopes; the split-policy `enable_tenant_rls`; the transaction-local context setter | the request scope filter, built in PI3-04 |
| amended PI-05 | JWT validation (EdDSA, current and previous key) and the `PrincipalLoader` port, tested with `FakePrincipalLoader` | the real loader and the login endpoints, built in PI3-03 |

PI3-04 implements `OrgResolver` (replacing withdrawn PI-10). It reads `identity.org` and `admin_unit` in platform
scope from the PI3-02 schema, so it does not wait for PI3-05.

**Dispatch rule** (findings 3, R3-1, R4-1, R5-1, R5-2, R6-1, R6-2, R7-1, R7-2). No card is dispatched until all of
these hold:
1. **Every 3.0 slice is written.** `specs/sw3-slices.csv` lists the planned slices with a status, and every row is
   `WRITTEN`. Each slice, including the release plan, is a spec file with a §7 task table.
2. **The user has approved release,** recorded in `specs/sw3-dispatch-approval.md` with the slice list and commit.
3. **PI3-00 is merged** and its checks below pass.
4. **The PO review environment is live** (PI3-00R below), so the PO has access from the beginning of development
   (PO3 §1.5).

**PI3-00 bootstrap.** PI3-00 and PI3-00R are **not** dispatched by the orchestrator, which stays stopped. The lead
developer builds each by hand, in a normal signed pull request that the user reviews and merges.

**PI3-00R: PO review environment** (PO3 §1.5; analysis rows 9 and P3-6, P4-6). The PO must be able to review, test
and verify progress independently, from the start, without affecting live operations.
- **Environment:** separate from v1 and from any future production, with synthetic data only (seeded demo orgs, users
  and customers). Hosting is chosen by the user (ops).
- **Updates:** every merge to `main` is deployed automatically from the development pipeline.
- **First usable access is part of this bootstrap, not PI3-03** (analysis P4-6). PI3-00R provisions an
  identity-aware gateway in front of the whole environment, with **seeded PO user accounts**; the PO logs in with one
  and from the first day reaches everything deployed: the API with its interactive documentation, callable against the
  seeded test data, the build version, the latest progress report and plan. Each later merge appears behind the same
  login. Once PI3-03 is merged, the same seeded PO users also exist as application users and log in to the apps.
- **Graph status:** PI3-00 and PI3-00R are ordinary cards of the executable graph (brief, plan row, Jira status), so
  their dependants can name them. They are built by hand and must be Done before dispatch; `ready.js` never offers
  them, because it refuses to run until both are Done.
- **Database:** disposable. A deploy that contains a baseline rewrite (PI3-02, C2-02, L3-02) drops and recreates the
  schemas and reseeds the test data. The PO is told in advance through the progress report. Other deploys run normal
  forward migrations.
- **Acceptance:** the PO logs in with a seeded account and calls a seeded-data endpoint before the first dispatch,
  and again after each of the three rewrites (PI3-02, C2-02, L3-02), each of which is accepted only once the reset and
  reseed have run and that login works.

**The release plan slice** (the last written slice) must also cover the delivery controls of PO3 §1, each with an
owner and acceptance (analysis rows 8, 10, 11, 13 and P4-2, P4-7):
- **Capacity and parallel streams** (PO3 §1.1, accepted by the PO): the added capacity (about twice the normal team
  capacity) and the parallel work streams are release-plan inputs, with the user accountable. The planner's stream
  count is set from them, and a shortfall is reported as a critical risk.
- **Go-live threshold:** core daily operations, accounting integrity and mandatory validations; no "incomplete,
  unreliable or insufficiently tested essential functions". Any change to the date or essential scope is jointly
  reviewed before go-live. Secondary features may be deferred by joint agreement.
- **Progress report** at least every 3 calendar days (done, outstanding, testing, dependencies, risks, PO decisions
  needed). It is generated from `jira-status.json`, the plan and the review logs. The development team is accountable,
  with the user as the named owner. Critical risks are reported immediately.
- **Clarification log:** each PO question with the dates asked and answered, against the one-working-day commitment.
- **Backup and recovery:** the policy proposal by 5 Jan; after PO approval, the approved controls are adopted and a
  restore drill passes as 3.0 release acceptance (not the old March drill, HG-6).
- **Integrated testing** from 11 Jan (`start_by`) through go-live, and the **readiness review** on 24 Jan (affected
  modules, corrective actions or joint decisions).
- **The 17 essential reports** of PO3 R5, each mapped to an owning card.
- **The staged migration reconciliation** of analysis row 13: imports after the 1 Jan extract, an org entry window for
  manual balances, Opening Stock after the item master approval, 10 and 17 Jan unchanged (slice 3 §5).
- **Required milestone bindings** (analysis row 8; R15-5). The owning slices add these rows to
  `sw3-card-milestones.csv` with their specs, and a slice is not `WRITTEN` until it has:

  | Milestone | Bound as | By |
  |---|---|---|
  | Item master draft (`on_date` 5 Jan) | deliverable of the event card; its preparing card as prerequisite | inventory slice |
  | Item master approval (`available_from` 12 Jan) | needs of the Opening Stock card **and** the goods-invoicing card | inventory and invoice slices |
  | Priority 02 registers | needs of each reconciliation card (PI3-14 here; one per later slice that applies a register) | each slice |
  | Priority 03 documents | needs of the reconciliation and layout cards: PI3-15, and PI-14 (bill print layout, a real layout dependency) or its replacement | slice 1, outputs slice |
  | Backup and recovery policy (`finish_by` 5 Jan) | deliverable | release plan |
  | Manual opening balance window (`finish_by` 8 Jan) | deliverable of the window card; L3-09 as prerequisite | migration slice |
  | Extract, Reconciliation report, PO sign-off | as before | migration slice |
  | Integrated testing start (`start_by` 11 Jan) | the integrated-testing cards | release plan |
  | Readiness review (`on_date` 24 Jan) | deliverable of the review event; its preparing cards as prerequisites | release plan |

**Held cards are re-specified, never rewired** (findings R5-2, R6-1, R7-1):
- **Owner.** Every HELD row in `sw3-task-disposition.csv` names its owning slice as a `slice` key of `sw3-slices.csv`.
  - Wildcard rows are split per owner.
  - A card held only **transitively** (for example TM-02 through BILL-08) is owned by the slice of its own prefix:

    | Prefix | Owning slice |
    |---|---|
    | TM | migration |
    | BILL | meter and billing |
    | INV | inventory |
    | NOT | notifications |
    | REL | release plan |

  **Frozen baseline** (finding R10-3). `specs/sw3-held-baseline.csv` (`card, held, owning_slice`) lists every card
  held on 2026-12-14, directly or transitively: 63 cards. It was generated once, and it is never regenerated. Its
  sources (finding R11-3):
  - 59 cards from today's effective graph (`task-dag.csv`, 127 cards) and the disposition: the explicit and wildcard
    holds, plus TM-02, the only transitive hold (via BILL-08);
  - REL-01..04, which are not in the DAG files (`plan.js` injected them) and are HELD in the disposition. The order in which
  slices are written therefore cannot remove a card from it.
- **What the owning slice does.** For every held card it owns, the slice's spec decides either:
  - **re-adopt:** the card keeps its id, gets a rewritten brief (prerequisites, preconditions, test instructions) and
    appears in the slice's §7 table; or
  - **replace:** new cards with new ids, and the old card becomes WITHDRAWN with `replaced_by` set to them.
- **Recording the decision** (findings R8-1, R9-1). The decisions are part of **writing** the slice, before any
  dispatch. The commit that adds the slice spec also adds to `sw3-task-disposition.csv` one **per-id** row for each
  card the slice owns, held directly or transitively. A slice is not `WRITTEN` in `sw3-slices.csv` until it has done
  so. A per-id row overrides a wildcard row such as `BILL-*`:
  - re-adopted → `KEEP` (or `AMEND`), with `replaced_by` empty and the note naming the slice spec;
  - replaced → `WITHDRAWN`, with `replaced_by` = the new card ids.

  PI3-00 derives every card's final status from these rows alone. The DAG, briefs, plan and Jira list all use that
  one result. The gate checks the **baseline**, not the current registry. Every baseline card must have a per-id row
  with `KEEP`, `AMEND` or `WITHDRAWN`, and every `KEEP` or `AMEND` card must appear in its owning slice's §7 table.
  A missing outcome or table entry fails the gate.
- **Edges of a re-adopted card** come only from its slice's §7 table. They replace its step-1 edges, so the
  retained-edge check does not apply to it. Its brief is regenerated from them.
- **No other route back.** A held card is never released by rewriting its old edges, so no stale prerequisite or
  brief text can survive.
- **Until its owner is written,** a held card is outside the executable graph, together with everything that depends
  on it.

**What the rewritten `task-dag.js` does:**

| Step | Action |
|---|---|
| 1. Start from the current effective graph | Apply today's `task-dag.js` rules to `task-dag.base.csv`, exactly as now. This keeps every existing edge and fake-owner rule, for example PI-02 → T0-SPIKE-C/D. |
| 2. Apply the disposition | **WITHDRAWN** cards leave the graph. Each edge to one is replaced by the concrete card ids in its `replaced_by`; a `replaced_by` naming only a slice is allowed only when every dependant is held. **AMEND** cards get the extra prerequisites their 3.0 spec names (for example PI-02..PI-05 → PI3-01). **HELD** cards, and every card that depends on one, leave the executable graph. |
| 3. Add the 3.0 cards | Parsed from §7 of each slice spec file in `sw3-slices.csv`, with re-adopted cards taking their new prerequisites from there. |
| 4. Write the outputs | `task-dag.csv` (header unchanged), `task-dag.hash` (input hash) and `fakes.csv`. |

**Checks on the executable graph:**
- no prerequisite names a WITHDRAWN or HELD card;
- every id is known and there are no cycles;
- no retained card lost an edge it had in step 1, unless that edge was replaced in step 2;
- every fake owner exists, with CUST-2's fakes owned by C2-01;
- every HELD row names a slice key, and every transitively held card has its own row.

**Tooling cutover** (findings R6-2, R7-2). PI3-00 changes every reader of the graph, so a valid DAG is also a usable
one:

| Reader | Change |
|---|---|
| `specs/plan.js` calendar (findings R8-5, R9-4, R10-4, R10-6) | The v2 calendar constants `freeze` (2026-12-29), `rc` (2026-12-31) and `tier2Start` (2027-01-04), and the tier-1/tier-2 phase rules built on them, are **removed**. The planner reads `specs/sw3-milestones.csv` (`milestone, date, kind, rule`) and `specs/sw3-card-milestones.csv` (`card, release, needs, deliverable`). Release keys are `3.0`, `3.1-P1` and `3.1-P2` in both files. For each executable card: <br>• **release** is its row's value, otherwise `3.0`. This covers inherited cards such as T0-SPIKE-C and LG-1, and a slice with work in several phases gives a row per card. <br>• **needs** (rule `available_from`): the card cannot start before the latest of those dates. <br>• **deliverable** with rule `finish_by`: the card must finish by that date. With rule `on_date` (the Extract, PO2 B6): the card is the **execution** of the deliverable, an **operational event** rather than development work (finding R11-1). The planner places it on that calendar date even when it is not a working day (1 January is a holiday), and it uses no stream capacity. Its prerequisites, such as the extract tooling card, must finish by the last working day before it (31 December), or the planner fails. <br>**Coverage:** every milestone of kind `deliverable` **or `event`** must be bound to at least one executable card. The migration slice binds Extract, Reconciliation report and PO sign-off. <br>**Other date rules** (PO3, analysis P3-5): `start_by` (integrated testing from 11 Jan): bound cards are scheduled to start on that date, their prerequisites must finish before it, and `ready.js` offers them from it. A `start_by` card may not have a `needs` date later than its start (the 11 Jan start waits on no register; the planner fails otherwise). **Missed start:** the start is recorded in `sw3-actuals.csv` like an exact-date event; if no row exists by the end of the start date (Asia/Colombo), `ready.js` prints a missed-start line for escalation to the PO, and the planner fails if go-live is no longer achievable. The 5 Jan item master draft and the 24 Jan readiness review are `on_date` events, with the same dispatcher date gate and actuals evidence as the extract. Client registers (`available_from`) bind only the cards that **reconcile** them, never provisional work, which proceeds on the approved FRs and annexures (PO3 §1.2). The exceptions are real input dependencies: the bill print layouts (PI-14) and the item master approval (Opening Stock, goods invoicing). <br>The planner **exits non-zero**, listing the cards, on any overrun, early execution or unbound deliverable. The one exception is a successful late extract, which is met late (see the next row; finding R14-1); the exception applies to no other event, and a missed event is escalated at once. Each slice adds its rows with its spec (slices 1–3: L3-12 needs the COA and AE Masters). |
| Exact-date execution (finding R11-2) | `ready.js` never offers an `on_date` card before its date. The run itself enforces the date as well: the extract command (migration slice) refuses to start before 2027-01-01 00:00 Asia/Colombo. <br>**Actuals** (finding R12-1). `specs/sw3-actuals.csv` (`milestone, actual_at, evidence`) is the one shared record of when an exact-date event really happened. `actual_at` is an ISO-8601 timestamp with offset (for example `2027-01-01T06:30:00+05:30`); the planner and the dispatcher both convert it to the Asia/Colombo calendar date before comparing it with a milestone (finding R13-2). Only a **successful** run adds a row: `actual_at` is its completion time, and `evidence` is the run's output file and checksum. Failed attempts are logged by the command but never recorded here. **Escalation in the runbook** (PO3 §1.1, analysis row 10): the extract runbook requires the operator to report a failed or missed attempt to the PO **at once**, with the effect on 10 and 17 January, without waiting for a later success. The row is committed by the operator, and the file is an input to `task-dag.hash`, the planner and `ready.js`. <br>• No row: the planner uses the milestone date. Dependants of the extract are not offered anyway, because the extract card is not Done. <br>• With a row: the planner uses `actual_at` as the extract's finish and re-plans its dependants from it. <br>**Missed window** (finding R13-1). If the extract has not succeeded on 1 January, it is retried at the earliest opportunity, never before 1 January, and always with the approved 31 December data cut-off. A late success is recorded in the actuals file like any other. The planner then: <br>• treats the extract milestone as **met late**, not as an overrun: it does not fail on the extract's own date; <br>• writes a compliance line (`Extract: planned 2027-01-01, actual <date>, late by N days`) in its report, which `ready.js` prints and the user forwards to the PO; <br>• fails only if the 10 January Reconciliation report or the 17 January PO sign-off is no longer achievable. Those two remain the compliance dates. <br>When the re-plan fails, the planner still prints the compliance line next to the deadline it misses, on standard error and never in `jira/plan.csv` (finding R14-2). <br>The late extract by itself therefore does not block dispatch, since blocking would only put the later dates at greater risk. PO4 Q3 confirms this fallback (O8 closed): the cut-off stays 31 December whatever the extract date, and 10 and 17 January move only by joint review and agreement with the PO. Dependants of the extract are offered only after the plan built with the actuals row is committed and passes the freshness check. |
| Plan freshness (finding R10-5) | `ready.js` does not trust a stored plan. Before offering any card it **runs the planner** into a temporary file from the current DAG, both milestone files, `sw3-actuals.csv` and the disposition. It refuses to run unless the result is byte-identical to `jira/plan.csv`, or if the planner fails. A moved COA date therefore stops dispatch until the plan is regenerated and committed. |
| `specs/plan.js` | `epicOf` maps the PI3-, C2- and L3- prefixes to their epics. The synthetic v2 RC path is **removed**: the REL-01..04 injection (lines 93–96), their fixed scheduling and fit checks (lines 250–257), and every decision-schedule lookup of a card that is not in the executable graph (lines 345–381, for example LG-2 and PI-20). Decision gates are re-pointed to their 3.0 cards. Release cards come only from the release plan slice's §7 table, through the same graph. `plan.js` fails loudly on any id not in the executable graph. |
| Briefs (`jira/tasks/*.md`) | Regenerated for every card in the executable graph, with `depends_on` **equal to** the DAG edges. Briefs of WITHDRAWN and HELD cards move to `jira/tasks/inactive/`. |
| `jira/plan.csv` | Regenerated by `plan.js` from the new DAG. The check is that no HELD or WITHDRAWN id appears in it. |
| Jira | Issues for new cards, and the closing of withdrawn ones, are prepared as a list for the user, who applies them (Jira changes stay with the user). |
| `tools/agents/ready.js` | Prerequisites come from the **DAG edges only** (an exact-date card also needs its date gate above, on the Asia/Colombo boundary; finding R12-2), and it refuses a card whose brief `depends_on` differs from the DAG. It never offers a card absent from the executable graph. It refuses to run unless conditions 1–4 above hold, PI3-00 and PI3-00R are Done, `task-dag.hash` matches the current inputs, and every executable card has a brief, a plan row and a Jira status. |

**Precondition for the baseline rewrite** (finding 59, PO3 §1.5). No **persistent** environment has run any Flyway
migration of the identity, customers or ledger schemas: PI-01 is unmerged, and the only shared environment before
go-live is the PO review environment (PI3-00R), whose database is disposable. PI3-02, C2-02 and L3-02 each:
- confirm that no `flyway_schema_history` for their schema exists in any environment **other than** the review
  environment;
- reset and reseed the review environment's database on deploy (PI3-00R).

**Authority order (unchanged):** `00-ARCHITECTURE.md` > `06-contracts.md` + `contracts/` > `00-DECISIONS.md` >
this file. §6 lists the contract and decision changes. They are made in PI3-01 before any other card.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-01 | **Firebase Authentication is not used.** Softwater issues and validates its own tokens. Login = mobile + password. OTP by SMS only for sign-up (activation) and forgotten password. Supersedes D-PI-04. | PO1 RC-02/Q30, FR-02-083..095 |
| D-S3-02 | Access token = signed JWT, 10 minutes. Refresh token = opaque value in a **session family** with rotation and reuse detection. **Revocation is checked on every request** against the database, never from a cache. | FR-02-102, -106, -117, -120 |
| D-S3-03 | **Seven fixed roles, one per account:** `SYSTEM_ADMINISTRATOR`, `SUPERVISOR`, `OBSERVER`, `OPERATOR`, `METER_READER`, `MONITOR`, `AGENT`. Roles are not user-definable, and a user cannot switch roles. The System Administrator may change an eligible account's role and assignments, with history (§4.5). | FR-02-011..060, -131..135, PO1 RC-02 |
| D-S3-04 | Permissions are a code-defined catalogue. The role → permission matrix is fixed seed data until the client's register arrives (PO2 G Priority 02). | ANN-04 |
| D-S3-05 | **Administrative hierarchy:** Project → Province → District → Division → Organization. SUPERVISOR and OBSERVER are scoped to one node. | FR-01-003..005, FR-02-021..030 |
| D-S3-06 | Organization code = the client's numeric Organization ID (`400101`..`400999`, keep 400101–400117, new from 400118, hard cap). The UUID primary key stays (D-012). | FR-01-017..022, PO1 RC-07 |
| D-S3-07 | One numbering service. Standard `PREFIX-0000125` (exactly 7 digits); monthly `YYYYMM-PREFIX-01` (at least 2 digits, by document date). Allocated inside the business transaction, so there are no gaps. Exhaustion is an error, never a wider number. | FR-04-039..055, ANN-05, PO1 RC-06/Q10, PO2 F2/F3 |
| D-S3-08 | Password confirmation = a one-time token bound to user + action, consumed atomically inside the protected operation's transaction. | FR-04-106..109, ANN-04 §60 |
| D-S3-09 | Settings are typed definitions with per-definition read and write authority, two levels (global, organization), and full change history. | FR-04-005..027, ANN-04 §56–58, PO2 F4 |
| D-S3-10 | Support tickets (FR-27) are built in this slice. | FR-27-087..115 |
| D-S3-11 | **SMS uses the current provider** (the one v1 uses, `$V1_REPO/src/org-service/src/sms-sender`), through the platform port `SmsGateway`. This slice builds the provider adapter for OTP and welcome messages. Template administration in EN/SI/TA belongs to the notifications slice. Until then OTP and welcome texts are fixed seeded templates in the three languages. | PO1 §31 |
| D-S3-12 | The **NIC value type `Nic` is owned by this slice** (normative for FR-02, FR-03 and FR-05). It keeps `normalized` (as entered, spaces and hyphens removed, letter upper-cased) and `canonical` (12-digit). Old ↔ new comparison uses `canonical`. An old NIC is never derived from a new one. | FR-05-062..094, FR-02-061..071 |
| D-S3-13 | **Organization creation requires every mandatory initializer** (§4.2). A missing initializer refuses creation outside the `test` profile. | FR-01-035..041 |
| D-S3-14 | **One account-eligibility predicate** is used by sign-up, login, refresh and every request (§4.1). | FR-02-084..090, finding N1 |
| D-S3-157 | **Support ticket documents stay outside Softwater** (PO4 Q11B). Each ticket shows an Upload Supporting Documents link to the company-controlled Google Form, pre-filled with the org and ticket number; files are kept in the company's Google Drive, organised by org and ticket. Softwater stores only the validated reference, never the files, and users never get folder access. Supersedes the five-attachment proposal. | PO4 Q11 |

## 2. Scope

**In scope:**
- Administrative hierarchy; organizations and their lifecycle; authorized officer; notification contacts;
  organization initialization.
- Users, roles, scopes and assignments.
- Authentication: sign-up, OTP, login, refresh, logout, forgotten password, change password; sessions.
- Password confirmation; global and organization settings.
- Document numbering; SMS provider adapter (OTP and welcome).
- Support tickets.
- Migration mapping for organizations and users.

**Out of scope:** the "owned by later slices" list in §0, and the Agent Mobile App (PO2 A3: 3.1 Phase 2).

## 3. Data model

**Precondition:** §0. **Files:**
- `schema/identity/V1__identity_baseline.sql` is replaced.
- `V2__identity_seed_reference.sql`, `V3__identity_bill_print_fields.sql` and `V4__identity_account_masters.sql`
  (including the SQL function `identity.next_account_code`) are deleted.
- New files: `V2__identity_role_permissions.sql` (seed), `V3__identity_settings_seed.sql` (seed), and
  `schema/platform/V5__platform_document_numbering.sql`.
- PI3-02 runs `tools/validate-schema.sh` on the result.

**Columns:**
- Every tenant table carries `org_id`, child tables included (finding 12/48). Parent-owned rows copy the parent's
  `org_id`, enforced by a composite foreign key (`org_id`, `parent_id`) → parent (`org_id`, `id`).
- Cross-schema references are plain `uuid` columns without a foreign key (existing rule, spec 03 §1.2). The service
  layer validates them through the owning module's query API (finding 26).

### 3.1 Identity tables

| Table | Key columns and rules |
|---|---|
| `admin_unit` | `id`, `level` (`PROJECT`, `PROVINCE`, `DISTRICT`, `DIVISION`), `name`, `parent_id` (exactly one level up; null only for the single PROJECT row), `active`. **Global:** readable by every authenticated principal; written only in platform scope. |
| `org` | `id` uuid, `code char(6)` unique, `division_id`, `status` (`ACTIVE`, `INACTIVE`), names and addresses EN (mandatory) / SI / TA, `postal_code`, `registration_no`, `email`, `mobile`, `telephone`, `certificate_file_id`, `logo_file_id`, `default_sms_language` (`EN`, `SI`, `TA`; default EN), `created_*`, `updated_*`. |
| `org_code_counter` | Single row; `next_code` starts at 400118. Locked `for update`. Above 400999 → `ORG_CODE_EXHAUSTED`. |
| `org_division_history` | `org_id`, from/to division, `changed_by`, `changed_at`, `reason`. |
| `org_authorized_officer` | One per org. `designation` (7 values, FR-01-024), `name`, `surname`, `mobile`. |
| `org_authorized_officer_restricted` | One per org: `nic`, `nic_photo_file_id`, `stamp_file_id`, `signature_file_id`. Readable only in platform scope (SYSTEM_ADMINISTRATOR). Separate table so that no general query or audit join can expose it (finding 29). |
| `org_notification_contact` | Max 5 per org (service check + trigger). `name`, `mobile`, `topics` set of `LOW_STOCK`, `BANK_MOVEMENT`, `BILL_GENERATION_DONE`, `AGENCY_TOP_UP`. |
| `app_user` | `id`, `mobile` unique (E.164, the username), `mobile2`, `name`, `surname`, `address`, `nic_normalized`, `nic_canonical`, `designation`, `role`, `status` (`ACTIVE`, `INACTIVE`, `SUSPENDED`), `org_id` (OPERATOR, METER_READER, MONITOR, AGENT), `admin_unit_id` (SUPERVISOR, OBSERVER), `agency_id` (AGENT), `sms_language` (default: org's, else EN), `photo_file_id`, `activated_at`, `legacy_v1_id`. Check constraints per §4.4. |
| `user_role_history` | `user_id`, from/to role, scope and assignments, `reason`, `changed_by`, `changed_at`. |
| `user_zone_assignment` | `org_id`, `user_id`, `billing_zone_id` (uuid; validated through slice 2 `ZoneQuery`). |
| `user_status_history` | `user_id`, `from`, `to`, `reason` (mandatory except on creation), `changed_by`, `changed_at`. |
| `user_credential` | `user_id` PK, `password_hash` (BCrypt 12, PROVISIONAL), `password_changed_at`, `failed_attempts`, `locked_until`. |
| `otp_challenge` | `id`, `mobile`, `purpose` (`SIGN_UP`, `PASSWORD_RESET`), `code_hash`, `expires_at`, `attempts`, `state` (`ACTIVE`, `CONSUMED`, `SUPERSEDED`, `EXHAUSTED`, `EXPIRED`). Partial unique index: one `ACTIVE` per (`mobile`, `purpose`). |
| `user_session` | `id` (= `sid`), `user_id`, `role` (snapshot at login; finding R3-9), `app`, `current_refresh_hash`, `created_at`, `last_used_at`, `idle_expires_at`, `absolute_expires_at`, `revoked_at`, `revoke_reason`, `device_label`. |
| `user_session_refresh` | `refresh_hash` PK, `session_id`, `issued_at`, `rotated_at`. Every refresh token ever issued, so that reuse identifies its session (finding 14). |
| `password_confirmation` | `token_hash` PK, `user_id`, `action`, `expires_at`, `used_at`. |
| `setting_definition` | Global. `key`, `level` (`GLOBAL`, `ORG`), `value_type`, `default_value`, `constraints jsonb`, `read_authority`, `write_authority` (`SYSTEM_ADMINISTRATOR`, `ORG_OPERATOR`), `description`. |
| `setting_value` | `level`, `org_id` (null for global), `key`, `value jsonb`, `version`. |
| `setting_change` | Append-only: `level`, `org_id`, `key`, previous/new value, `changed_by`, `changed_at`, `reason`, `ticket_id`. |
| `support_ticket` | `id`, `org_id`, `number`, `subject`, `description`, `status` (`OPEN`, `IN_PROGRESS`, `CLOSED`, `CANCELLED`), `related_sr_id`, `resolution`, `resolved_by`, `cancel_reason`, `cancelled_by`, `opened_by`, `opened_at`, `closed_by`, `closed_at`. |
| `support_ticket_note` | `org_id`, `ticket_id`, `body`, `author`, `created_at`. |
| `support_ticket_document_ref` | (rev 21, D-S3-157) `org_id`, `ticket_id`, `drive_ref` (the Drive folder or file link), `validated_by`, `validated_at`, `note`. Written by the SA after checking that the submitted org and ticket number match the ticket; no file is stored. Replaces `support_ticket_attachment`. |
| `support_ticket_link` | `id`, `org_id`, `ticket_id`, `link_type` (`APPROVAL_REQUEST`, `CORRECTION`), `target_module`, `target_type`, `target_id`, `state`, `state_changed_by`, `state_changed_at`. |
| `support_ticket_status_history` | `org_id`, `ticket_id`, `from`, `to`, `by`, `at`, `reason`. |

The `support_ticket_link` states, for approval requests: `PENDING` → `APPROVED_NOT_PROCESSED` → `PROCESSED`, or
`PENDING` → `DECLINED`. For corrections: `PROCESSED` only.

**Non-tenant tables** (`user_credential`, `otp_challenge`, `user_session`, `user_session_refresh`,
`password_confirmation`):
- They have no `org_id` and no RLS (listed in `rls-exceptions.txt`).
- `softwater_app` can access them only through the `identity.internal.auth` package. This is enforced by ArchUnit rule
  "auth tables only from identity.internal.auth".
- **Pre-tenant operations** (finding 2): login, sign-up, forgotten password, refresh and the per-request
  `PrincipalLoader` read. Each runs its **whole** repository work, including the joins to RLS-protected `app_user` and
  `org`, inside one `TenantContext.runAsPlatform` block.
- These call sites, and only these, are added to the `runAsPlatform` allow-list that ArchUnit checks (PI3-01). The
  classes are `AuthService`, `OtpService`, `RefreshService` and `DbPrincipalLoader`, all in
  `identity.internal.auth`.

### 3.2 Platform numbering tables (`V5__platform_document_numbering.sql`)

| Table | Columns | Access |
|---|---|---|
| `platform.document_sequence` | `org_id` not null, `doc_type`, `next_standard`; PK (`org_id`, `doc_type`) | standard RLS |
| `platform.document_monthly_sequence` | `org_id` not null, `doc_type`, `year_month char(6)`, `next_monthly`; PK (`org_id`, `doc_type`, `year_month`) | standard RLS |
| `platform.national_document_sequence` | `doc_type` PK, `next_standard` | no RLS; written only through `DocumentNumbers` in platform scope; used for `ITM` (finding 1) |

## 4. Behaviour

### 4.1 Authentication (amends PI-05)

**Token validation:**
- The resource server validates Softwater-issued JWTs: EdDSA (Ed25519), with the current and previous public key
  accepted.
- Claims: `sub`, `org` (absent for unit-scoped and SYSTEM_ADMINISTRATOR users), `unit`, `role`, `app`, `sid`, `exp`
  (10 min), `iss=softwater`.

**Account eligibility** (D-S3-14, finding N1). `eligible(user)` holds when:
- the user is `ACTIVE`; and
- by role:

| Role | Scope requirement |
|---|---|
| SYSTEM_ADMINISTRATOR | unscoped (no org, no unit); always eligible when ACTIVE |
| SUPERVISOR, OBSERVER | the `admin_unit` is active |
| OPERATOR, METER_READER, MONITOR, AGENT | the org is ACTIVE |

**Per-request check** (`PrincipalLoader`, finding 13). One indexed query, never cached, joins `user_session` (by
`sid`), `app_user`, the user's `org` and, for unit-scoped roles, the user's `admin_unit` (finding R3-9). It rejects with 401 `UNAUTHENTICATED` when any of these is true:
- the session is revoked or past its idle or absolute expiry;
- `eligible(user)` fails;
- the role in the token, or `user_session.role`, differs from the stored role (the role was changed).

On success it updates `last_used_at` and `idle_expires_at` at most once a minute.

The permission set for a role is static seed data and is cached.

**App matrix:**

| Role | Admin Web | Meter Reading App |
|---|---|---|
| SYSTEM_ADMINISTRATOR | yes | no (PROVISIONAL) |
| SUPERVISOR | yes | no (PROVISIONAL) |
| OBSERVER | yes | no |
| OPERATOR | yes | yes (ANN-01 D-14) |
| METER_READER | no | yes |
| MONITOR | yes | no |
| AGENT | yes (PO2 A2) | no |

Any other combination → 403 `APP_NOT_ALLOWED`.

**Endpoints (`/v1/auth`):**
- **Public:** `signup/start`, `signup/complete`, `login`, `refresh`, `password/forgot`, `password/reset`.
- **Authenticated** (finding 16): `logout`, `password/change`, `confirm-password`.

| Endpoint | Behaviour |
|---|---|
| `POST /signup/start {mobile}` | If the user exists, `eligible(user)` holds and the user is not activated: supersede any ACTIVE challenge for (mobile, SIGN_UP), create a new one, send the OTP. Always 202 with the same body. |
| `POST /signup/complete {mobile, otp, password}` | In one transaction: (1) `update otp_challenge set attempts = attempts + 1 where mobile = ? and purpose = ? and state = 'ACTIVE' and expires_at > now() returning id, code_hash, attempts`; none → `OTP_INVALID`; (2) compare the hash; on mismatch the attempt counts, and at 5 the state becomes EXHAUSTED; (3) on match `update … set state = 'CONSUMED' where id = ? and state = 'ACTIVE'` must affect exactly one row; (4) **re-check** `eligible(user)` and not activated; (5) store the password, set `activated_at` (finding 15). **Transaction boundary** (finding R3-3): steps 1–5 are **one** transaction that **always commits**. It returns an outcome (`OK`, `WRONG_CODE`, `EXHAUSTED`, `INVALID`) rather than throwing. The controller turns a failure outcome into the HTTP error after the commit, so a wrong attempt is durable, and a success commits consume and activation together. |
| `POST /login {mobile, password, app, deviceLabel}` | Checks credentials, lock, status, activation and the app matrix. Creates a session and returns `{accessToken, refreshToken, expiresIn, user}`. After 5 failures the account is locked for 15 min (PROVISIONAL). |
| `POST /refresh {refreshToken}` | Looks up the hash in `user_session_refresh` to find the session and user. If unknown → 401. Then, in one transaction, using the **single order user → session** that status and role changes also use (findings N2, R3-9, R4-2): lock the `app_user` row `for share`, then the session row `for update`. If the session is already revoked → 401 (no reuse handling). **Re-check** that the session is not past its idle or absolute expiry, that `eligible(user)` holds (including the unit for unit-scoped roles), that `user_session.role` equals the stored role, and that the app matrix allows it. Any failure → revoke the session, **commit**, then return 401. **Rotate:** `update user_session set current_refresh_hash = :new where id = :sid and current_refresh_hash = :presented and revoked_at is null`. One row → record the rotation and activity (`rotated_at`, `last_used_at`, new `idle_expires_at`) and issue new tokens. Zero rows (already rotated): if the presented token was rotated less than 10 s ago → 409 `REFRESH_RACE` (concurrent refresh by the same client, nothing revoked); otherwise → **revoke the session** (reuse = theft) and return 401. |
| `POST /logout` | Revokes the current session. |
| `POST /password/forgot`, `POST /password/reset` | Same OTP rules with purpose PASSWORD_RESET; eligibility = ACTIVE and activated. A reset revokes every session of the user. |
| `POST /password/change {currentPassword, newPassword}` | Revokes every other session. |
| `POST /confirm-password {password, action}` | §4.7. |

**OTP (PROVISIONAL until the client's security register, PO2 G Priority 02):**
- 6 digits, 5 min, 5 attempts;
- resend after 60 s, at most 5 per mobile per hour;
- stored as a hash; sent in the user's `sms_language` through `SmsGateway` (D-S3-11);
- **serialised** (finding 15): start, consume and resend for one (mobile, purpose) take
  `pg_advisory_xact_lock(hashtext(mobile || purpose))` first, so two concurrent starts give one ACTIVE challenge and
  the second supersedes the first.

**Passwords (PROVISIONAL):** at least 8 characters, with a letter and a digit, and not equal to the mobile number.

**Sessions (PROVISIONAL):** Admin Web idle 12 h, absolute 7 d; Meter Reading App idle 30 d, absolute 90 d.

### 4.2 Organizations (FR-01)

**Registration** (`POST /v1/orgs`, SYSTEM_ADMINISTRATOR):
- The code is allocated from `org_code_counter`. Migrated orgs bring their code (§4.10).
- `OrgCreated` is published **SYNC**. Listeners run inside `TenantContext.runAs(newOrgId)` in the same transaction.

**Mandatory initializers** (D-S3-13): each implements the `OrgInitializer` SPI and declares a name. Creation runs
them in a fixed order.

| Initializer | Creates | Owner |
|---|---|---|
| `SETTINGS` | org settings defaults (§4.8) | this slice |
| `LEDGER` | copy of the Global Default COA and the accounting periods (slice 3 §4.1, finding N14) | slice 3 |
| `MONETARY_ACCOUNTS` | Main Cash, Petty Cash, Cashier, Cash in Transit, Cheques in Transit (PO1 RC-08) | cash & bank slice |
| `MAIN_WAREHOUSE` | the Main Warehouse | inventory slice |
| `CUSTOMER_REFERENCE` | the org's departments, designations and non-water subcategory (rev 25; spec 12 §3) | customer master slice (C2-02) |

- **Missing initializer:** when one is not present in the application context, creation fails with
  `ORG_INITIALIZERS_MISSING` naming it, in every profile except `test`.
- **Release check:** acceptance check 10 proves all five run (finding 20).

**Changes:**
- **Division reassignment:** writes history; reason required.
- **Deactivation or reactivation:** reason + password confirmation (`ORG_DEACTIVATE`, `ORG_REACTIVATE`); publishes
  `OrgStatusChanged`.
  - An INACTIVE org is hidden from every list and report for every role except SYSTEM_ADMINISTRATOR (PO1 / ANN-01
    D-47).
  - Its users keep their status but fail the per-request check (§4.1) and the scope check (§4.3).

**Authorized officer:**
- The restricted fields (NIC, NIC photo, stamp, signature) live in `org_authorized_officer_restricted`.
- They are returned only to SYSTEM_ADMINISTRATOR, and only by `GET /v1/orgs/{code}/authorized-officer/restricted`.
- Their file ids are served by `FileStorage` only to SYSTEM_ADMINISTRATOR.
- Audit entries for them store `"<restricted>"` in the before and after payload instead of the values, with the field
  names (finding 29).

**Notification contacts:** at most 5.

**Audit:** every change writes `platform.audit_log` (FR-01-069..071).

### 4.3 Tenancy and RLS (amends PI-04)

**Context variables** are set transaction-local (`set_config(…, true)`), so they vanish at commit or rollback:
- `app.org_id` (one org);
- `app.org_set` (comma-separated uuids, read-only requests);
- `app.scope` (`ALL` = platform).

**Policies, split by command** (finding 12):

| Table family | SELECT policy | INSERT / UPDATE / DELETE policy |
|---|---|---|
| Standard tenant tables | `org_id = current_org() or org_id = any(current_org_set()) or is_platform_scope()` | `org_id = current_org() or is_platform_scope()` |
| `identity.org` | `id = current_org() or id = any(current_org_set()) or is_platform_scope()` | platform scope only |
| `identity.app_user` | `org_id = current_org() or org_id = any(current_org_set()) or is_platform_scope()`; unit-scoped and SA users (`org_id` null) are visible only in platform scope | platform scope only |

More tables need their own policies (finding 12):

| Table family | SELECT policy | INSERT / UPDATE / DELETE policy |
|---|---|---|
| Global + org tables (`setting_value`, `setting_change`, ledger `coa_node`, `account_role_binding`) | `org_id is null or` the standard SELECT predicate | `org_id is null` rows: platform scope only; org rows: the standard write predicate |
| `org_authorized_officer_restricted` | platform scope only | platform scope only |
| Global reference tables (`admin_unit`, `setting_definition`, `account_role`, `transaction_type*`; tariffs are per org since rev 21, PO4 Q8) | every authenticated session | platform scope only |
| Agency-restricted (rev 18; spec 22 `agency.subscription_*`) | `is_platform_scope() or agency_id = current_agency()` | same |

**`app.agency_id`** (rev 18): set from the principal for AGENT sessions only (`current_agency()` is null otherwise), so
the agency-restricted family is visible to platform scope and to that agency's Agent, never to other org users.

**Writing in org-set mode is impossible by policy.** The write policy never includes the org-set, and entering
org-set scope clears `app.org_id` and `app.scope`.

`platform.enable_tenant_rls` is changed to create the split policies, plus `platform.enable_global_org_rls` for the
global + org family. Both are part of PI-04, and the exception list in `rls-exceptions.txt` is updated per 06 §6.5.

**Nested scopes** (D-019). `runAs`, `runAsOrgSet` and `runAsPlatform` each:
1. save the current values of **all three** variables;
2. set the new values, clearing the other two;
3. restore all three on exit, normal or exceptional.

**Request scope by role:**

| Role | Scope |
|---|---|
| OPERATOR, METER_READER, MONITOR, AGENT | `app.org_id` = the token's org; the URL `{orgCode}` must equal it |
| SUPERVISOR, on org URLs | For each request the scope filter resolves `{orgCode}` and checks, against current data: the org is ACTIVE, and its division is currently under the user's unit (finding 19). Otherwise 403 `SCOPE_VIOLATION`. Then `app.org_id` = that org, with Operator rights minus the `*_ADMIN` permissions. |
| OBSERVER, and SUPERVISOR on `/v1/units/{unitId}/…` read endpoints | `app.org_set` = active orgs currently under the unit; GET only. |
| SYSTEM_ADMINISTRATOR | Platform scope. Org-specific operations name the org in the URL and run as that org. |

### 4.4 Roles, permissions, scope

**Scope column per role** (check constraint):

| Role | Required columns |
|---|---|
| SYSTEM_ADMINISTRATOR | none |
| SUPERVISOR, OBSERVER | `admin_unit_id` |
| OPERATOR, MONITOR | `org_id` |
| METER_READER | `org_id` + at least 1 zone |
| AGENT | `org_id` + `agency_id` |

**Permission catalogue:** `<AREA>_<READ|WRITE|ADMIN>`. PI3-01 generates the full list into `06-contracts.md` §7 from
the module list.

**Default matrix** (seed; replaced when the client's register arrives):

| Role | Permissions |
|---|---|
| SYSTEM_ADMINISTRATOR | all |
| SUPERVISOR, OPERATOR | all `*_READ` and `*_WRITE` in scope; no `*_ADMIN` |
| OBSERVER, MONITOR | all `*_READ` in scope, **including `SUPPORT_TICKET_READ`** (FR-27-019, finding 18) |
| METER_READER | `METER_READING_READ`, `METER_READING_WRITE`, `CUSTOMER_READ` (zone-limited by the meter slice) |
| AGENT | `AGENCY_PAYMENT_WRITE`, `AGENCY_TOPUP_REQUEST_WRITE`, `AGENCY_WALLET_READ`, `CUSTOMER_LOOKUP_READ` (no NIC); rev 18: `AGENCY_SUBSCRIPTION_READ`, `AGENCY_SUBSCRIPTION_REQUEST_WRITE`, `CUSTOMER_MOBILE_AGENT_WRITE` (spec 22) |

**`*_ADMIN`** = the ANN-04 admin-exclusive list:
- org lifecycle;
- users;
- global settings, global COA, item master, UoM;
- tariffs;
- next account number, bulk registration, premises renumbering;
- the four 3.0 ticket transfers: ownership, premises, tariff, supply type (PO3 R3, slice 2 D-S3-27);
- stock adjustment and write-off approval. **Not** Supplier Return, which is an OPERATOR action with no ticket and no
  SA approval (PO3 R4), reconciled against the Priority 02 Role & Permission register;
- period reopen;
- issue categories;
- agency registration and subscription;
- opening balance and opening stock enable flags;
- connection registration settings;
- notification contacts.

**Effective access** = status ∧ role ∧ scope ∧ org active ∧ assignments ∧ app ∧ permission, checked server-side on
every request (FR-02-136..140).

### 4.5 Users (FR-02)

**Registration and update** (SYSTEM_ADMINISTRATOR): `POST /v1/users`, `PATCH /v1/users/{id}`.
- **Mobile:** unique, else `MOBILE_IN_USE`.
- **NIC duplicate warning:** applies to **create and to any NIC change** (finding 22). If another user has the same
  canonical NIC → 409 `NIC_DUPLICATE_WARNING` listing them. Re-sending with `confirmDuplicateNic=true` proceeds, and
  the confirmation is audited (FR-02-066..071).
- **Welcome SMS:** `UserRegistered` (ASYNC); since rev 19 the notifications slice consumes it (`USER_WELCOME`, spec 24).

**Role and assignment change** (`POST /v1/users/{id}/role {role, scope, assignments, reason}`, SYSTEM_ADMINISTRATOR;
FR-02-132..135, finding 27):
- Allowed when the target role's scope rules (§4.4) are satisfied.
- **Agents:** changing to or from AGENT is refused while an agency is linked (`AGENCY_LINKED`; FR-02-135 defers to
  FR-16).
- **Meter readers:** removing METER_READER passes the unsynced-readings check below.
- **Effects:** writes `user_role_history` and revokes every session. Past records keep their actor id; history is
  never rewritten (FR-02-134).
- **Users themselves** cannot change their role, and there is no role switching (FR-02-052..054).

**Status changes:** `POST /v1/users/{id}/deactivate|suspend|restore|reactivate {reason}`.
- Deactivate and suspend revoke every session in the same transaction.
- `SUSPENDED` leaves only by `restore` (FR-02-096..128).

**Meter readers' unsynced readings** (ANN-01 D-48, FR-02-078..080; finding 22). The Meter Reading App reports its
pending state on every sync and login: `POST /v1/mr/sync-status {deviceId, pendingCount, oldestPendingAt}`, stored by
the meter slice.
- **What the server can know** (findings R3-4, R4-3). The server cannot see offline captures. It relies on the
  device's own report, the same payload as above: `{deviceId, pendingCount, oldestPendingAt}`. The server records its
  receipt time as `reportedAt`.
- **Warning, never a block** (PO4 Q12): before a zone removal, a role change, deactivation or suspension,
  `UnsyncedReadingsGuard.check(userId)` returns, per device, the last sync time, the pending count and the oldest
  pending time, and the screen always shows them. A warning applies when any device reports pending > 0, when the user
  has no report, or when a device's last report is older than the user's last Meter Reading App session; a recent
  report alone is never taken as proof that every reading is synchronized. With a warning the request returns 409
  `UNSYNCED_READINGS` with the details until the SA repeats it with `confirm=true` and a reason, which is always
  allowed, including for a lost, damaged or unavailable device. There is no reporting deadline.
- **Verification is recorded** (FR-02-078): the change is audited with the reports shown at the time and, after a
  warning, the confirmation and reason.
- **Recovery only through restored access** (FR-02-079/080):
  1. The SA restores what was removed — the account status, the METER_READER role and/or the zones — which is
     audited.
  2. The device uploads under normal authentication and zone access, with the usual bill-status, duplicate and
     reading-rule checks.
  3. The SA repeats the change.

  There is no special upload route.
- **Release:** the real guard (meter slice) is required. In non-test profiles, a missing guard refuses these changes
  with `INTEGRATION_MISSING`. The fake is test-only.

**Audit:** every action, with before/after and reason (FR-02-154..161).

### 4.6 Document numbering

**Contract:** `DocumentNumbers.allocate(DocType, LocalDate documentDate)` returns `DocumentNumber(standard,
monthly?)`, under `@Transactional(MANDATORY)`.
- **Locking:** row locks; the per-org standard counter first, then the monthly one. ITM uses the national table.
- **Gaps:** a rollback returns the number.
- **Formats:** standard `PREFIX-` + 7 digits; monthly `yyyyMM-PREFIX-` + at least 2 digits, so 99 is followed by
  100.
- **Exhaustion:** above 9,999,999 → `DOCUMENT_NUMBER_EXHAUSTED`. A wider format needs an approved numbering revision
  (PO1 RC-06, finding 25).
- **Backdated documents:** the next standard number, plus the next monthly number of their own month.

| Group | Types |
|---|---|
| Per org, with monthly reference | INV, REC, VOU, PO, SO, GRN, SRN, FTV, MCN, SR, WO, JV (PO1 Q10); BILL, APC, VD (PO2 F3) |
| Per org, no monthly reference | TKT, JE (PO1 Q10); **CIF** (PO3 R1, replaces MEM), EMP, SUP (PO2 F3) |
| National, no monthly reference | ITM (PO2 F3) |

**Revisions and reprints:** PO and SO revisions keep their numbers (PO2 F2), and reprints never allocate.

### 4.7 Password confirmation

**`ConfirmableAction`:**

| Area | Actions |
|---|---|
| Billing | `BILL_GENERATION` |
| Agency | `AGENCY_PAYMENT_CONFIRMATION`, `AGENCY_ADVANCE_REFUND` |
| Monetary accounts | `MONETARY_ACCOUNT_CREATE`, `MONETARY_ACCOUNT_DEACTIVATE` |
| Opening balances | `OPENING_BALANCE_POST` |
| Fund transfers | `FUND_TRANSFER` |
| Journals and reversals | `MANUAL_JOURNAL_POST`, `MANUAL_JOURNAL_REVERSE`, `RECEIPT_REVERSAL`, `PAYMENT_VOUCHER_REVERSAL` |
| Cheques | `EARLY_CHEQUE_CONFIRMATION` |
| Period close | `MONTH_END_CLOSE`, `YEAR_END_CLOSE` |
| Organization lifecycle | `ORG_DEACTIVATE`, `ORG_REACTIVATE` |

**Issue:** `POST /v1/auth/confirm-password {password, action}` checks the password and returns a token valid for
120 s.

**Consume** (finding 16): an endpoint annotated `@RequiresPasswordConfirmation(action)` runs, **inside its own
transaction**:

```sql
update password_confirmation set used_at = now()
 where token_hash = ? and user_id = ? and action = ? and used_at is null and expires_at > now()
```

- Exactly one row must be affected, else 403 `PASSWORD_CONFIRMATION_REQUIRED`.
- If the operation rolls back, the token is not consumed and may be retried until it expires.

### 4.8 Settings

**Endpoints:** `GET/PUT /v1/settings/global/{key}` and `GET/PUT /v1/orgs/{orgCode}/settings/{key}`. A `PUT` carries
`{value, reason, ticketId?}`.

**Authority** comes from the definition's `read_authority` and `write_authority` (finding 17):
- `SYSTEM_ADMINISTRATOR`: only SA may write, including org-level keys.
- `ORG_OPERATOR`: OPERATOR, or SUPERVISOR in scope, may write their org's value.

**Validation:**
- Type and constraints come from the definition.
- Data-dependent checks go through the owning modules' `SettingChangeValidator` SPIs (FR-04-018..027).

**Defaults:**
- Org creation copies the org-level defaults (initializer `SETTINGS`).
- A new global default never overwrites an existing org value (FR-04-013..017).

**Seeded definitions:**

| Key | Level | Write authority | Default | Source |
|---|---|---|---|---|
| `supply_types` | GLOBAL | SA | Standard, Bulk active; RO inactive; Non-Water active | ANN-04 |
| `premises_number_gap` | GLOBAL | SA | 10 | FR-07 |
| `sms_sender_mask` | GLOBAL | SA | "Softwater" | ANN-04 |
| `max_notification_contacts` | GLOBAL | SA | 5 | ANN-04 §58 |
| `max_so_lines`, `max_srn_lines`, `max_direct_expense_lines` | GLOBAL | SA | 5 | ANN-04 §58 |
| `default_billing_date` | ORG | ORG_OPERATOR | today | ANN-04 §57 |
| `membership.nic_required`, `membership.mobile_required` | ORG | ORG_OPERATOR | true | FR-05-022..029 |
| `transition_backdating_enabled` | ORG | **SA** | false | PO2 F4 |
| `opening_balance_entry_enabled` | ORG | **SA** | false | ANN-04 admin list |
| `opening_stock_entry_enabled` | ORG | **SA** | false | ANN-04 admin list |

**Reading:**
- `SettingsQuery.get(key)` reads the org value, falling back to global, with a 60 s cache evicted on
  `SettingChanged`.
- **Switches** (finding N13) must be read with `SettingsQuery.getFresh(key)`. It is uncached, reads inside the
  caller's transaction, and takes `for share` on the value row, so a concurrent change waits. Switches include
  `transition_backdating_enabled`, `opening_balance_entry_enabled`, `opening_stock_entry_enabled` and `supply_types`.

**RO guard** (findings N16, R3-13; FR-09-013/014). `SupplyTypePolicy.isAvailable(RO)` is true only when **all**
of these hold:
1. **Developed:** the deployment flag `softwater.features.ro-supply` is true. It stays false until the RO
   functionality is delivered.
2. **Date:** today ≥ 2027-02-01.
3. **Officially enabled:** the SA has activated RO in `supply_types`. The validator refuses that activation unless
   conditions 1 and 2 hold.

It is the single check at **every** RO entry point: tariff creation, tariff revision, tariff activation, and account
assignment (registration, tariff transfer, supply-type change). PI3-09 implements it. PI3-01 delivers
`FakeSupplyTypePolicy`.

### 4.9 Support tickets (FR-27; finding 28)

**Actions and authority:**

| Action | Who | Rule |
|---|---|---|
| Register | OPERATOR, SUPERVISOR (in scope) | subject + description mandatory; optional related SR (IN_PROGRESS, same org; FR-27-060); no attachments (supporting documents below) |
| Read | OPERATOR, SUPERVISOR, OBSERVER, MONITOR (in scope); SA (all) | read-only roles cannot change anything (FR-27-019/020) |
| Add note | the requesting OPERATOR; SA | only while not CLOSED or CANCELLED (FR-27-066, -142) |
| Start (OPEN → IN_PROGRESS) | SA | |
| Record resolution | SA | FR-27-130; stored with `resolved_by` |
| Close | SA | needs a resolution, and every link `PROCESSED` or `DECLINED` (`TICKET_LINKS_UNRESOLVED`); sets `closed_by`, `closed_at` (FR-27-129..142) |
| Cancel | the user who registered it, SA (PO4 Q11A) | OPEN or IN_PROGRESS; reason mandatory; refused while an `APPROVAL_REQUEST` link is `PENDING` or `APPROVED_NOT_PROCESSED` (`TICKET_LINKS_UNRESOLVED`); never reverses a completed correction; the ticket and its history are kept |

**Never allowed:** reopening a ticket (create a new one), deleting, or editing the subject or description.

**Supporting documents** (D-S3-157, PO4 Q11B):
- **Link.** `GET …/support-tickets/{id}/document-link` (anyone who can read the ticket, for every registered ticket in
  any status, CLOSED and CANCELLED included) returns the company form URL from the GLOBAL setting
  `support_documents_form` (`baseUrl`, the form's org field and ticket field) with the org code and ticket number
  pre-filled and URL-encoded. Uploading is optional.
- **Validation.** The form needs a Google sign-in and its pre-filled fields can be edited, so a submission counts for
  a ticket only after the SA checks its org and ticket number and records a `support_ticket_document_ref`; the SA
  opens the documents from there. A Google-side automation that files them by org and ticket is the company's.
- **Nothing stored.** Softwater keeps no copy of the files and gives users no access to the Drive folders.

**Serialisation** (finding N4). Close, cancel, every status change, `link` and `updateLink` first lock the ticket row
`for update`, then re-check their conditions. A link can therefore never be added to a ticket that is closing, and a
close always sees every link.

**Links** (`SupportTicketApi`, finding 23):
- **Target SPI.** Each module that can be a link target implements `TicketLinkTarget`, declaring its `module()` and
  `targetTypes()`, and providing `verify(orgId, targetType, targetId)`.
- **`link(ticketId, LinkType, TicketLinkTarget owner, targetType, targetId)`:**
  - the ticket must be in the current org and OPEN or IN_PROGRESS;
  - the owner bean must be registered for `targetType`;
  - `owner.verify` must confirm the target exists in the **same org**.
- **`updateLink(linkId, TicketLinkTarget owner, newState, transitionRef)`** (finding 23):
  - only the registered owner bean of the link's `targetModule` may call it, checked by bean identity, not by a
    string;
  - an ArchUnit rule allows calls only from that module's packages;
  - it is `@Transactional(MANDATORY)`, so it runs **inside the owning module's own processing transaction**, and
    commits or rolls back with the transition it records;
  - `transitionRef` (the owning module's record and version, or audit id) is stored on the link as proof;
  - only the state transitions of §3.1 are allowed.
- **Corrections** made under a ticket record the original value, the new value, the reason, the admin and the time
  (FR-27-079..086).

**Closing a ticket never changes the linked records** (FR-27-139). Open tickets never block month-end.

### 4.10 Migration mapping

**Organizations:**
- v1 orgs map to codes 400101..400117: the developer extracts them, the PO confirms (PO2 B5, by 2027-01-05).
- An unmapped org → anomaly `ORG_CODE_UNMAPPED`, which stops the run.
- The division comes from the PO's Province/District/Division mapping. An org created by the early setup of slice 16
  §4.3 (MG16-19) may have `division_id` null until that mapping is applied (5 Jan); the load (MG16-04) sets it and
  refuses to mark the org LOADED without one (rev 21, PO4 Q1).

**Users:**

| v1 | 3.0 |
|---|---|
| ADMIN | SYSTEM_ADMINISTRATOR |
| USER | OPERATOR (v1 custom per-org permissions dropped, listed as anomalies) |
| USER with `isReader` | OPERATOR (Operator may use the Meter Reading App) |
| reader-only v1 user | METER_READER (zones mapped by slice 2) |
| AGENT | AGENT |
| OBSERVER | OBSERVER at PROJECT level |

- **Mobile:** v1 `mobileNumber1` becomes `mobile`. Missing or duplicate → anomaly for PO decision.
- **Passwords:** none migrate. Users activate through sign-up; the welcome SMS goes out at go-live.

## 5. Events

Every event keeps the `DomainEvent` envelope: the first three components are `eventId`, `orgId` and `occurredAt`,
with `schemaVersion=1` (finding 30). The payloads below come after the envelope.

| Event | Payload | Delivery | Consumers |
|---|---|---|---|
| `OrgCreated` | `orgId` = the new org; `orgCode`, `divisionId` | SYNC + ASYNC | initializers (inside `runAs(orgId)`); audit |
| `OrgUpdated` | `orgCode` | ASYNC | caches |
| `OrgStatusChanged` | `orgCode`, `status`, `reason` | ASYNC | reports |
| `UserRegistered` | `userId`, `mobile`, `language` | ASYNC, `publishLocal` (carries a mobile number) | welcome SMS |
| `UserStatusChanged` | `userId`, `from`, `to`, `reason` | ASYNC | audit |
| `UserRoleChanged` | `userId`, `fromRole`, `toRole` | ASYNC | audit |
| `SessionRevoked` | `sessionId`, `userId`, `reason` | ASYNC | audit |
| `SettingChanged` | `level`, `key` | ASYNC | settings cache, owners |
| `SupportTicketStatusChanged` | `ticketId`, `from`, `to` | ASYNC | linked modules |

- For events without a tenant, `orgId` is the platform sentinel `00000000-0000-0000-0000-000000000000` (as in spec 01
  §3.1).
- **Removed:** `PasswordResetRequested`, `RoleChanged`, `AccountDefined`, `AccountRenamed`, `AccountDeactivated`.
- OTP SMS are sent synchronously and are never in the outbox. After each OTP send, `OtpSmsSent(userId, purpose,
  outcome)` (rev 19; ASYNC, `publishLocal`, never the code or the text) feeds the onboarding history of spec 24.

## 6. Contract and decision changes (PI3-01 owns every item here; finding 24)

1. **`platform.api.security`:**
   - `Role` becomes the 7 values.
   - `Permission` is re-cut.
   - `UserPrincipal` gains `adminUnitId`, `app`, `sessionId`, `zoneIds`, `agencyId`, and drops `firebaseUid`.
   - Add `RequiresPasswordConfirmation` and `ConfirmableAction`.
   - `PrincipalLoader.load(sub, sid)`.
   - **`PrincipalEnricher` is removed** together with its fake `FakePrincipalEnricher` (TF-1). Agency identity now
     comes from `app_user.agency_id` (finding 43).
2. **`platform.api.numbering`** (new): `DocumentNumbers`, `DocType`, `DocumentNumber`.
3. **`platform.api.sms`** (new): `SmsGateway`, `SmsLanguage`, `SmsTemplateKey`. Rev 19 (spec 24 §4.5):
   `SmsGateway.send(clientRef, sender, mobile, text, unicode)` returns `SmsSendResult(status ACCEPTED, RETRYABLE_FAILURE
   or PERMANENT_FAILURE, providerMessageId, errorCode)` and never throws for a provider refusal; `clientRef` goes to the
   provider where it supports one; RETRYABLE only when the provider surely did not accept (a timeout after sending is
   PERMANENT with `errorCode = AMBIGUOUS`).
   **`platform.api.attention`** (rev 19, spec 24 §4.8): `AttentionSource.items(principal)` →
   `List<AttentionItem(kind, count, severity, title, link)>`, each source filtering by the principal's scope. This
   slice implements one: approval-request links PENDING or APPROVED_NOT_PROCESSED (SA) and tickets that cannot close,
   with their requests (FR-28-239, -245..248; PI3-10).
4. **`platform.api.kernel`:** `Nic` (normative, D-S3-12), `MobileNumber`.
   **`platform.api.output`** (rev 20, spec 25 §6): `DocumentDataProvider` (`type()`, `load(orgId, id)` →
   `DocumentData`), `ReportProvider` (`code()`, `run(scope, params)` → `ReportTable`), `IndicatorProvider`
   (`indicators(scope)` → `List<Indicator>`) and their records. This slice implements an `IndicatorProvider` for
   support tickets and approval requests (FR-30 §59–§62; PI3-10).
5. **`platform.api.tx`** (new; finding R7-3): `RetryableConflict` (an exception carrying an `ErrorCode`) and
   `@RetryableCommand(maxAttempts = 3)`.
   - A command method so annotated runs the **whole** business transaction again, from the start and in a new
     transaction, when a `RetryableConflict` escapes it.
   - After the last attempt the conflict becomes a 409 with its code.
   - Only command entry points (controllers' service calls and job steps) may carry it, never a method inside an open
     transaction. This is checked by ArchUnit.
   - Slices 2 and 3 use it.
6. **`platform.api.tenant`:** `currentOrgSet()` and `runAsOrgSet(…)`. Add the auth call sites of §3.1 to the
   `runAsPlatform` allow-list.
7. **`platform.api.org`** (new SPI): `OrgInitializer`.
8. **`identity.api`:**
   - **Re-cut:** `OrgQuery` (`getByCode`, `getById`, `orgsUnder(unitId)`, `status`), `UserApi` (rev 18 adds
     `createAgentUser(orgId, agencyId, mobile, name, …)` with the §4.5 registration rules, and
     `setAgentUserStatus(userId, status, reason)`, which revokes sessions; both called only by the agency slice).
   - **Added:** `AdminUnitQuery`, `SettingsQuery` (with `getFresh`), `SupplyTypePolicy`, `SettingChangeValidator`
     (SPI), `UnsyncedReadingsGuard` (SPI), `SupportTicketApi`, `TicketLinkTarget` (SPI).
   - **Removed:** `BillPrintQuery`, `GeographyQuery`, `GeographyReferenceGuard`, `ComplaintMetadataQuery`,
     `CashAccountQuery`, `CashAccountType`, `CurrentAssetAccountType`, `ExpenseCategoryQuery`, `ExpenseCategoryType`,
     `IncomeAccountQuery`, `IncomeCategoryType`, `RoleQuery`.
9. **Not in this slice:** `ledger.api.ReferenceSequenceApi` is removed by slice 3 (L3-01), not here. The SQL function
   `identity.next_account_code` disappears with the deleted `V4__identity_account_masters.sql` (PI3-02).
10. **`ErrorCode` additions** (HTTP status in brackets, per D-PI-05 rule for new codes):

   | Status | Codes |
   |---|---|
   | 409 | `INTEGRATION_MISSING`, `ORG_CODE_EXHAUSTED`, `ORG_INITIALIZERS_MISSING`, `MOBILE_IN_USE`, `NIC_DUPLICATE_WARNING`, `UNSYNCED_READINGS`, `AGENCY_LINKED`, `REFRESH_RACE`, `SETTING_CHANGE_REFUSED`, `TICKET_LINKS_UNRESOLVED`, `DOCUMENT_NUMBER_EXHAUSTED` |
   | 403 | `APP_NOT_ALLOWED`, `ACCOUNT_NOT_ACTIVATED`, `ACCOUNT_LOCKED`, `PASSWORD_CONFIRMATION_REQUIRED`, `SCOPE_VIOLATION`, `ORG_INACTIVE` |
   | 400 | `OTP_INVALID`, `OTP_EXPIRED`, `SETTING_INVALID` |
   | 429 | `OTP_RATE_LIMITED` |

11. **`00-DECISIONS.md`:**
    - Add D-S3-01..13.
    - Mark superseded: D-PI-02, D-PI-04, D-PI-07, D-PI-08, and **D-005** (account masters in identity), **D-040**
      (permission mapping for v1 endpoints), **D-093** (customer users get `Role.USER`).
    - **D-012, in part** (finding 24): the clause "v1 `ORG<n>` becomes `identity.org.code`" is replaced by D-S3-06.
      The UUID rule of D-012 stays.
    - Slice 2 and slice 3 list theirs.
12. **`fakes.csv`:** add `FakeSmsGateway`, `FakeDocumentNumbers`, `FakeSettingsQuery`, `FakeSupplyTypePolicy`,
    `FakeUnsyncedReadingsGuard`, `FakeSupportTicketApi`, `FakeOrgInitializer` (PI3-01). Remove the fakes of the removed contracts.
    `fakes.csv` is generated by `task-dag.js`; the 3.0 additions and removals are rows of `specs/sw3-fakes.csv` (rev 23).

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| PI3-00 | Rewrite `task-dag.js`, `plan.js` and `ready.js` for 3.0 (effective graph + disposition + parsed 3.0 task tables; checks, cutover and gate of §0) | 2.5 | none |
| PI3-01 | Contracts, `ErrorCode`, decisions, fakes (§6) | 1.5 | PI-01 |
| PI3-02 | Identity baseline rewrite, numbering DDL, seeds; `validate-schema.sh` green (§3) | 2.0 | PI3-01, PI-02, PI3-00R |
| PI3-03 | Authentication, sessions, OTP, refresh family, eligibility (§4.1); with PI-05 amended | 3.0 | PI3-02, PI-04, PI-05, PI3-13 |
| PI3-04 | Split RLS policies, org-set scope, `OrgResolver`, scope filter (§4.3); with PI-04 amended | 2.0 | PI3-02, PI-04 |
| PI3-05 | Hierarchy, organizations, initializer registry, restricted officer data (§4.2) | 2.5 | PI3-03, PI3-04, PI-06, PI-07 |
| PI3-06 | Users, role changes, statuses, MR guard, app matrix (§4.4, §4.5) | 2.5 | PI3-05 |
| PI3-07 | Document numbering (§4.6) | 1.5 | PI3-02, PI-03 |
| PI3-08 | Password confirmation (§4.7) | 1.0 | PI3-03 |
| PI3-09 | Settings with authority and history, `getFresh`, `SupplyTypePolicy` (§4.8) | 2.0 | PI3-05 |
| PI3-10 | Support tickets (§4.9) | 2.5 | PI3-07, PI3-09, PI-18 |
| PI3-11 | Migration mapping rules (§4.10) | 1.0 | PI3-06 |
| PI3-12 | Identity e2e and hardening (replaces PI-16) | 1.5 | PI3-06, PI3-08, PI3-09, PI3-10 |
| PI3-13 | SMS adapter for the current provider + seeded OTP templates in EN/SI/TA (D-S3-11); the welcome SMS moves to NT14-05 (rev 19) | 1.5 | PI3-01 |
| PI3-00R | PO review environment: hosting, CD from `main`, gateway access, disposable DB with reset and reseed (§0). Hand-built | 2.0 | none |
| PI3-14 | Reconcile the Priority 02 registers (roles and permissions, settings, security/password/OTP/session, numbering and status) into the seeds and defaults; closes O1–O4 | 1.5 | PI3-06, PI3-08, PI3-09; client input Priority 02 (by 8 Jan) |
| PI3-15 | Reconcile the Priority 03 SMS templates into the seeded OTP/welcome templates | 0.5 | PI3-13; client input Priority 03 (by 15 Jan) |

**Total: 31 ideal days.** Critical path PI3-01 → 02 → 03 → 05 → 06 → 12: about 13 days after PI-05.

## 8. Acceptance checks

1. **Role and app matrix:** each of the 7 roles can log in only to the apps of §4.1.
2. **Supervisor scoping:** a district SUPERVISOR can act in active orgs of the district and gets `SCOPE_VIOLATION`
   elsewhere, including an inactive or reassigned org.
3. **Observer:** reads its unit and cannot write anything. Writes in org-set mode are refused by policy.
4. **Immediate loss of access:** deactivation, suspension, role change, org deactivation or session revocation makes
   the **next** request fail with 401, on any instance.
5. **Refresh tokens:** reusing a rotated refresh token revokes its session. Two simultaneous refreshes give one
   success and one `REFRESH_RACE`, with no revocation.
6. **OTP:**
   - an OTP can be used once, and a new OTP supersedes the old one;
   - after 5 wrong attempts, even across failed requests, the challenge is dead;
   - two concurrent starts leave one ACTIVE challenge;
   - the OTP code appears in no log, outbox or audit row;
   - a previously registered SA, Supervisor and Operator can each activate and sign in.
7. **Numbering:** 50 concurrent INV allocations give 50 consecutive numbers. A backdated document takes its own
   month's next monthly number. 99 is followed by 100. ITM is one national sequence.
8. **Password confirmation:** each `ConfirmableAction` endpoint refuses a missing, used, expired or other-action
   token.
9. **Restricted officer data:** restricted fields never appear for a non-SA role in any response, audit view or file
   download.
10. **Organization creation:** fails with `ORG_INITIALIZERS_MISSING` if any of the five initializers is absent. With
    all five present it creates settings, COA, accounting periods, monetary accounts, the Main Warehouse and the
    customer reference lists in one
    transaction. The new org's first posting succeeds.
11. **Tickets:** OBSERVER and MONITOR can read tickets and nothing else. A ticket with an `APPROVED_NOT_PROCESSED`
    link cannot be closed.
12. **Settings:** a non-SA cannot change `transition_backdating_enabled`, `opening_balance_entry_enabled` or
    `opening_stock_entry_enabled`.
13. **Refresh:** fails for an expired session, an ineligible user, a changed role or a deactivated unit. A refusal
    leaves the session revoked.
14. **SMS in staging:** OTP and welcome messages are delivered through the real provider adapter, in EN, SI and TA
    (finding N3).
15. **Ticket links:** a concurrent close and link never leave a closed ticket with a PENDING link.
16. **RO:** unavailable when the feature flag is off, before 2027-02-01, or until the SA enables it. This holds for
    tariff creation, revision and activation, and for every assignment path.
17. **PO review environment:** reachable by the PO before the first dispatch; after each of the three baseline
    rewrites it is reset, reseeded and reachable again; seeded PO users log in once PI3-03 is merged.
18. **CIF numbering:** memberships are numbered `CIF-…` from the org sequence; MEM is not issued.
19. **Ticket cancel and documents** (rev 21): the registering user cancels with a reason; a ticket with a `PENDING`
    approval request link cannot be cancelled; cancelling keeps a `PROCESSED` correction as it is. The document link of
    an OPEN, a CLOSED and a CANCELLED ticket opens the form with the org code and ticket number filled in; no file can
    be uploaded to Softwater.
20. **Unsynced readings warning** (rev 21): removing a zone from a reader whose device reports 3 pending readings
    returns `UNSYNCED_READINGS` with the reports; repeated with `confirm=true` and a reason it succeeds and is audited.
    A reader with no device report gets the warning too; a stale report is never refused by age alone.

## 9. Open points (defaults apply until answered)

| # | Point | Default | Register |
|---|---|---|---|
| O1 | Password, OTP, lockout, session rules | §4.1 PROVISIONAL | Priority 02, by 8 Jan (PO3 §1.2); applied by PI3-14 |
| O2 | Full permission matrix | §4.4 default | Priority 02 |
| O3 | Meter Reading App access for SA and SUPERVISOR | no | Priority 02 (ANN-04 §74) |
| O4 | Complete password-confirmation list | §4.7 | Priority 02 (ANN-04 §60) |
| O5 | ~~Who may cancel a ticket; attachment limits~~ | **Closed** (PO4 Q11): registering user or SA; documents through the company form (D-S3-157) | PO4 Q11 |
| O6 | ~~Device report window for the unsynced-readings guard~~ | **Closed** (PO4 Q12): no window; warning with confirmation | PO4 Q12 |
| O7 | Province/District/Division list and mapping | test seed until 2027-01-05 | PO2 B5 |
| O8 | ~~Fallback if the 1 January extract is missed~~ | **Closed** (PO4 Q3): retry at once and inform the PO immediately; cut-off stays 31 Dec; 10 and 17 Jan change only by joint agreement (§0) | PO4 Q3 |
