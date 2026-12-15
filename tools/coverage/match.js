// Match every real v1 route to v2 endpoint rows (same method, mapped resource, id-shape). Prints misses grouped.
const fs = require('fs'), path = require('path');
const routes = require('./v1routes2.json').filter(r => !r.stub);
const v2 = require('./v2endpoints.json');
// v1 first static segment -> v2 first segments that may serve it
const MAP = {
  'agent': ['agents', 'agent'], 'agent-deposit-receipt': ['agent-deposits'], 'agent-deposit-refund': ['agent-deposit-refunds'],
  'agent-ledger': ['agent-ledger'], 'areas': ['areas'], 'auth': ['auth'], 'bill': ['bills', 'connections', 'bill-runs'],
  'bill-discount': ['bill-discounts'], 'bill-month-wise': ['bill-month-wise'], 'bill-report': ['bill-report'],
  'bill-special-note': ['bill-special-note'], 'bill-task': ['bill-runs'], 'billing-zone': ['billing-zones'], 'budget': ['budget'],
  'cash-account-service': ['cash-accounts'], 'cash-interest': ['cash-interests'], 'cash-transfer': ['cash-transfers'],
  'chart-of-account': ['chart-of-account'], 'committee-member': ['committee-members'], 'complaint': ['complaints'],
  'complaint-all': ['complaint-all'], 'complaint-log': ['complaints'], 'concession': ['concessions'],
  'concession-installment': ['plans', 'connections'], 'connected-meter': ['connections', 'meters'],
  'connection': ['connections'], 'connection-disconnect-reconnect': ['connections'], 'connection-document-log': ['connections'],
  'connection-documents': ['connections'], 'connection-id-store': ['connection-id-store'], 'connection-log': ['connections'],
  'connection-payment-installment': ['plans', 'connections'], 'connection-receipt': ['connection-receipts', 'connection-receipt'],
  'connection-report': ['connection-report'], 'credit-invoice': ['credit-invoices'], 'customer': ['customers'],
  'customer-id-store': ['customer-id-store'], 'customer-log': ['customers'], 'customer-serving-log': ['serving-logs'],
  'dashboard': ['dashboard'], 'employee': ['employees', 'users', 'agents'], 'expense': ['vouchers', 'expenses'],
  'expense-category': ['expense-categories'], 'fund': ['funds'], 'fund-category': ['fund-categories'],
  'fund-installment': ['plans', 'connections'], 'fund-voucher': ['fund-vouchers'], 'gin': ['gins'], 'gn-division': ['gn-divisions'],
  'grn': ['grns'], 'grn-returns': ['grn-returns'], 'income': ['incomes'], 'income-account': ['income-accounts'],
  'invoice': ['invoices'], 'invoice-installment': ['invoice-installments', 'connections'], 'ledger': ['ledger'], 'loan': ['loans'],
  'loan-installment': ['plans', 'connections'], 'meter-reading': ['meter-readings', 'connections'],
  'meter-reading-and-balance-migrator': ['meter-reading-and-balance-migrator'], 'notification': ['notifications'],
  'observers': ['observers'], 'operator-ledger': ['operator-ledger'], 'org-bill-print': ['bill-print'], 'orgs': ['orgs', 'settings', 'notices', ':orgId'],
  'p-and-l': ['p-and-l'], 'packages': ['packages'], 'post-offices': ['post-offices'], 'product': ['products'],
  'product-category': ['product-categories'], 'purchase-order': ['purchase-orders'], 'receipt': ['supplier-refunds'],
  'receipt-unrecognized': ['receipt-unrecognized'], 'recovery': ['recoveries'], 'recovery-installment': ['plans', 'connections'],
  'sms-sender': ['sms-settings'], 'states': ['states'], 'stock': ['stock-batches'], 'stock-ledger': ['stock-movements'],
  'stock-report': ['reports'], 'streets': ['streets'], 'subscription-receipt': ['subscription-receipts'],
  'subscription-refund': ['subscription-refunds'], 'supplier': ['suppliers'], 'tariff': ['tariffs'], 'tariff-rate': ['tariffs'],
  'unit': ['units'], 'user-role': ['user-roles'], 'users': ['users'], 'valve': ['valves'], 'voucher': ['vouchers'],
  'voucher-supplier': ['supplier-vouchers'], 'water-meter': ['meters'],
};
const first = p => (p.split('/').filter(Boolean)[0] || '/').replace(/\[.*$/, '');
const out = { covered: [], miss: [] };
for (const r of routes) {
  const segs = r.path.split('/').filter(Boolean).filter(x => x !== ':orgId');
  const res = (segs[0] || '/');
  const targets = MAP[res];
  const endsParam = /\/:\w+$/.test(r.path) && segs.length >= 2;
  const cands = v2.filter(e => targets && targets.includes(first(e.path)) && (e.method === r.method || (r.method === 'PATCH' && e.method === 'PUT') || (r.method === 'PUT' && e.method === 'PATCH') || (r.method === 'DELETE' && r.handler === 'reverse' && e.method === 'POST' && /reverse/.test(e.path))));
  const ok = cands.filter(e => !endsParam || /\{|\[/.test(e.path));
  (ok.length ? out.covered : out.miss).push({ ...r, res, cand: ok.slice(0, 2).map(e => e.method + ' ' + e.path) });
}
console.log('real v1 routes', routes.length, '| matched to a v2 row of same method+resource', out.covered.length, '| misses', out.miss.length);
const g = {};
for (const m of out.miss) (g[m.res] = g[m.res] || []).push(m.method + ' ' + m.path.replace('/:orgId', '') + ' [' + m.handler + ']');
for (const [k, v] of Object.entries(g).sort()) console.log('-', k, '=>', v.join(' ; '));
fs.writeFileSync(path.join(__dirname, 'match.json'), JSON.stringify(out, null, 1));
