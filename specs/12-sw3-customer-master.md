# 12 — Softwater 3.0: Customer master (members, accounts, zones, premises, addresses, tariffs, employees)

Status: DRAFT rev 24 (2026-12-15; rev 24 C2-11 gains PI3-11 (`ImportIssue`), `tariff_range` and `tariff_late_fee_row` columns, the `CUSTOMER_REFERENCE` initializer for departments, designations and subcategory, C2-02 gains PI3-00R, whose reset it needs for acceptance, and C2-01 adds `ZONE_BILL_GENERATION_REQUIRED`; rev 23 the PO round 4 answers, `sw3-requirements/po-responses-round4.md`; rev 22 output providers, spec 25; rev 21 adds `registrationSource`, spec 24), after review rounds 1–15 and the PO round 3 answers (`sw3-requirements/po-responses-round3-impact.md`). Slice 2 of the 3.0 spec rewrite. Depends on slice 1
(`11-sw3-platform-and-identity.md`) and slice 3 (`13-sw3-ledger-foundation.md`, for `SubledgerAccounts`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-03, FR-05, FR-06, FR-07, FR-08, FR-09 (configuration and calculation), ANN-04, ANN-05.
- PO1: Q20 (account numbers and Legacy IDs kept), Q23 (duplicate memberships), RC-01/Q08 (non-water tariff not
  mandatory), meter digits per tariff.
- PO2: A3, B4 (existing non-water customers), B5 (address master).
- PO4 (`sw3-requirements/po-responses-round4.md`): Q4 (premises reassigned at migration), Q6 (account statuses), Q7
  (no non-water registration fee), Q8 (tariffs per org), Q9 (4 to 8 meter digits), Q10 (mixed zones split).
- The client's rule wins over v1.

**Task disposition:** `specs/sw3-task-disposition.csv`.
- **KEEP:** CUST-1 (module skeleton).
- **WITHDRAWN into C2-01:** CUST-2 (customers fakes). C2-01 delivers the fakes and their `fakes.csv` rows (finding 43).
- **WITHDRAWN:** CUST-3..CUST-19, each with its replacement listed in the file.

**Moves to later slices:**

| Item | Moves to |
|---|---|
| Meters, readings, Meter Reading App | meter and billing slice (FR-12, FR-13) |
| Charge plans and instalment schedules | invoice slice (FR-11) |
| Agents | agency slice |
| Suppliers | supplier slice |
| Due/overdue and late-fee evaluation | billing slice (this slice stores their configuration). **PO3 inputs** (R1, R8; analysis row 12): one late-fee calculation per account per billing cycle; each eligible invoice computed at two decimals half-up, then summed; the fixed fee once per eligible account (FR-09-138..140); PO2 F1 eligibility and age bands; Normal/Red from the **oldest** eligible overdue invoice; Limit Exceeded from the **total** eligible overdue. |
| Recurring invoice arrangements | invoice slice. **PO3 R2:** new recurring arrangements in 3.0 are water-only; existing non-water balances and instalment schedules stay collectible (PO2 B4); migration never executes legacy recurring invoicing. |
| Service requests and work orders | SR slice, **in 3.0** (PO3 R3, analysis P4-1): registration, at most one work order per SR, employee assignment, the six resolutions, the Goods Invoice, Service Invoice and MCN links, and the reading, charge, settlement and connection-status validations. It drives connect, disconnect and reconnect (§4.6). Only SR/WO authorization of the four ticket transfers waits for 3.1 P1. |
| Golden-master and migration extractors | migration slice |

**Dropped** (no FR-01..FR-30 requirement): beneficiaries, committee members, customer-serving logs, connection
documents. Their v1 data is kept as read-only history in the `migration` schema.

**Schema files** (finding 42):
- Replaced: `schema/customers/V1__customers_ids_people.sql`.
- Deleted: `V2__customers_tariff_connection.sql`, `V3__customers_metering.sql`, `V4__customers_plans.sql`.
- Rewritten: `V5__customers_rls.sql`, as `V2__customers_rls.sql` so the versions stay contiguous.
- New: `V3__customers_seed.sql` (the global `reference_template` rows: departments, designations, subcategory; rev 24).
- The precondition of spec 11 §0 applies: no **persistent** environment has run these files, and the PO review
  environment's database is disposable. C2-02 runs `validate-schema.sh` green, and is accepted only after the review
  environment has been reset and reseeded and the PO login works (spec 11 PI3-00R).

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-20 | **Membership** (personal or organizational) and **Customer Account** are separate aggregates. A member holds 1..n accounts. v1 customer → Membership; v1 connection → Customer Account. | FR-05-003..012, FR-06-003..007 |
| D-S3-21 | **NIC handling:** stored as `nic_normalized` + `nic_canonical` using slice 1 `Nic` (normative there). An old NIC is never derived from a new one. **New** personal members are refused on a duplicate canonical NIC in the org. **Migrated** duplicates are imported, flagged, and merged by the Operator later. | FR-05-062..107, PO1 Q23 |
| D-S3-22 | **Account number** = last 3 digits of the org code + 4-digit sequence. One sequence per org, never reused. Existing numbers are kept. | FR-06-049..074, PO1 Q20 |
| D-S3-23 | **Premises numbers** are per zone, 5 digits, gap 10, assigned only by algorithm, with every writer serialised on the zone lock. | FR-07-052..117 |
| D-S3-24 | **Tariffs are versioned.** Accounts reference the tariff; transactions reference the version. Supersedes D-032 ("tariff versions removed"). | FR-09-209..229, FR-04-024..026 |
| D-S3-25 | `TariffCalculator` is a pure library used by billing, the Meter Reading App and the Bill Simulator. | FR-09-250..255 |
| D-S3-26 | **Subledgers** come from slice 3's `SubledgerAccounts`, in the registering transaction. Each customer account opens three: **Receivable, Instalments Receivable, Advance**; each employee opens **Employee Payable**. | FR-06-307..315, FR-03-073..076, PO1 Q09 (two receivable accounts), D-38 |
| D-S3-27 | **Status changes and transfers** happen only through `CustomerAccountLifecycleApi`. **In 3.0** (PO3 R3) the System Administrator **may** perform an ownership, premises or tariff transfer or a supply-type change through the **support-ticket procedure** (`AdminTicket`); that is the only route for these four in 3.0. The SR/WO route for them may follow in 3.1 P1. Connect, disconnect and reconnect stay SR-linked in 3.0. Every route keeps the same business and billing validations. | FR-06-202..216, -259..302, FR-09-191..208; PO3 R3 overrides the SR routing of FR-06-260, FR-06-292, FR-07-122/123, FR-08-155, FR-10-278 |
| D-S3-28 | **A tariff names its revenue accounts as Global Default COA leaves.** Posting resolves them to the posting org's copy (slice 3 §4.2), and the invoice stores the resolved org account. | FR-09-164..173, finding 5 |
| D-S3-29 | **Release gating:** registration, transfers and tariff revision **refuse to run** in non-test profiles while a required integration is a fake (`INTEGRATION_MISSING`). The required integrations are **per operation** (PO3 R3, analysis P2-2):<br>• registration: subledgers and connection-fee invoicing;<br>• the four ticket transfers: subledgers where they move balances, the open-bill guard and due-status reassessment;<br>• tariff revision: the open-bill and meter-reading guards.<br>SR/WO authorization (`ServiceRequestAuthorization`) is **not** required by any 3.0 operation. | findings 4, 34, 39 |
| D-S3-29B | **The membership is the CIF** (Customer Information File, PO3 R1). Its number is `CIF-0000125`, from the same org-specific sequence as before. One CIF holds water and non-water accounts. Billing, balances and settlement stay per account, and account numbers are unchanged. The `customer_account.membership_id` link is a **design-readiness requirement** for future consolidated statements per CIF (PO3 §3); no ledger is ever merged. | PO3 R1, §3 |
| D-S3-153 | **Account statuses follow PO4 Q6.** Water accounts: `PENDING` (default at registration), `CONNECTED`, `DISCONNECTED_NON_PAYMENT`, `DISCONNECTED_CUSTOMER_REQUEST`, `DECLINED`. Non-water accounts: `PENDING` (default at registration; never activated by registration), `ACTIVE`, `INACTIVE`, `DECLINED`. The disconnection reason is the status itself. Billing, the Meter Reading App, service requests, reports and the Status Register use these values. Supersedes the earlier simplified lists and slice 2 O1. | PO4 Q6 |
| D-S3-154 | **Tariffs are per org.** Each org's tariffs are its own configuration (name, charging method, values, conditions); the same name (for example Domestic) may exist in several orgs as independent tariffs. Only the org's own compatible tariffs can be assigned to its accounts, and a revision in one org never affects another. The SA configures them for the org named in the URL. Supersedes the global tariffs of FR-09-004 and slice 2 O3. | PO4 Q8 |
| D-S3-155 | **Premises are reassigned once at migration** to the five-digit standard: per Billing Zone from 00010 with a gap of 10, in the v1 meter reading route order. The previous premises number is kept for reference, account numbers never change, and the reassignment is traceable. This is a one-time migration rule; FR-07 allocation, retention and renumbering rules apply unchanged afterwards. | PO4 Q4, Q10 |
| D-S3-29A | **The SPIs this slice calls on billing, metering and service requests are defined in `customers.api.spi`** and faked by this module. Billing, metering and the SR slice implement them. This follows the 06 §10 rule: an SPI is faked by the module that defines it. | finding 43 |

## 2. Scope

**In scope:**
- Memberships and merge.
- Customer accounts: individual and bulk registration, account numbers.
- Billing zones; premises allocation and renumbering.
- Location lists; the address master.
- Tariffs, versions and the calculator.
- Employees.
- The lifecycle API.
- The read model, search and export.
- Migration rules.

**Out of scope:** §0 "moves to".

## 3. Data model (`schema/customers/`)

All tables carry `org_id`, the tariff tables included (D-S3-154). Child rows copy the parent's `org_id` through a
composite FK.

| Table | Key columns and rules |
|---|---|
| `membership` | `id`, `org_id`, `number` (`CIF-0000125`; D-S3-29B), `kind` (`PERSONAL`, `ORGANIZATIONAL`), `status` (`ACTIVE`, `MERGED`), `merged_into_id`, `duplicate_review bool` (true for migrated duplicates), `legacy_v1_id`. **Personal:** `salutation` (12), `full_name`, `display_expansion` (default 2), `display_name`, `nic_normalized`, `nic_canonical`, `mobile`. **Organizational:** `attention_to` (27), `org_name`, `display_short`, `org_type` (16), `br_no`, `mobile` (mandatory), `contact_person`. Index (`org_id`, `nic_canonical`). **No unique constraint on NIC** (finding 32; rule in §4.1). Unique (`org_id`, `br_no`) where `br_no` is not null. |
| `membership_merge` | `org_id`, `survivor_id`, `merged_id`, `reason`, `by`, `at`, `moved_account_ids`. |
| `customer_account` | `id`, `org_id`, `membership_id`, `account_no char(7)`, `legacy_id`, `reference_no`, `supply_type` (`STANDARD`, `BULK`, `RO`, `NON_WATER`), `non_water_subcategory_id`, `status` (D-S3-153; a check constraint allows `PENDING`, `CONNECTED`, `DISCONNECTED_NON_PAYMENT`, `DISCONNECTED_CUSTOMER_REQUEST`, `DECLINED` for water supply types and `PENDING`, `ACTIVE`, `INACTIVE`, `DECLINED` for `NON_WATER`; "DISCONNECTED" in other slices means either disconnected status), `legacy_premises_no` (the v1 premises number, migration only, read-only; D-S3-155), `billing_zone_id`, `premises_no int`, `tariff_id` (**nullable only when `supply_type = NON_WATER`**, finding 31). **Location:** `gn_division_id`, `valve_id`, `society_id`, `cluster_id`, `address_node_id`, `house_no`, `house_name`, `house_nickname`. **Contacts:** `mobile` (10 digits, `07…`), `mobile2`, `fixed_line`. Also `notes1..5`, `registered_via` (`INDIVIDUAL`, `BULK`, `MIGRATION`). **Unique:** (`org_id`, `account_no`); (`org_id`, `legacy_id`) where present; (`billing_zone_id`, `premises_no`) **deferrable initially deferred** (finding 36). |
| `account_subledger` | `org_id`, `account_id`, `kind` (`RECEIVABLE`, `INSTALMENTS_RECEIVABLE`, `ADVANCE`), `coa_node_id` (from slice 3). PK (`account_id`, `kind`). |
| `account_no_counter` | Per org: `next_seq`. Locked `for update`. Used numbers are skipped by checking `customer_account`. More than 9999 → `ACCOUNT_NO_EXHAUSTED`. |
| `account_status_history`, `account_transfer_history` | As before, plus `org_id`, `source` (`SR`, `ADMIN_TICKET`, `MIGRATION`), `source_ref` (SR + WO number, or ticket id), `reason`, and for tariff and supply changes the previous/new tariff, version and **billing unit** (FR-09-205, finding 38). |
| `billing_zone` | `id`, `org_id`, `name`, `zone_type`, `sequence_ordinal int` (1, 2, …; unique per org, deferrable) with `sequence_id` derived from it in bijective base-26 (1 = `A`, 26 = `Z`, 27 = `AA`, 28 = `AB`, …); routes sort by `sequence_ordinal`, never by the text (findings N5, R3-10), `route_version bigint` (incremented on every premises change in the zone), `monthly_bill_generation`, `mandatory_monthly_bill`, `active`. |
| `gn_division`, `valve`, `society`, `cluster` | `org_id`, `name`, `normalized_name`, `active`. Unique (`org_id`, `normalized_name`). |
| `address_node` | `id`, `org_id`, `level` (1..4), `parent_id`, `name`, `normalized_name`, `postal_code char(5)` (level 1 only), `active`. **Unique index** (`org_id`, `coalesce(parent_id, '00000000-0000-0000-0000-000000000000')`, `normalized_name`). Composite FK (`org_id`, `parent_id`) → (`org_id`, `id`). Check: level 1 ⇔ `parent_id` null. **`level` is immutable after insert** (a trigger refuses changing it). A trigger on insert and on update of `parent_id` requires `parent.level = level - 1`. Because levels never change, an existing child can never end up at the wrong level. Hierarchy edits in an org serialise on `pg_advisory_xact_lock(hashtext('address:' || org_id))` (findings 37, R3-5). |
| `non_water_subcategory` | `org_id`, `name`, `active`; each org gets "Miscellaneous" from the `CUSTOMER_REFERENCE` initializer (rev 24). |
| `tariff` | **Per org** (D-S3-154). `id`, `org_id`, `tariff_type`, `name` (unique per org and type), `status`, `current_version_id`. Versions, ranges and late-fee rows copy its `org_id` through the composite FK. |
| `tariff_version` | `id`, `tariff_id`, `version_no`, `effective_from`, `created_by`, `reason`, `ticket_id`. **Charges:** `new_connection_fee`, `reconnection_fee`, `meter_digits` (4..8; PO4 Q9), `cwl`, `fixed_charge_zero`, `print_fixed_charge`, `bill_service_fee_normal`, `bill_service_fee_red`, `due_cycles`, `overdue_cycles`. **Late fee:** `late_fee_trigger`, `late_fee_calc`. **Revenue accounts**, each a **Global Default COA leaf id** flagged `tariff_eligible` (D-S3-28): `rev_fixed`, `rev_consumption`, `rev_late_normal`, `rev_late_red`, `rev_service_normal`, `rev_service_red`, `rev_connection`, `rev_reconnection`. Immutable once written. |
| `tariff_range` | (rev 24, FR-09-064..073) `org_id`, `tariff_version_id`, `seq` (1..n), `gap`, `from_units`, `to_units` (computed: `from` = previous `to` + 1, `to` = `from` + `gap` - 1, the last row ends at `10^meter_digits - 1`), `charge_per_unit numeric(12,4)`, `fixed_charge numeric(14,2)`. PK (`tariff_version_id`, `seq`). |
| `tariff_late_fee_row` | (rev 24, FR-09-110..125) `org_id`, `tariff_version_id`, `seq`, `bill_type` (`NORMAL`, `RED`), `overdue_cycles int` (trigger OVERDUE_PERIOD) or `limit_amount numeric(14,2)` (trigger LIMIT_EXCEEDED), `fixed_amount numeric(14,2)` (calc FIXED) or `percentage numeric(5,2)` (calc PERCENTAGE); exactly the column of the version's trigger and the column of its calc method are set. PK (`tariff_version_id`, `seq`). `late_fee_trigger` is `OVERDUE_PERIOD` or `LIMIT_EXCEEDED`; `late_fee_calc` is `FIXED` or `PERCENTAGE`. |
| `employee` | `id`, `org_id`, `number` (`EMP-0000125`), `salutation`, `full_name`, `display_name`, `nic_normalized`, `nic_canonical`, `mobile`, `mobile2`, `employment_type`, `appointment_date`, `status` (`ACTIVE` default, `INACTIVE`), `payable_coa_node_id`. Unique (`org_id`, `nic_canonical`) and (`org_id`, `mobile`) where present. |
| `employee_status_history` | `org_id`, `employee_id`, `from`, `to`, `reason`, `by`, `at`. |
| `employee_department`, `employee_designation`, `department`, `designation` | Per org (`department`: `org_id`, `code`, `name`, `active`; `designation`: `org_id`, `name`, `active`). Each new org gets the 10 departments and 22 designations of FR-03-034/042 from the `CUSTOMER_REFERENCE` initializer (rev 24), which copies them from the global read-only `customers.reference_template` (`kind`, `code`, `name`; seeded by `V3__customers_seed.sql`). |

**RLS:** standard split policies (slice 1 §4.3), the `tariff*` tables included: an org's users read its tariffs, and
the SA writes them as that org (slice 1 §4.4, the org named in the URL).

## 4. Behaviour

### 4.1 Membership and NIC (FR-05)

**Validation:**
- `Nic.parse` comes from slice 1. Birth-year and day validation; an invalid NIC → `NIC_INVALID`.
- The org settings `membership.nic_required` and `membership.mobile_required` decide whether NIC and mobile are
  mandatory. When given, they are always validated.

**Display name:** initials of all name parts except the last `display_expansion` parts, then those parts in Title
Case. Organizations use `display_short`, otherwise the full name.

**Duplicate check for new and updated personal members** (finding 32):
- Inside the transaction, take `pg_advisory_xact_lock(hashtext(org_id || nic_canonical))`.
- If an ACTIVE personal member with the same canonical NIC exists → 409 `MEMBER_NIC_EXISTS`, with that member and its
  accounts.
- A duplicate mobile only warns.

**Mobile update by an Agent** (rev 19, for spec 22; FR-16-100..105): `MembershipMobile.updateByAgent(orgId,
accountId, mobile, agentUserId, agencyId, confirmDuplicate)` validates the mobile (`MobileNumber`), warns on a
duplicate (`MOBILE_DUPLICATE_WARNING` unless confirmed), sets the account's membership `mobile` and inserts
`membership_mobile_change` (`membership_id`, `account_id`, `old`, `new`, `by`, `agency_id`, `at`). Nothing else of the
membership or account can be changed this way.

**Migrated duplicates:** imported with `duplicate_review = true` and listed in the duplicate report. The Operator
merges them any time; there is no deadline (PO1 Q23).

**Merge** (`POST /memberships/{survivor}/merge {mergedId, reason}`, OPERATOR):
- Moves the merged member's accounts to the survivor and sets the merged member to MERGED.
- Balances stay on their accounts.
- Clears `duplicate_review` on the survivor once no other active member shares its NIC.
- Writes history and audit.

**Ownership transfer:** only through `CustomerAccountLifecycleApi.transferOwnership`, under an SA ticket in 3.0 (§4.6).

### 4.2 Customer account registration (FR-06)

**Endpoint:** `POST /v1/orgs/{org}/customer-accounts` (OPERATOR, SUPERVISOR).

**`AccountEligibility.check(...)`** (finding 35). This one validator is used by individual registration, bulk
registration and every lifecycle write:
- The zone is ACTIVE and its type equals the supply type.
- **Water supply** (STANDARD, BULK, RO): a tariff is required, ACTIVE, and of the same type. RO is refused unless
  slice 1 `SupplyTypePolicy.isAvailable(RO)` (finding N16).
- **NON_WATER:** a subcategory is required. The tariff is optional, and when given must be NON_WATER and ACTIVE
  (PO1 RC-01).
- **Derived billing unit:** m³ for STANDARD and BULK, litres for RO, none for NON_WATER (FR-06-129..137).
  - It is returned in the registration response, in the transfer and supply-change previews (§4.6), and in the
    profile (FR-09-020).
  - It is never edited directly (FR-09-021).
  - Billing transactions store the unit they were billed in, so later changes never alter history (FR-09-022,
    finding 35).

**One transaction:**
1. Eligibility check.
2. Account number (§4.3) and premises number (§4.4).
3. `SubledgerAccounts.openCustomerAccount(orgId, accountId, displayName)` returns the three node ids, stored in
   `account_subledger`.
4. Insert with status PENDING, water and NON_WATER alike (D-S3-153). No registration fee applies to NON_WATER
   (PO4 Q7); a charge, where needed, is a Service Invoice once that exists for non-water accounts.
5. For an individual **water** registration, `ConnectionFeeInvoicer.issue(accountId, tariffVersionId, method)` (SYNC
   SPI, invoice slice) creates the mandatory connection fee invoice, one-time or instalment. It cannot be skipped.
   Not for bulk or NON_WATER (FR-06-144..154, FR-09-032..039).
6. Publish `CustomerAccountRegistered`.

Steps 3 and 5 are subject to D-S3-29 (finding 34).

**After commit:** the welcome SMS, if enabled. `CustomerAccountRegistered` carries `registrationSource` (`INDIVIDUAL`,
`BULK`, `MIGRATION`; rev 21) so the notifications slice applies `CUSTOMER_WELCOME` or `CUSTOMER_WELCOME_BULK` and
never messages migrated accounts (spec 24 §4.1).

**New non-water accounts in 3.0** (PO2 B4): registration is allowed, but no invoicing or billing arrangement exists
for them until 3.1 Phase 2. The invoice slice refuses non-water invoicing in 3.0.

**Bulk registration** (`POST /customer-accounts/bulk`, SYSTEM_ADMINISTRATOR) (finding 33):
- Input: Excel, CSV or a JSON grid.
- **Phase 1, validation of all rows** (errors per row and field):
  - eligibility;
  - duplicates within the batch: account number, legacy ID, (zone, premises);
  - **mapped account numbers**: allowed in format `org3 + 4 digits`, unused in the org and the batch;
  - **mapped premises numbers**: 1..99999, unused in the zone and the batch;
  - status: `PENDING` or `CONNECTED` for water and `PENDING` for NON_WATER when `BULK`. Every status of
    D-S3-153 is allowed only for `MIGRATION`.
- **Phase 2, all-or-nothing commit:** rows without a mapped number get the next counter values after the mapped ones,
  and rows without mapped premises get the next numbers after the zone's maximum.
- **After a migration import,** `next_seq` = max(imported sequence) + 1. The skip rule still applies.
- No connection fee invoice.

### 4.3 Account numbers

`account_no` = org code digits 4..6 + `lpad(seq, 4)`, taking the next `seq` that is not already used; for example
`1180001`. The System Administrator may move `next_seq` (`PUT /admin/orgs/{org}/account-number-counter`).

### 4.4 Premises allocation (FR-07-052..117)

**Every writer** locks the zone row (`select … for update`; for a transfer, both zones in ascending id order). The
writers are individual registration, bulk registration, premises transfer, manual renumbering and zone reorder. Each
writer increments `route_version` (finding 36).

**`NEXT_AVAILABLE`:** 10 if the zone is empty, else max + 10. If that exceeds 99999 → automatic renumber, then retry.

**`LOCATE {prevAccountId | null, nextAccountId | null, routeVersion}`:**
- The UI gets the window from `GET .../premises-window?zone&anchorAccountNo` (up to 9 accounts, plus
  `routeVersion`). The window is read-only.
- At commit, under the zone lock, the server checks that `prev` and `next` are still adjacent in the zone. On
  mismatch → 409 `PREMISES_POSITION_STALE`, and the user reloads the window. If `routeVersion` changed but adjacency
  still holds, the allocation proceeds.
- **Between `a < b`:** candidate `floor((a+b)/2)`, valid if `a < c < b`.
- **Before the first, `f`:** `floor(f/2)`, valid if `1 <= c < f`.
- **After the last:** same as NEXT_AVAILABLE.

**Automatic renumber:**
- Triggered when no valid candidate exists.
- In the same transaction: `update … set premises_no = -premises_no` for the zone, then assign 10, 20, … in the
  original order. The deferred unique constraint allows the swap.
- Then allocate at the chosen position, now the midpoint of the new neighbours.
- If the result would exceed 99999 → `PREMISES_ZONE_FULL`.

**Manual renumber** (SA): same algorithm; never part of billing.

**Display and order:**
- Display: `<sequence_id>-<lpad(premises,5)>`.
- Reading order: zone sequence, then premises number (`CustomerAccountQuery.readingRoute(zoneId)`).

### 4.5 Zones, location lists, addresses (FR-07-012..051, FR-08)

**Zones:** a zone's type cannot change while it has any account (`ZONE_TYPE_LOCKED`). Turning off
`monthly_bill_generation`, or deactivating the zone, locks the zone row first and is refused while the billing SPI
`BillingDependency.zoneNeedsBillGeneration(zoneId)` holds (`ZONE_BILL_GENERATION_REQUIRED`; FR-09-187/188,
FR-12-028/029; rev 18, for slice 11).

**Zone order** (FR-07-042..051, findings N5, R3-10):
- **Sequence IDs** are English letters, unique per org, and separate from the permanent zone id.
- **One org-level guard.** Zone creation and reorder both first take
  `pg_advisory_xact_lock(hashtext('zone-order:' || org_id))`.
- **New zones** take `max(sequence_ordinal) + 1`, under the guard.
- **Reorder** (`POST /zones/reorder {orderedZoneIds}`, OPERATOR), under the guard:
  1. The list must be exactly the org's current zones, else 409 `ZONE_LIST_STALE`.
  2. Lock the zone rows in id order.
  3. Reassign ordinals 1..n in the new order in one transaction, using the deferred unique constraint.
- **Effects:** every zone's `route_version` is incremented, and the displayed premises prefixes follow at once,
  because they are computed and never stored. The permanent zone id, premises numbers and history do not change
  (FR-07-050).

**Addresses:**
- **Uniqueness and hierarchy:** enforced by the index and FK of §3. A level-*n* node needs a parent of level *n*-1 in
  the same org.
- **Changing a parent** clears incompatible children in the same request.
- **Name or postal-code corrections** change current addresses everywhere, because records reference the node. Issued
  documents keep their stored formatted address.
- **Formatting:** `AddressFormatter.format(...)` adds the "No. " prefix, the quotes and the parentheses.
- **Address master import:** from v1 post office, area, state and street, mapped to levels 1..4 (PO2 B5).

### 4.6 Lifecycle API (SYNC, `@Transactional(MANDATORY)`)

| Operation | Rules |
|---|---|
| `lockForChange(orgId, accountId)` (rev 20, for spec 23) | Locks the account's zone row `for share`, then the account row `for update` (the §4.4 order: zone before account), and returns status, supply type and zone. `connect`, `disconnect` and `reconnect` called later in the same transaction on that account take no further lock. |
| `connect(accountId, srRef, date)` | Water: PENDING → CONNECTED. |
| `disconnect(accountId, kind, srRef, date)` | CONNECTED → `DISCONNECTED_NON_PAYMENT` or `DISCONNECTED_CUSTOMER_REQUEST` by `kind`. Publishes `CustomerAccountDisconnected(kind)` (information). For NON_PAYMENT the caller issues the reconnection fee in the same transaction through slice 5 `ReconnectionFee` (rev 20, spec 23; FR-09-042..046). |
| `reconnect(accountId, srRef, date)` | Either DISCONNECTED status → CONNECTED. The caller checks full settlement first (FR-09-047/048). |
| `decline(accountId, reason, auth)` (rev 23) | PENDING → DECLINED, water or NON_WATER, final. Refused while the account has any balance or unsettled item, including the connection fee invoice, which is reversed first through the invoice slice (`ACCOUNT_HAS_BALANCE`). |
| `activate`, `deactivate`, `reactivate(accountId, reason, auth)` (rev 23) | NON_WATER only: PENDING → ACTIVE, ACTIVE → INACTIVE, INACTIVE → ACTIVE. Migrated balances and instalment schedules stay collectible in every non-water status (PO2 B4). |
| `transferOwnership(accountId, toMembershipId, auth)` | 3.0: `auth = AdminTicket(ticketId)` only (D-S3-27). Balances stay on the account. |
| `transferPremises(accountId, toZoneId, LocateOrNext, auth)` | 3.0: `AdminTicket` only. §4.4 locking. The premises checks follow verified D-41 wording (PO2 G). |
| `transferTariff(accountId, toTariffId, auth)` | 3.0: `AdminTicket` only (`SrWorkOrder` may follow in 3.1 P1). **In the same transaction** the billing SPI `DueStatusReassessor.reassess(accountId, newTariffVersionId)` recomputes the due/overdue status of unsettled invoices and instalments, in both directions (FR-09-195..199, finding 38). |
| `changeSupplyType(accountId, toType, toZoneId, toTariffId, auth)` | 3.0: `AdminTicket` only. STANDARD, BULK and RO only. The open-bill, zone and compatibility checks of FR-06-296..299 apply. |

**Status decisions in 3.0** (rev 23): `decline`, `activate`, `deactivate` and `reactivate` use the ticket route below
(SA, `AdminTicket`, mandatory reason) until the Priority 02 permission matrix names other roles (PO4 §1.2); the
non-water SR process follows in 3.1 Phase 2. Each publishes `CustomerAccountStatusChanged` and writes history.

**The ticket route** (all four operations, 3.0): the caller is the SA; the ticket is in the account's org and OPEN or
IN_PROGRESS, and gets a CORRECTION link (slice 1 §4.9). The request carries a mandatory `reason`. All business and
billing validations of the operation apply unchanged (D-S3-27). History records `source = ADMIN_TICKET`.

**Tariff transfer authorization** (finding 38, FR-09-198..205):
- **Preview first.** `GET …/customer-accounts/{id}/tariff-transfer-preview?toTariffId` returns the current and
  proposed tariff, version, charges and billing unit.
- **Stale check.** The transfer request carries the preview's `currentVersionId` and `proposedVersionId`. It compares
  them **after** taking the tariff locks below, and fails with `PREVIEW_STALE` if either changed.
- **SR/WO path (3.1 P1, not built in 3.0).** `auth = SrWorkOrder(srNo, woNo)` is verified by the SPI
  `ServiceRequestAuthorization.verify(orgId, srNo, woNo, accountId, TARIFF_TRANSFER)`. The SR slice implements it.
  The SR must be:
  - of the tariff-transfer type, for this account, and approved;
  - the SR the **work order belongs to**, and the work order must be open.
- **Reason.** The transfer request also carries a mandatory `reason`.
- **Recording.** `account_transfer_history` keeps the previous and new tariff and version, the SR/WO or ticket, the
  user and the time (FR-09-205).

**Common rules:**
- **One lock order for every writer** (findings 39, R3-6). Each step's rows are taken in ascending id:

  | Step | Rows | Mode |
  |---|---|---|
  | 1 | tariff rows | `for share` for membership writers; `for update` for revision |
  | 2 | zone rows | `for update` |
  | 3 | the account row | `for update` |

  - **Membership writers** change which accounts or zones are on a tariff. They are registration (individual and
    bulk), tariff transfer, supply-type change and premises/zone transfer. Each locks the account's old **and** new
    tariff in step 1.
  - **Stale lock sets** (finding R4-4). A writer reads the account's tariff and zone **without locks** to choose its
    lock set, then takes the locks in order. Once it holds the account row it **re-reads** the account's tariff and
    zone.
    - If either differs from what it locked, it throws `RetryableConflict(CONCURRENT_CHANGE)`. The command is
      annotated `@RetryableCommand` (slice 1), so the whole business transaction re-runs from the start, at most 3
      times, then 409 `CONCURRENT_CHANGE`.
    - Preview versions and all guards are checked against this re-read state.
  - **Bulk registration** collects the batch's full tariff set and zone set first, then locks them in order before
    writing any row.
  - **Bill Task start** (billing slice) reads the zone's tariffs, locks them `for share`, then locks the zone
    `for update`. It then re-reads the zone's tariff set and retries if the set changed.
  - **Meter-reading capture** (meter slice) takes only the zone row `for share`.
- **Eligibility:** after the locks, every operation runs the eligibility check and `OpenBillGuard`. The guard's
  answer cannot go stale.
- **Open Bills:** the guard refuses while the account has an Open Bill; for a zone change, also while either zone has
  one.
- Every operation writes history.

### 4.7 Tariffs (System Administrator)

**Create and revise:**
- `POST /v1/orgs/{org}/tariffs` creates version 1 in that org (D-S3-154).
- `POST /v1/orgs/{org}/tariffs/{id}/revisions` creates version n+1, effective immediately, for that org only.
- Assignment (registration, transfers, supply-type change) accepts only an ACTIVE tariff of the account's own org and
  type; another org's tariff is not visible (`TARIFF_NOT_FOUND`).

**Revision guard** (findings 39, R3-6), following the lock order of §4.6:
1. Lock the tariff row `for update`. Every membership writer holds it `for share`, so the tariff's account and zone
   set cannot change from here on.
2. Lock, `for update` in id order, the zone rows of every zone with an account on this tariff. Bill Task start and
   meter-reading capture both use the zone row, so neither can run between the check and the commit.
3. Call `OpenBillGuard.zonesWithOpenBills(tariffId)` and `MeterReadingGuard.zonesWithIncompleteReadings(tariffId)`.
   Either list non-empty → 409 `TARIFF_IN_USE` with the zone list (FR-09-210..215).

Deactivation is refused while accounts are assigned.

**Validation:**
- Ranges: gaps in, `from` and `to` computed, coverage exactly 1..`10^meter_digits - 1`.
- Late-fee rows: within each bill type the condition (`overdue_cycles` or `limit_amount`) strictly rises with `seq`;
  the fee value may go up or down (FR-09-121 example); the last row of a bill type is its cap (FR-09-125).
- Revenue account ids must be active Global Default REVENUE leaves with `tariff_eligible` (slice 3 `CoaQuery`).
- **RO tariffs** can be created only when `SupplyTypePolicy.isAvailable(RO)` holds (finding N16).
- `print_fixed_charge` can be set only when every range's fixed charge equals `fixed_charge_zero` (FR-09-091).

**`TariffCalculator`:**
- `consumptionCharge(version, units)` = Σ over ranges (units in range × rate), each range rounded half-up to 2 dp.
  0 units → 0. Worked example: 25 units → 750.00.
- `fixedCharge(version, units)`: `fixed_charge_zero` if units = 0, else the fixed charge of the range containing
  `units`. Worked example: 25 units → 250.00.
- `preBillFixedCharge(version)`: present **only if `print_fixed_charge` is set and every range's fixed charge equals
  `fixed_charge_zero`**, so the amount is known before the reading in every case (FR-09-091..096, findings 40, N6).
- The billing slice issues fixed and consumption as two separate service invoices.

### 4.8 Employees (FR-03)

**Registration:** mandatory name, at least 1 department, at least 1 designation, and employment type. Status defaults
to ACTIVE.

**On creation:** `EMP-` number, and `SubledgerAccounts.openEmployeePayable(orgId, employeeId, displayName)`.

**Status:** `POST /employees/{id}/deactivate|reactivate {reason}` keeps the identity and number, and writes history
(FR-03-050..056, finding 41).

**`EmployeeQuery.requireAssignable(orgId, employeeId)`:** the employee must be in the same org and ACTIVE, else 409
`EMPLOYEE_NOT_ASSIGNABLE`. The SR slice uses it for work-order assignment (FR-03-064..069).

**Not here:** salary and payments belong to the payment voucher slice.

### 4.9 Read model and queries (finding 44)

**`CustomerAccountQuery`:**
- `byId`, `byIds` (≤ 2,000), `byAccountNo`, `readingRoute`, `profile`.
- `findByNumberSuffix(orgId, digits)` (rev 19, for the agency slice): the org's accounts whose number ends with the
  given 4 digits, without the prefix (FR-16-091..094); never returns NIC fields.
- `search`, by any of: account number, legacy ID, **premises (`A-00010` or zone + number)**, **zone**, NIC (old or
  new, by canonical), name, mobile, BR number, status, supply type.

**`profile(accountId)`** runs in one read-only REPEATABLE READ transaction, so all figures are one snapshot:

| Figure | Source |
|---|---|
| Billed Outstanding | the debit balance of the account's RECEIVABLE subledger (slice 3 `BalanceQuery`) |
| Unbilled Instalment | the debit balance of its INSTALMENTS_RECEIVABLE subledger |
| Total Receivable | Billed Outstanding + Unbilled Instalment |
| Overdue | `OverdueQuery.overdue(accountId)` (SPI, billing), a part of Billed Outstanding |
| Customer Advance | the credit balance of its ADVANCE subledger |

There is never one net figure (FR-06-242..249).

**Export:** Excel or CSV, streamed, at most 100,000 rows.

## 5. Migration rules

**Members and accounts:**
- v1 customer → Membership, numbered `CIF-…` from the org sequence (D-S3-29B); account numbers are kept. PERSONAL unless the salutation is "none" or the name is a body; borderline cases are
  listed for the PO.
- NIC: `nic_normalized` = the v1 NIC normalized; `nic_canonical` when valid, else null with anomaly `NIC_INVALID`.
- **Duplicates:** imported with `duplicate_review = true`, with no automatic merge (PO1 Q23).
- v1 connection → Customer Account, keeping `account_no` and `legacy_id` (PO1 Q20).
- Status (D-S3-153): PENDING → PENDING; ACTIVE → CONNECTED; disconnected → `DISCONNECTED_NON_PAYMENT` or
  `DISCONNECTED_CUSTOMER_REQUEST` by the v1 reason, or else `DISCONNECTED_NON_PAYMENT` plus an anomaly; declined or
  rejected → DECLINED.
- **v1 General customers → NON_WATER,** subcategory Miscellaneous, **tariff null**, status PENDING → PENDING, active →
  ACTIVE, disconnected or inactive → INACTIVE, declined → DECLINED (PO2 B4, PO1 RC-01). Their existing instalment
  schedules are migrated by the invoice slice.

**Zones and premises:**
- v1 billing zones → zones per supply type. A zone with more than one supply type is split into one zone per supply
  type (PO4 Q10); each account keeps its number and its relative reading order, and the migration report lists the
  affected zones and every account's new zone.
- **Premises are reassigned per zone** (D-S3-155): 00010, 00020, … in the v1 meter reading route order of the
  resulting zone. The v1 value is kept in `legacy_premises_no` and in `migration.id_map`; the report lists old and new
  per account.

**Tariffs:** each org's v1 tariff → version 1 of that org's tariff (D-S3-154), with "rental" becoming the fixed charge
per range. Incomplete ranges are extended and reported. Revenue accounts are set from the mapped COA (slice 3 §5). Meter
digits outside 4..8 are an ERROR for the PO to map (PO4 Q9).

**Employees:** v1 employees → employees with a payable subledger.

**Counters:** set after import (§4.2).

## 6. Contract changes (task C2-01)

**`customers.api`:**
- **Queries and helpers:** `MembershipQuery`, `MembershipMobile` (rev 19), `CustomerAccountQuery`, `ZoneQuery`,
  `AddressQuery`,
  `AddressFormatter`, `TariffQuery`, `EmployeeQuery`.
- **Behaviour:** `TariffCalculator`, `CustomerAccountLifecycleApi`, `AccountEligibility`.
- **Output providers** (rev 22, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events** (with the `DomainEvent` envelope): `MembershipCreated`, `MembershipMerged`, `CustomerAccountRegistered`,
  `CustomerAccountStatusChanged`, `CustomerAccountDisconnected`, `CustomerAccountTransferred`, `TariffRevised`,
  `EmployeeRegistered`, `EmployeeStatusChanged`.
- **Removed:** `ConnectionQuery`, `ConnectionSelectionApi`, `ConnectionLifecycleApi`, `MeterReadingApi`,
  `ReadingQuery`, `ComplaintMeterApi`, `ChargePlanQuery`, `ChargePlanPosting`, `PartyQuery`, plus their fakes
  (CUST-2 rows in `fakes.csv`). `PrincipalEnricher` is removed by slice 1 (PI3-01), not here.

**SPIs this slice calls, and who defines them:**

| SPI | Defined by | Implemented by | Fake |
|---|---|---|---|
| `ledger.api.SubledgerAccounts` (`openCustomerAccount`, `openEmployeePayable`) | slice 3, L3-01 | ledger | `FakeSubledgerAccounts` from L3-01 (finding 4) |
| `customers.api.spi.OpenBillGuard`, `OverdueQuery`, `DueStatusReassessor`, `ConnectionFeeInvoicer` | C2-01 | billing / invoice slices | `customers.testfixtures`, owned by C2-01 |
| `customers.api.spi.MeterReadingGuard` | C2-01 | meter slice | same |
| `customers.api.spi.BillingDependency` (rev 18) | C2-01 | billing slice (spec 21) | same |
| `customers.api.spi.ServiceRequestAuthorization` | C2-01 (interface only) | SR slice, **3.1 P1** | same; not a required integration in 3.0 (D-S3-29) |

C2-01 updates `fakes.csv`: it removes the CUST-2 rows and adds these fakes with owner C2-01. Every consumer card lists
C2-01 in its prerequisites (Rule P3).

**`ErrorCode` additions:**
- 400: `NIC_INVALID`, `SUPPLY_TYPE_MISMATCH`, `TARIFF_RANGES_INVALID`.
- 404: `TARIFF_NOT_FOUND` (rev 23).
- 409: `MEMBER_NIC_EXISTS`, `ACCOUNT_NO_EXHAUSTED`, `PREMISES_ZONE_FULL`, `PREMISES_POSITION_STALE`, `ZONE_TYPE_LOCKED`,
  `MOBILE_DUPLICATE_WARNING` (rev 19), `ZONE_LIST_STALE`, `CONCURRENT_CHANGE`, `TARIFF_IN_USE`, `PREVIEW_STALE`,
  `SUPPLY_TYPE_UNAVAILABLE`, `OPEN_BILL_BLOCKS`, `ADDRESS_DUPLICATE`, `EMPLOYEE_DUPLICATE`, `EMPLOYEE_NOT_ASSIGNABLE`,
  `INTEGRATION_MISSING`, `ACCOUNT_HAS_BALANCE` (rev 23), `ZONE_BILL_GENERATION_REQUIRED` (rev 24; thrown by C2-04 in §4.5,
  so it is added here and reused by spec 21).

**Decisions superseded:** D-032 (tariff versions removed), D-068 (`PartyAccountChanged` naming; parties have moved).

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| C2-01 | Contracts, billing/metering SPI contracts + interim fakes, `ErrorCode`, decisions (§6) | 1.5 | PI3-01, L3-01 |
| C2-02 | Customers schema rewrite + seeds; `validate-schema.sh` green (§3) | 1.5 | C2-01, CUST-1, PI3-00R |
| C2-03 | Address master, location lists, formatter (§4.5) | 2.0 | C2-02 |
| C2-04 | Zones, zone order, premises allocation, renumbering, locking, billing dependency check (§4.4, §4.5) | 3.5 | C2-02 |
| C2-05 | Tariffs per org (D-S3-154), versions, revision guard, calculator (§4.7) | 3.0 | C2-02, L3-03, PI3-09 |
| C2-06 | Memberships (CIF numbering), NIC, display names, merge, Agent mobile update (§4.1) | 2.5 | C2-02, PI3-07 |
| C2-07 | Registration (individual + bulk), account numbers, eligibility, subledgers (§4.2, §4.3) | 4.0 | C2-03, C2-04, C2-05, C2-06, L3-03 |
| C2-08 | Lifecycle API (with `lockForChange`) and the D-S3-153 statuses with decline and non-water activation, transfer preview, SA ticket route (§4.6) | 3.0 | C2-07, PI3-10 |
| C2-09 | Employees (§4.8) | 2.0 | C2-06, L3-03 |
| C2-10 | Read model, search, suffix lookup, export, performance (§4.9) | 2.5 | C2-07, L3-10 |
| C2-11 | Migration rules (§5) | 1.5 | C2-07, C2-09, PI3-11 |
| C2-12 | E2E and hardening | 2.0 | C2-08, C2-10, C2-11 |

**Total: 29.0 ideal days** (rev 23: C2-08 +0.5). Critical path C2-01 → 02 → 04 → 07 → 08 → 12: about 14.5 days.
- **Parallel after C2-02:** C2-03, C2-04, C2-05 and C2-06.
- **After C2-06:** C2-09 (finding 65).

## 8. Acceptance checks

1. **NIC:** `900010012V` and `199000100012` are the same member, so a second **new** registration is refused. Migrated
   duplicates are imported, flagged and mergeable.
2. **Premises allocation:**
   - empty zone → 00010, then 00020;
   - locate between them → 00015, then between 00010 and 00015 → 00012;
   - a stale window → `PREMISES_POSITION_STALE`;
   - no room → automatic renumber, then allocation;
   - 20 concurrent registrations → 20 distinct numbers;
   - a transfer between two zones while both are being registered into → no deadlock.
3. **Account numbers:** the first new account of 400118 is `1180001`. After importing 1180001..1180500, the next is
   `1180501`.
4. **Tariff calculation:** 25 units → consumption 750.00 and fixed 250.00. 0 units → 0 and `fixed_charge_zero`.
   `preBillFixedCharge` is absent when `fixed_charge_zero` differs.
5. **Tariff revision:** refused with the zone list while any guard reports. Old versions stay readable.
6. **Individual water registration:** persists exactly one connection fee invoice. Bulk and NON_WATER persist none. A
   failure in any SPI rolls back the whole registration.
7. **Release gating:** in the `prod` profile, registration is refused with `INTEGRATION_MISSING` while its required
   SPIs are fakes. With the real subledger, open-bill and due-status integrations configured, the four ticket
   transfers run in the `prod` profile with `ServiceRequestAuthorization` still a fake; with the open-bill guard, the
   due-status reassessor or the subledger integration faked, each is refused with `INTEGRATION_MISSING`.
8. **Ticket transfers:** each of the four operations requires the SA and an active same-org ticket, records
   `ADMIN_TICKET` history with the reason, and keeps its validations (a tariff transfer reassesses due status in the
   same transaction; a supply-type change with an open bill is refused). An `SrWorkOrder` auth is refused in 3.0.
9. **Profile:** returns the five figures from one snapshot.
10. **Addresses:** two level-1 nodes with the same normalized name in one org are refused, and a level-3 node under a
    level-1 parent is refused.
11. **Zone order:**
    - moving zone C before A gives the order C, A, B; the displayed premises prefixes change, and the zone ids and
      premises numbers do not;
    - a reorder concurrent with a zone creation gives `ZONE_LIST_STALE` or includes the new zone;
    - the 27th zone sorts after `Z` as `AA`.
12. **RO:** RO tariff creation and RO assignment are refused before 2027-02-01, and after it until the SA enables RO.
13. **CIF:** a new membership gets `CIF-0000001` style numbers from the org sequence, and a CIF with one water and
    one non-water account keeps separate balances and statements.
14. **Concurrency:**
    - a tariff revision, a tariff transfer and a Bill Task start on the same zone never interleave;
    - a tariff transfer racing a premises move of the same account retries and then checks the account's new zone.
15. **Statuses** (D-S3-153): a new water and a new NON_WATER account are both PENDING; a non-payment disconnection
    gives `DISCONNECTED_NON_PAYMENT` and reconnection CONNECTED; declining a PENDING account with an unsettled
    connection fee invoice is refused until the invoice is reversed; a NON_WATER status outside its list is refused.
16. **Per-org tariffs** (D-S3-154): org A and org B each have "Domestic" with different charges; revising A's leaves
    B's unchanged; assigning B's tariff to an account of A is refused.
17. **Meter digits:** an 8-digit tariff covers ranges 1..99,999,999; 3 and 9 digits are refused.

## 9. Open points (defaults apply until answered)

| # | Point | Default |
|---|---|---|
| O1 | ~~Status of a newly registered NON_WATER account~~ | **Closed** (PO4 Q6): PENDING; D-S3-153 |
| O2 | ~~Non-water registration fee~~ | **Closed** (PO4 Q7): none |
| O3 | ~~Tariffs global or per org~~ | **Closed** (PO4 Q8): per org; D-S3-154 |
| O4 | ~~Allowed meter digits~~ | **Closed** (PO4 Q9): 4..8 |
| O5 | ~~Mixed-type v1 zones~~ | **Closed** (PO4 Q10): split and report, account numbers and order kept |
| O6 | ~~Renumbering existing premises at migration~~ | **Closed** (PO4 Q4): D-S3-155 |
