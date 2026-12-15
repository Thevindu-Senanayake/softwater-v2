#!/usr/bin/env node
// Generates specs/task-dag.csv (single source for the delivery planner, D-091) and specs/fakes.csv (D-079).
// Usage: node specs/task-dag.js            (run from the repository root; exit 1 on unknown id, cycle or duplicate)
// 3.0 (PI3-00): steps 2-4 of spec 11 §0 run after the v2 rules; outputs task-dag.csv, task-dag.hash and fakes.csv.
// Input : specs/task-dag.base.csv = the declared prerequisites of the 114 task cards as of 2026-11-16 (taken from the
//         task tables of specs 01-05 and 07; prose prerequisites normalised to ids by verifier 2b, section 1.4).
// Rules applied below (each block names its decision/finding):
//   D-080  T0-SPIKE is replaced by T0-SPIKE-A..E; every task gets the spike(s) whose criteria it relies on
//   D-079  fakes: TF-1 (platform+identity), TF-2 (ledger), CUST-2 (customers), TF-4 (inventory); consumers list the owner task
//   R2B-003 the 44 undeclared prerequisites of verifier 2b, fake-motivated edges re-pointed to the fake owner
//   R2B-003 over-constraint: LG-1, BILL-01, INV-1, NOT-1 need only PI-02; CUST-1 needs PI-02 and PI-04
//   R2B-006 splits: BILL-27 -> 27A/27B, TM-06 -> 06A/06B, TM-11 -> 11A/11B; new BILL-30 (mapping), BILL-31 (facades, D-078)
//   R3-001/004/011/012 round-4 edges and the CUST-10 -> 10A/10B split (block "round 4" below)
const fs = require('fs');
const path = require('path');
const dir = __dirname;

