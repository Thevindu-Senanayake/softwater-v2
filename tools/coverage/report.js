// Writes specs/10-v1-coverage.md from audit2.js + match.js output plus the lead's manual mapping of notational misses.
const fs = require('fs'), path = require('path');
const all = require('./v1routes2.json');
const m = require('./match.json');
const covered = new Map(m.covered.map(r => [r.method + ' ' + r.path + ' ' + r.file, r]));
// manual mapping for routes the matcher cannot parse (generic tables, prose, method changes); verified by the lead 2026-11-18
const NOTE = {
  'agent-deposit-receipt': 'spec 04 s7 read paragraph: `GET /agent-deposits` (BILL-14)',
  'agent-deposit-refund': 'spec 04 s7 read paragraph: `GET /agent-deposit-refunds` (BILL-14)',
  'subscription-receipt': 'spec 04 s7 read paragraph: `GET /subscription-receipts` (BILL-14)',
  'subscription-refund': 'spec 04 s7 read paragraph: `GET /subscription-refunds` (BILL-14)',
  'connection-receipt': 'spec 04 s7 read paragraph: `GET /connection-receipts` (BILL-12)',
  'voucher': 'spec 04 s7 read paragraph: `GET /vouchers` (BILL-15)',
  'voucher-supplier': 'spec 04 s7 read paragraph: `GET /supplier-vouchers` (BILL-15)',
  'areas': 'spec 01 s5.7 geography common CRUD', 'states': 'spec 01 s5.7 geography common CRUD', 'streets': 'spec 01 s5.7 geography common CRUD',
  'gn-division': 'spec 01 s5.7 geography common CRUD (`/gn-divisions`)', 'post-offices': 'spec 01 s5.7 geography common CRUD',
  'valve': 'spec 01 s5.7 geography common CRUD (`/valves`)', 'billing-zone': 'spec 01 s5.7 geography common CRUD (`/billing-zones`)',
  'bill-discount': 'spec 04 s8: `PUT /bill-discounts/{connectionId}` and `PUT /bill-discounts/setting` (upsert replaces POST)',
  'bill-special-note': 'spec 04 s8: `PUT /bill-special-note` (upsert replaces POST)',
  'committee-member': 'spec 03 s7: `POST/PATCH/DELETE /committee-members`, GET with `COMMITTEE_MEMBER_READ`',
  'customer-serving-log': 'spec 03 s7: `POST/PATCH/DELETE /serving-logs`, `GET /serving-logs`',
  'connection-id-store': 'spec 03 s7: `PUT /connection-id-store` (upsert replaces POST), `GET /connection-id-store`',
  'customer-id-store': 'spec 03 s7: `PUT /customer-id-store` (upsert replaces POST), `GET /customer-id-store`',
  'customer': 'spec 03 s7: `PUT /customers/{cusId}/images/{kind}` (PUT replaces the four POST uploads)',
  'expense-category': 'spec 01 s5: `GET /expense-categories/{id}`',
  'income-account': 'spec 01 s5: `GET /income-accounts/{id}`',
  'notification': 'spec 05 B6: `POST /notifications/{id}/retry` (POST replaces PATCH)',
  'org-bill-print': 'spec 01 s5: `PUT /bill-print` (PUT replaces POST)',
  'product-category': 'spec 05 A7: `POST/PATCH/DELETE /product-categories[/{id}]`',
  'unit': 'spec 05 A7: `POST/PATCH/DELETE /v1/units[/{id}]` (global path)',
  'sms-sender': 'spec 05 B6: `PUT /sms-settings` (PUT replaces POST)',
  'stock-report': 'spec 05 A7: `GET /reports/stock` (GET replaces the read-only POST)',
  'tariff-rate': 'spec 03 s7: rates are sent as `tariffRates[]` in `POST /tariffs` and `PATCH /tariffs/{id}`',
};
const OVERRIDE = {
 "POST /:orgId/concession-installment/:installmentId/bills": "spec 03 s7: `POST /plans/concession/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20)",
 "POST /:orgId/connection-payment-installment/:installmentId/bills": "spec 03 s7: `POST /plans/new-connection/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20)",
 "POST /:orgId/fund-installment/:installmentId/bills": "spec 03 s7: `POST /plans/fund/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20)",
 "POST /:orgId/loan-installment/:installmentId/bills": "spec 03 s7: `POST /plans/loan/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20)",
 "POST /:orgId/recovery-installment/:installmentId/bills": "spec 03 s7: `POST /plans/recovery/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20)",
 "POST /:orgId/invoice-installment/:installmentId/bills": "spec 05 A7: `POST /invoice-installments/{id}/add-to-bill` (INV-7)",
 "POST /:orgId/concession/:id/approve": "spec 03 s7: `POST /concessions/{id}/approve`",
 "GET /:orgId/connected-meter/connections/:connectionId/active": "spec 03 s7: `GET /connections/{id}/meters/active` (CUST-7)",
 "POST /:orgId/connection-disconnect-reconnect/:connectionId/disconnect": "spec 03 s7: `POST /connections/{id}/disconnect` (CUST-7)",
 "POST /:orgId/connection-disconnect-reconnect/:connectionId/reconnect": "spec 04 s7B: `POST /connections/{connectionId}/reconnect` (BILL-18)",
 "GET /:orgId/connection/:id/transaction-doc-count": "spec 04 s8A: `GET /connections/{id}/transaction-doc-count` (BILL-31)",
 "POST /:orgId/connection/:id/transfer/:cusId": "spec 03 s7: `POST /connections/{id}/transfer/{cusId}` (CUST-6)",
 "GET /:orgId/meter-reading/connections/:connectionId/with-last-reading": "spec 03 s7: `GET /connections/{id}/readings?page&pageSize` returns `{latest, count, data}` (CUST-7)",
 "GET /:orgId/meter-reading/connections/:connectionId/latest": "spec 03 s7: `GET /connections/{id}/readings/latest` (CUST-7)",
 "GET /:orgId/meter-reading/connections/:connectionId/latest-three": "spec 03 s7: `GET /connections/{id}/readings/latest-three` (CUST-7)",
 "GET /:orgId/meter-reading/connections/:connectionId/consumption": "spec 03 s7: `GET /connections/{id}/readings/consumption` (CUST-7)",
 "GET /:orgId/complaint/:id/connection-contact-details": "spec 05 A7: `GET /complaints/{id}/connection-contact-details` (INV-8)",
 "PATCH /:orgId/complaint/:id/response": "spec 05 A7: `PATCH /complaints/{id}/response` (INV-8)",
 "PATCH /:orgId/purchase-order/:poId/status": "spec 05 A7: `PATCH /purchase-orders/{id}/status`",
 "GET /:orgId/ledger/connections/:connectionId/balance": "spec 02 s7: `GET /v1/orgs/{orgId}/ledger/connections/{connectionCode}/balance` (IT-SEC-LEDG-02)",
 "POST /:orgId/operator-ledger/:id/approve": "spec 02 s7: `POST /v1/orgs/{orgId}/operator-ledger/{id}/approve` (IT-SEC-LEDG-14)",
 "PATCH /orgs/:orgId/notices": "spec 01 s5: `PATCH /v1/orgs/{orgId}/notices`",
 "POST /orgs/:orgId/mustChargeForNewConnections": "spec 01 s5: `POST /v1/orgs/{orgId}/settings/must-charge-for-new-connections`",
 "GET /orgs/:orgId/mustChargeForNewConnections": "spec 01 s5: `GET /v1/orgs/{orgId}/settings/must-charge-for-new-connections`",
 "POST /orgs/:orgId/enableMigration": "spec 01 s5: `POST /v1/orgs/{orgId}/settings/enable-migration`"
};
const DECIDED = { 'GET /bill-task/reset-bill-adj': 'not ported by decision D-BIL-05 (admin repair; replaced by reconciliation queries in tools/)',
  'GET /bill-task/reset-bill-all': 'not ported by decision D-BIL-05',
  'GET /bill-task/reset-previous-bill-due-amount': 'not ported by decision D-BIL-05',
  'POST /:orgId/expense': 'not ported by decision D-BIL-13 (broken in v1; expenses are created only as voucher lines, spec 04 P9)' };