const rows = fs.readFileSync(path.join(dir, 'task-dag.base.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
const T = new Map(); // id -> {spec, est, pre:Set}
for (const r of rows) {
  const [id, spec, est, pre] = r.split(',');
  T.set(id, { spec, est: Number(est), pre: new Set(pre ? pre.split(' ') : []) });
}
const fail = (m) => { console.error('task-dag: ' + m); process.exit(1); };
const get = (id) => T.get(id) || fail('unknown task ' + id);
const add = (id, spec, est, pre) => { if (T.has(id)) fail('duplicate ' + id); T.set(id, { spec, est, pre: new Set(pre) }); };
const addPre = (id, list) => { const t = get(id); list.forEach((p) => t.pre.add(p)); };
const setPre = (id, list) => { get(id).pre = new Set(list); };
const setEst = (id, est) => { get(id).est = est; };
const range = (p, a, b) => { const pad = p === 'BILL-' || p === 'PI-' || p === 'TM-'; const o = []; for (let i = a; i <= b; i++) o.push(p + (pad ? String(i).padStart(2, '0') : String(i))); return o; };

// ---- D-080 spike split --------------------------------------------------------------------------------------------
const old = T.get('T0-SPIKE');
T.delete('T0-SPIKE');
add('T0-SPIKE-A', '01', 1.5, []);
add('T0-SPIKE-B', '01', 1, ['T0-SPIKE-A']);
add('T0-SPIKE-C', '01', 1.5, ['T0-SPIKE-A']);
add('T0-SPIKE-D', '01', 1.5, ['T0-SPIKE-A']);
add('T0-SPIKE-E', '01', 1, ['T0-SPIKE-A']);
for (const t of T.values()) if (t.pre.delete('T0-SPIKE')) t.pre.add('T0-SPIKE-A');

// ---- D-079 fakes: owner tasks ---------------------------------------------------------------------------------------
add('TF-1', '01', 3.5, ['PI-01', 'T0-SPIKE-A']);
add('TF-2', '02', 3, ['TF-1']);
add('TF-4', '05', 1, ['TF-1']);
setEst('CUST-2', 3); setPre('CUST-2', ['TF-1', 'T0-SPIKE-A']); // CUST-2 "Test fakes" owns the customers fakes (was 1 d)

// ---- spike gating of existing tasks (D-080) --------------------------------------------------------------------------
addPre('PI-02', ['T0-SPIKE-D']);
addPre('PI-04', ['T0-SPIKE-D']);
addPre('PI-06', ['T0-SPIKE-B']);
addPre('PI-08', ['T0-SPIKE-E']);
addPre('PI-09', ['T0-SPIKE-D']);
addPre('TM-01', ['T0-SPIKE-C', 'T0-SPIKE-E', 'TF-1']);
addPre('TM-02', ['T0-SPIKE-B', 'PI-02']);
['LG-3', 'LG-5', 'LG-7'].forEach((id) => addPre(id, ['T0-SPIKE-D']));
['LG-6', 'LG-8', 'BILL-09', 'BILL-10'].forEach((id) => addPre(id, ['T0-SPIKE-C']));
addPre('BILL-08', ['T0-SPIKE-C', 'T0-SPIKE-D']);
addPre('CUST-16', ['T0-SPIKE-E']);
// D-083: check-perf-baseline.sh is delivered by TM-01 (+0.5 d) and used by these acceptance items
setEst('TM-01', 4.5);
['LG-14', 'CUST-16', 'BILL-29'].forEach((id) => addPre(id, ['TM-01']));

// ---- over-constrained entry tasks (R2B-003) -------------------------------------------------------------------------------
['LG-1', 'BILL-01', 'INV-1', 'NOT-1'].forEach((id) => setPre(id, ['PI-02']));
setPre('CUST-1', ['PI-02', 'PI-04']);

// ---- TF-1 consumers (identity/platform fakes) ------------------------------------------------------------------------------
const tf1 = [...range('LG-', 2, 14).filter((x) => x !== 'LG-13' && x !== 'LG-12'), ...range('CUST-', 3, 19), ...range('BILL-', 7, 26),
  ...range('INV-', 2, 9), ...range('NOT-', 1, 6)];
tf1.forEach((id) => { if (T.has(id)) addPre(id, ['TF-1']); });

// ---- R2B-003 undeclared prerequisites (verifier 2b s1.4); fake-motivated entries are re-pointed (D-079) ---------------------
const FAKE_CONSUMERS = new Set([...range('BILL-', 7, 26), 'INV-4', 'INV-5', 'INV-6', 'INV-8']);
const FAKE_MAP = { 'LG-2': 'TF-2', 'LG-3': 'TF-2', 'LG-5': 'TF-2', 'LG-7': 'TF-2', 'LG-9': 'TF-2', 'INV-7': 'TF-4', 'INV-4': 'TF-4',
  'PI-12': 'TF-1', 'PI-14': 'TF-1', 'PI-20': 'TF-1', 'CUST-12': 'CUST-2', 'CUST-19': 'CUST-2', 'CUST-9': 'CUST-2' };
const undeclared = {
  'PI-17': 'TM-06A', 'PI-18': 'TF-1', 'PI-19': 'TF-1', 'PI-16': 'TM-01', 'LG-4': 'PI-07', 'LG-6': 'PI-07 PI-10', 'LG-8': 'PI-07', 'LG-9': 'PI-07', 'LG-12': 'TM-06A', 'LG-13': 'TM-03 TM-04',
  'LG-14': 'PI-07', 'CUST-3': 'PI-07', 'CUST-13': 'PI-10', 'CUST-17': 'T0-SPIKE-E', 'CUST-15': 'TM-03 TM-04 TM-06A',
  'BILL-07': 'CUST-2 LG-7 PI-07', 'BILL-08': 'CUST-2 INV-7 LG-3 LG-5', 'BILL-10': 'CUST-2 INV-7', 'BILL-11': 'CUST-2 LG-3',
  'BILL-12': 'CUST-2 LG-3 LG-5 LG-7 PI-20', 'BILL-14': 'CUST-2 LG-3 LG-5 LG-7 PI-20', 'BILL-15': 'CUST-2 LG-3 LG-5 LG-7 PI-20',
  'BILL-16': 'CUST-2 LG-3 LG-5 LG-7 PI-20', 'BILL-17': 'CUST-2 LG-3 PI-20', 'BILL-18': 'CUST-2 LG-5',
  'BILL-19': 'CUST-2 LG-3 LG-5 LG-7 PI-20', 'BILL-20': 'CUST-2 LG-3 LG-5 LG-7 PI-20', 'BILL-21': 'CUST-2 LG-3 LG-5 LG-7 PI-20',
  'BILL-22': 'CUST-2 LG-2 PI-12 PI-20', 'BILL-23': 'CUST-2 PI-14', 'BILL-24': 'CUST-2 INV-7', 'BILL-25': 'INV-4 LG-9',
  'BILL-26': 'CUST-12 PI-20', 'BILL-28': 'TM-04 TM-05',
  'INV-2': 'PI-07', 'INV-4': 'CUST-2 LG-3', 'INV-5': 'LG-3', 'INV-6': 'CUST-2 LG-3', 'INV-8': 'CUST-19 CUST-9',
  'INV-9': 'BILL-08 BILL-12 CUST-17 PI-10', 'NOT-1': 'PI-07', 'NOT-6': 'BILL-08 BILL-11 BILL-12 PI-10',
  'TM-02': 'PI-02', 'TM-07': 'LG-12', 'TM-09': 'BILL-08 BILL-23 CUST-13 LG-6' };
for (const [id, list] of Object.entries(undeclared)) {
  const ps = list.split(' ').map((p) => (FAKE_CONSUMERS.has(id) && FAKE_MAP[p]) || p);
  addPre(id, ps);
}

addPre('LG-2', ['TF-2']); // first user of FakeLedgerDirectory
['INV-4', 'INV-5', 'INV-6'].forEach((id) => addPre(id, ['TF-2']));
['BILL-08', 'BILL-10', 'BILL-24', 'BILL-25'].forEach((id) => addPre(id, ['TF-4']));
['BILL-07', 'BILL-11', 'BILL-12', 'BILL-14', 'BILL-15', 'BILL-16', 'BILL-17', 'BILL-18', 'BILL-19', 'BILL-20', 'BILL-21', 'BILL-22',
  'BILL-23', 'BILL-24', 'BILL-25', 'BILL-26'].forEach((id) => addPre(id, ['TF-2']));
// LG-9 acceptance no longer reads golden-master/ledger/chart-*.json (fixtures are committed by LG-9 itself): no LG-9 -> LG-13 edge.

// ---- splits (R2B-006) ---------------------------------------------------------------------------------------------------------
const b27 = get('BILL-27'); T.delete('BILL-27');
add('BILL-27A', '04', 2.5, ['BILL-07', 'BILL-08', 'BILL-09', 'BILL-10', 'BILL-11', 'BILL-12', 'LG-4', 'LG-5', 'LG-7', 'CUST-7', 'CUST-11', 'INV-7', 'PI-10', 'T0-SPIKE-E']);
add('BILL-27B', '04', 3.5, ['BILL-27A', ...range('BILL-', 13, 26), 'BILL-31', 'CUST-13', 'LG-6', 'INV-6']);
for (const t of T.values()) if (t.pre.delete('BILL-27')) t.pre.add('BILL-27B');
const t6 = get('TM-06'); T.delete('TM-06');
add('TM-06A', '07', 5, ['TM-03', 'PI-02']);
add('TM-06B', '07', 4, ['TM-06A']);
for (const t of T.values()) if (t.pre.delete('TM-06')) t.pre.add('TM-06A');
setPre('TM-12', ['TM-06B', 'TM-11A']);
setPre('TM-15', ['TM-07', 'TM-08', 'TM-09', 'TM-06B']);
const t11 = get('TM-11'); T.delete('TM-11');
add('TM-11A', '07', 5, ['TM-01', 'BILL-27A', 'CUST-13', 'LG-6', 'PI-10']);
add('TM-11B', '07', 4, ['TM-11A', 'BILL-27B', 'CUST-17', 'INV-9', 'LG-14', 'NOT-6', 'PI-16']);
for (const t of T.values()) if (t.pre.delete('TM-11')) t.pre.add('TM-11A');
setPre('TM-13', ['TM-01', 'TM-11A']);
setPre('TM-14', ['TM-11A']);

// ---- new tasks ------------------------------------------------------------------------------------------------------------------
add('BILL-30', '04', 1.5, ['PI-02', 'BILL-01']);                         // R2A-003 billing mapping rows
add('BILL-31', '04', 3, ['BILL-01', 'TF-1', 'TF-2', 'CUST-2', 'TF-4', 'PI-07']); // D-078 ledger-reading facades

// ---- estimate adjustments for new contract methods (D-078) -------------------------------------------------------------------
setEst('CUST-6', 4.5); setEst('CUST-7', 4.5); setEst('LG-5', 4.5); setEst('INV-7', 3);

// ---- round 4 (99-verification-report-3) ---------------------------------------------------------------------------------------
// R3-001: E2E-BILL-* acceptance moved out of BILL-10/13/14/17/18/19/21/22/23; BILL-27A runs E2E-BILL-01 (print step) and -08,
//         BILL-27B runs E2E-BILL-14 (operator-entry approval of LG-8); E2E-BILL-11 reaches CUST-10A/10B/11 through CUST-13.
addPre('BILL-27A', ['BILL-23']);
addPre('BILL-27B', ['LG-8']);
// R3-004: acceptance tools come from ancestors (check-perf-baseline.sh from TM-01, QueryCountAssert from T0-SPIKE-E)
addPre('INV-9', ['TM-01']);
addPre('NOT-6', ['TM-01']);
addPre('BILL-08', ['T0-SPIKE-E']);
// R3-012: the owner task of every consumed fake is a direct prerequisite (07 s9.2)
['LG-3', 'LG-4', 'LG-5', 'LG-7', 'LG-9'].forEach((id) => addPre(id, ['TF-2']));
['INV-4', 'INV-7'].forEach((id) => addPre(id, ['TF-4']));
// R3-011: CUST-10 (6 d) -> CUST-10A plans: loans, funds, fund categories, recoveries (3 d) + CUST-10B concessions, async jobs (3 d)
const c10 = get('CUST-10'); T.delete('CUST-10');
add('CUST-10A', '03', 3, [...c10.pre]);
add('CUST-10B', '03', 3, ['CUST-10A', 'TF-1']);
for (const [id, t] of T) if (t.pre.delete('CUST-10')) t.pre.add(id === 'CUST-18' ? 'CUST-10A' : 'CUST-10B');
addPre('CUST-13', ['CUST-10A']);

// Shared-artefact owners (2026-11-18 brief audit, jira/brief-gaps.md G-15..G-31, D-098): a task that uses
// QueryCountAssert (T0-SPIKE-E), ModularityTests/AllowedEdgesTest (T0-SPIKE-B), the real EventPublisher in an
// integration test (PI-06), @Idempotent (PI-07), SpecCoverageTest (PI-16), MappingCoversSchemaIT (TM-06A) or the
// runAsPlatformAllowList rule (PI-04) depends on the owner. Applied without fake substitution.
const artefactEdges = {
  'BILL-01': 'T0-SPIKE-B', 'BILL-12': 'PI-07', 'BILL-23': 'PI-07', 'BILL-25': 'PI-07', 'BILL-27A': 'PI-16',
  'BILL-27B': 'PI-16', 'BILL-31': 'T0-SPIKE-E', 'BILL-08': 'PI-06', 'CUST-1': 'T0-SPIKE-B', 'CUST-4': 'PI-06',
  'CUST-5': 'PI-06 PI-07 T0-SPIKE-E', 'CUST-6': 'PI-06 T0-SPIKE-E', 'CUST-7': 'PI-06 T0-SPIKE-E', 'CUST-8': 'T0-SPIKE-E',
  'CUST-10A': 'PI-06', 'CUST-10B': 'PI-06', 'CUST-11': 'T0-SPIKE-E', 'CUST-19': 'T0-SPIKE-E',
  'INV-1': 'T0-SPIKE-B', 'INV-3': 'PI-04 PI-07', 'INV-4': 'PI-06', 'INV-6': 'PI-06', 'INV-8': 'PI-06', 'INV-9': 'TM-06A',
  'LG-3': 'PI-06', 'LG-4': 'PI-06', 'LG-8': 'PI-06', 'LG-10': 'PI-16', 'NOT-1': 'T0-SPIKE-B', 'PI-01': 'T0-SPIKE-B',
  'PI-08': 'PI-07 PI-06', 'TM-11A': 'PI-16',
  // D-098 brief-gap edges (all tier 2, acyclic): G-12, G-18, G-27, TM-10 contract rules need PI-10
  'TM-07': 'TM-05', 'TM-11B': 'TM-05 TM-07 TM-08 PI-17', 'TM-14': 'TM-08', 'TM-06B': 'TM-07', 'LG-13': 'TM-05 TM-09',
  'CUST-18': 'CUST-12 T0-SPIKE-E', 'TM-10': 'PI-10 TM-01',
  // D-098 base classes AbstractIntegrationTest/AbstractE2ETest (TF-1) are used by PI-10 and its successors
  'PI-10': 'TF-1',
  // D-098 JaCoCo gates of D-039 are configured by PI-01; BILL-06 asserts them
  'BILL-06': 'PI-01',
  // PI-02 applies the V3 changes recorded by spike C (S0-9)
  'PI-02': 'T0-SPIKE-C',
  // PI-03 uses the Hibernate converter API recorded by spike D (S0-16)
  'PI-03': 'T0-SPIKE-D',
  // reference audit 2026-11-17: artefacts used from tasks that were not ancestors
  'PI-09': 'PI-03', 'BILL-28': 'BILL-23', 'BILL-11': 'PI-07 PI-06',
  // 2026-11-17: idempotent endpoints need @Idempotent (PI-07)
  'BILL-14': 'PI-07', 'BILL-15': 'PI-07', 'BILL-16': 'PI-07', 'BILL-18': 'PI-07', 'BILL-19': 'PI-07', 'BILL-20': 'PI-07', 'BILL-21': 'PI-07', 'BILL-24': 'PI-07', 'TM-02': 'BILL-08',
};
for (const [id, list] of Object.entries(artefactEdges)) addPre(id, list.split(' '));

// ==== Softwater 3.0 (PI3-00, spec 11 §0 "What the rewritten task-dag.js does") ===================================
// Step 1 above is the v2 effective graph, unchanged. Steps 2-4 below apply the disposition, add the 3.0 cards parsed
// from §7 of every slice spec in sw3-slices.csv, check the executable graph and write the outputs.
const STEP1 = new Map([...T].map(([id, t]) => [id, new Set(t.pre)]));
const csvRows = (file) => {
  const text = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r/g, '');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [h, ...rest] = rows.filter((r) => r.length > 1);
  return rest.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] || ''])));
};
const ID_RE = /^[A-Z][A-Z0-9]*-[0-9A-Z]+(\.\d+)?$/;
const DISP = new Map(csvRows('sw3-task-disposition.csv').map((r) => [r.task_id, r]));
const HELD_BASE = csvRows('sw3-held-baseline.csv');
const SLICES = csvRows('sw3-slices.csv');
const CARD_MS = new Map(csvRows('sw3-card-milestones.csv').map((r) => [r.card, r]));