const res = r => r.path.split('/').filter(x => x && x !== ':orgId')[0] || '/';
const rows = []; const count = { MATCHED: 0, MAPPED: 0, STUB: 0, DECIDED: 0, OPEN: 0 };
for (const r of all) {
  const key = r.method + ' ' + r.path + ' ' + r.file;
  const short = r.method + ' ' + r.path;
  let status, where;
  if (r.stub) { status = 'STUB'; where = 'v1 handler is a scaffold or not implemented; not ported'; }
  else if (DECIDED[short]) { status = 'DECIDED'; where = DECIDED[short]; }
  else if (OVERRIDE[short]) { status = 'MAPPED'; where = OVERRIDE[short]; }
  else if (covered.has(key)) { status = 'MATCHED'; where = covered.get(key).cand.join('; '); }
  else if (NOTE[res(r)]) { status = 'MAPPED'; where = NOTE[res(r)]; }
  else { status = 'OPEN'; where = 'NO v2 ROW'; }
  count[status]++;
  rows.push(`| ${r.method} | \`${r.path}\` | \`${r.file}\` | ${status} | ${where.replace(/\|/g, '\\|')} |`);
}
const out = `# 10 - v1 route coverage (generated)

Every live HTTP route of v1 (\`softwater-backend/src/**/*.controller.ts\`, commented code ignored) and where v2 serves it.
Generated on 2026-11-18 by the lead from the audit scripts kept with this report (\`tools/coverage/\`): \`audit2.js\` (routes,
stub detection), \`match.js\` (same method on the mapped v2 resource in specs 01-05), \`report.js\` (this file).

Status values: **MATCHED** a v2 endpoint row with the same method exists on the mapped resource; **MAPPED** the v2 spec
serves it through a generic table, a prose paragraph or a changed method (reason given; each was checked by hand);
**STUB** the v1 handler returns the Nest scaffold text, throws \`Not implemented\` or is empty, so nothing is ported;
**DECIDED** not ported by a recorded decision; **OPEN** no v2 location (must be zero).

Counts: ${all.length} live routes; MATCHED ${count.MATCHED}; MAPPED ${count.MAPPED}; STUB ${count.STUB}; DECIDED ${count.DECIDED}; OPEN ${count.OPEN}.

Non-HTTP v1 behaviour, checked separately: Bull queues \`water_bill\`, \`loan_queue\`, \`fund_queue\`, \`recovery_queue\`,
\`invoice_queue\` (specs 03, 04, 05 async tasks and the Spring Batch bill run); MySQL triggers \`ledger_trigger\`,
\`ledger_balance_after_insert\`, \`update_running_balance_agent_ledger\` (spec 02), \`onCreateConnection\`, \`onUpdateConnection\`
(spec 03), \`onCreateComplaint\`, \`onUpdateComplaint\`, \`stock_ledger_trigger\` (spec 05); no cron jobs exist in v1; all 105 v1
entities are in \`schema/mapping/v1-entities.csv\` (102 migrate, 3 dropped, \`tools/validate-mapping.sh\`).

Routes added to the specs by this audit: water meters list and by-ids, connection ids, connection contact numbers, plan
installment add-to-bill (five kinds), new-connection and invoice total lending, id-store reads, fund category by id and
update, agents/suppliers/employees by id and agent/supplier soft delete, the explicit read list of receipts and vouchers,
billing zones with open bill count (DEV-B19, DEV-B20, D-098).

| Method | v1 path | v1 controller | Status | v2 location |
|---|---|---|---|---|
${rows.join('\n')}
`;
fs.writeFileSync('C:/Users/Mobius_N/Downloads/softwater/softwater-backend-v2/specs/10-v1-coverage.md', out);
console.log(count);