// gate (finding R10-3): every baseline card has a per-id KEEP/AMEND/WITHDRAWN row
for (const b of HELD_BASE) {
  const d = DISP.get(b.card);
  if (!d || !['KEEP', 'AMEND', 'WITHDRAWN'].includes(d.disposition)) fail(`held baseline card ${b.card} has no per-id KEEP/AMEND/WITHDRAWN row`);
}
for (const [id, d] of DISP) if (d.disposition === 'HELD') fail(`${id} is still HELD: its owning slice is not written`);
// every frozen-baseline owner is a slice key (finding PT-R1-2; a HELD row is refused above, so no HELD row survives)
const SLICE_KEYS = new Set(SLICES.map((s) => s.slice));
for (const b of HELD_BASE) if (!SLICE_KEYS.has(b.owning_slice)) fail(`held baseline card ${b.card}: owning slice '${b.owning_slice}' is not a slice of sw3-slices.csv`);

// step 3 first parse: the 3.0 cards of every WRITTEN slice (§7 table: | Id | Title | Est. (d) | Prerequisites |)
const NEW = new Map(); // id -> {spec, est, pre:[], title, inputs:[]}
const S3SPEC = new Map();
for (const sl of SLICES) {
  if (sl.status !== 'WRITTEN') fail(`slice ${sl.slice} is ${sl.status}; task-dag.csv is regenerated only after every slice is written`);
  const num = sl.spec_file.slice(0, 2);
  const lines = fs.readFileSync(path.join(dir, sl.spec_file), 'utf8').replace(/\r/g, '').split('\n');
  const from = lines.findIndex((l) => /^## 7\. Task cards/.test(l));
  const to = lines.findIndex((l, i) => i > from && /^## 8\./.test(l));
  if (from < 0 || to < 0) fail(`${sl.spec_file}: no §7 Task cards section`);
  for (const l of lines.slice(from, to)) {
    const m = l.match(/^\| ([A-Z][A-Z0-9]*-[0-9A-Z]+) \| (.*) \| ([\d.]+) \| (.*?) \|\s*$/);
    if (!m) continue;
    if (NEW.has(m[1]) || T.has(m[1]) && !DISP.has(m[1])) fail(`duplicate 3.0 card ${m[1]}`);
    const pre = [], inputs = [];
    for (const tok of m[4].split(/[,;]/).map((x) => x.trim()).filter((x) => x && x !== 'none')) (ID_RE.test(tok) ? pre : inputs).push(tok);
    // a non-id prerequisite is a client input; it must be bound as the card's needs (sw3-card-milestones.csv)
    if (inputs.length && !(CARD_MS.get(m[1]) || {}).needs) fail(`${m[1]}: client input "${inputs.join('; ')}" in §7 but no needs in sw3-card-milestones.csv`);
    NEW.set(m[1], { spec: num, est: Number(m[3]), pre, title: m[2], inputs });
    S3SPEC.set(m[1], sl.spec_file);
  }
}

// step 2: apply the disposition to the step-1 graph
const WITHDRAWN = new Set([...DISP].filter(([, d]) => d.disposition === 'WITHDRAWN').map(([id]) => id));
for (const id of WITHDRAWN) T.delete(id);
for (const [id, t] of T) {
  for (const p of [...t.pre]) {
    if (!WITHDRAWN.has(p)) continue;
    t.pre.delete(p);
    const rb = (DISP.get(p).replaced_by || '').split(/\s+/).filter(Boolean);
    for (const r of rb) { if (!NEW.has(r) && !T.has(r)) fail(`${id}: ${p} is replaced by ${r}, which is not a card`); t.pre.add(r); }
  }
}
// AMEND cards gain the prerequisites their 3.0 spec names (spec 11 §0 "Amended": PI-02, PI-03 and TF-1 gain PI3-01)
const AMEND_PRE = { 'PI-02': ['PI3-01'], 'PI-03': ['PI3-01'], 'TF-1': ['PI3-01'], 'PI-05': ['TF-1'] };
for (const [id, list] of Object.entries(AMEND_PRE)) {
  if ((DISP.get(id) || {}).disposition !== 'AMEND') fail(`${id}: extra prerequisites need an AMEND row`);
  addPre(id, list);
}
for (const [id] of T) if (!DISP.has(id) && !['TM-00', 'TM-01', 'TM-03'].includes(id)) {
  // cards with no disposition row are kept only when a 3.0 spec keeps them (spec 26 §0: TM-00, TM-01, TM-03)
  fail(`${id}: retained v2 card without a disposition row`);
}

// re-adopted baseline cards (KEEP/AMEND in the frozen baseline) must be in their owning slice's §7 table, which gives
// their edges; their step-1 edges are dropped, so the retained-edge check skips them (spec 11 §0; finding PT-R1-1)
const READOPTED = new Set();
for (const b of HELD_BASE) {
  if (!['KEEP', 'AMEND'].includes(DISP.get(b.card).disposition)) continue;
  const own = SLICES.find((s) => s.slice === b.owning_slice);
  if (!NEW.has(b.card) || S3SPEC.get(b.card) !== own.spec_file) fail(`re-adopted ${b.card} is not in the §7 table of its owner ${own.spec_file}`);
  READOPTED.add(b.card);
  T.delete(b.card);
}
// step 3: add the 3.0 cards
for (const [id, n] of NEW) add(id, n.spec, n.est, n.pre);

// checks on the executable graph (spec 11 §0)
for (const [id, t] of T) for (const p of t.pre) {
  if (WITHDRAWN.has(p)) fail(`${id}: prerequisite ${p} is WITHDRAWN`);
  if (!T.has(p)) fail(`${id}: unknown prerequisite ${p}`);
}
for (const [id, pre] of STEP1) {
  if (!T.has(id) || READOPTED.has(id)) continue;
  for (const p of pre) if (!T.get(id).pre.has(p) && !WITHDRAWN.has(p)) fail(`${id}: lost the retained edge to ${p}`);
}
for (const id of CARD_MS.keys()) if (!T.has(id)) fail(`sw3-card-milestones.csv names ${id}, which is not in the executable graph`);

// ---- validation and earliest finish -------------------------------------------------------------------------------------------
for (const [id, t] of T) for (const p of t.pre) if (!T.has(p)) fail(`${id}: unknown prerequisite ${p}`);
const ef = new Map(); const state = new Map();
function visit(id, stack) {
  if (ef.has(id)) return ef.get(id);
  if (state.get(id) === 1) fail('cycle: ' + [...stack, id].join(' -> '));
  state.set(id, 1);
  const t = T.get(id); let start = 0;
  for (const p of t.pre) start = Math.max(start, visit(p, [...stack, id]));
  const v = Math.round((start + t.est) * 100) / 100;
  ef.set(id, v); state.set(id, 2); return v;
}
for (const id of T.keys()) visit(id, []);
const order = [...T.keys()].sort((a, b) => ef.get(a) - ef.get(b) || a.localeCompare(b, 'en', { numeric: true }));
const specOrder = ['01', '02', '03', '04', '05', '07', ...Array.from({ length: 17 }, (_, i) => String(11 + i))];
order.sort((a, b) => specOrder.indexOf(T.get(a).spec) - specOrder.indexOf(T.get(b).spec) || a.localeCompare(b, 'en', { numeric: true }));
const out = ['task_id,spec,estimate_days,prerequisites,earliest_finish_day'];
for (const id of order) { const t = T.get(id); out.push([id, t.spec, t.est, [...t.pre].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(' '), ef.get(id)].join(',')); }
fs.writeFileSync(path.join(dir, 'task-dag.csv'), out.join('\n') + '\n');
// task-dag.hash: SHA-256 over every input of the graph and of the planner (spec 11 §0 step 4); ready.js compares it
fs.writeFileSync(path.join(dir, 'task-dag.hash'), require('./dag-hash').dagHash() + '\n');

// ---- fakes.csv (D-079) --------------------------------------------------------------------------------------------------------------
const fakes = [
  ['platform', 'TF-1', ['EventPublisher', 'TenantContext', 'BusinessClock:MutableBusinessClock', 'FileStorage', 'SecretCipher', 'AuditLog', 'PrincipalLoader', 'OrgResolver', 'PrincipalEnricher', 'TaskRetryHandler', 'ExternalEventSink']],
  ['identity', 'TF-1', ['OrgQuery', 'UserApi', 'RoleQuery', 'GeographyQuery', 'BillPrintQuery', 'CashAccountQuery', 'ExpenseCategoryQuery', 'IncomeAccountQuery', 'ComplaintMetadataQuery', 'GeographyReferenceGuard']],
  ['ledger', 'TF-2', ['PostingApi', 'BalanceQuery', 'StatementQuery', 'PeriodApi', 'ReferenceSequenceApi', 'AccountRegistryApi', 'ChartOfAccountQuery', 'ProfitAndLossQuery', 'LedgerDirectory']],
  ['customers', 'CUST-2', ['ConnectionQuery', 'TariffQuery', 'ReadingQuery', 'ChargePlanQuery', 'ChargePlanPosting', 'PartyQuery', 'MeterReadingApi', 'ConnectionLifecycleApi', 'ConnectionSelectionApi', 'ComplaintMeterApi']],
  ['inventory', 'TF-4', ['InvoiceBillingApi', 'GrnSummaryApi']]];
// 3.0: a fake whose v2 owner is WITHDRAWN is owned by the card that replaces the owner (spec 11 §0: CUST-2's fakes by
// C2-01; TF-2's by L3-01); TF-4's two fakes go to the cards that remove their contracts (spec 15 §6, spec 20 §6).
const FAKE_OWNER_3 = { 'TF-4:InvoiceBillingApi': 'IN5-01', 'TF-4:GrnSummaryApi': 'IV10-01' };
const fo = ['fake,interface,defining_module,owner_task,package,path'];
for (const [m, owner0, list] of fakes) for (const e of list) {
  const [iface, name] = e.includes(':') ? e.split(':') : [e, 'Fake' + e];
  let owner = owner0;
  if (WITHDRAWN.has(owner0)) {
    owner = FAKE_OWNER_3[`${owner0}:${iface}`] || (DISP.get(owner0).replaced_by || '').split(/\s+/).filter(Boolean)[0];
    if (!owner || !T.has(owner)) fail(`fake ${name}: owner ${owner0} is withdrawn and has no replacing card`);
  }
  fo.push([name, iface, m, owner, `com.softwater.${m}.testfixtures`, `app/src/testFixtures/java/com/softwater/${m}/testfixtures/${name}.java`].join(','));
}
// 3.0 fakes (spec 11 §6 item 12, rev 23): specs/sw3-fakes.csv (fake,interface,defining_module,owner_task,action) adds the
// fakes each 3.0 contract card creates and removes the fakes of the contracts it deletes; owner_task of a REMOVE row is
// the card that deletes it. Every fake name is unique; an ADD owner and a REMOVE card must be executable cards.
for (const r of csvRows('sw3-fakes.csv')) {
  if (!T.has(r.owner_task)) fail(`sw3-fakes.csv ${r.fake}: card ${r.owner_task} is not in the executable graph`);
  const at = fo.findIndex((l) => l.split(',')[0] === r.fake);
  if (r.action === 'REMOVE') {
    if (at < 0) fail(`sw3-fakes.csv: REMOVE ${r.fake}, which is not a fake`);
    fo.splice(at, 1);
  } else if (r.action === 'ADD') {
    if (at >= 0) fail(`sw3-fakes.csv: ADD ${r.fake}, which already exists`);
    const m = r.defining_module;
    fo.push([r.fake, r.interface, m, r.owner_task, `com.softwater.${m}.testfixtures`, `app/src/testFixtures/java/com/softwater/${m}/testfixtures/${r.fake}.java`].join(','));
  } else fail(`sw3-fakes.csv ${r.fake}: action '${r.action}' is not ADD or REMOVE`);
}
fs.writeFileSync(path.join(dir, 'fakes.csv'), fo.join('\n') + '\n');

// ---- report -------------------------------------------------------------------------------------------------------------------------
const sum = {}; for (const t of T.values()) sum[t.spec] = (sum[t.spec] || 0) + t.est;
const total = Object.values(sum).reduce((a, b) => a + b, 0);
let last = [...ef.entries()].sort((a, b) => b[1] - a[1])[0];
const chain = []; let cur = last[0];
while (cur) { chain.unshift(cur); const ps = [...T.get(cur).pre]; cur = ps.sort((a, b) => ef.get(b) - ef.get(a))[0]; }
console.log(`tasks ${T.size}, total ${total} d, by spec ${JSON.stringify(sum)}`);
console.log(`critical path ${last[1]} d: ${chain.join(' -> ')}`);
console.log(`fakes ${fo.length - 1}`);
