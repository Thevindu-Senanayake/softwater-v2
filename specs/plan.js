#!/usr/bin/env node
// Softwater v2 delivery planner: deterministic list-scheduling simulation (specs/08-delivery-plan.md section 2).
// Usage: node specs/plan.js            -> prints the summary only
//        node specs/plan.js --write    -> also writes jira/plan.csv, jira/epics.yml and fills the GENERATED blocks
//                                         of specs/08-delivery-plan.md
// Inputs: specs/task-dag.csv (single source of ids, estimates, prerequisites; never modified here, D-091).
// Pure Node, no dependencies. Same inputs => byte-identical outputs.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WRITE = process.argv.includes('--write');

// ---------------------------------------------------------------- capacity assumptions (DEFAULT-NEEDS-HUMAN, tech lead)
const CAP = {
  start: '2026-11-17',            // first working day of the simulation (day 0.00 = start of this date)
  streams: 6,                     // parallel Claude Code implementer streams (A..F)
  reviewers: 2,                   // human reviewers (their latency is inside FACTOR)
  factor: 1.3,                    // calendar working days per ideal day
  holidays: ['2026-12-24', '2026-12-25', '2027-01-01'],
  freeze: '2026-12-29',           // code freeze = end of this working day; tier-1 v2 work must finish by then
  rc: '2026-12-31',               // release candidate date
  tier2Start: '2027-01-04',       // earliest start of tier-2 work in the projection
  v1Stream: 'F',                  // the v1 stabilization tasks are pinned to this stream from day 0
};
const STREAM_NAMES = 'ABCDEFGHIJ'.slice(0, CAP.streams).split('');

// ---------------------------------------------------------------- calendar
const isoOf = d => d.toISOString().slice(0, 10);
const HOL = new Set(CAP.holidays);
const WD = []; // working-day index -> ISO date
{
  const d = new Date(CAP.start + 'T00:00:00Z');
  while (WD.length < 400) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !HOL.has(isoOf(d))) WD.push(isoOf(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
}
const idxOf = iso => { const i = WD.indexOf(iso); if (i < 0) throw new Error('not a working day ' + iso); return i; };
const EPS = 1e-9;
const r6 = x => Math.round(x * 1e6) / 1e6;
const startDate = t => WD[Math.floor(t + EPS)];
const finishDate = t => WD[Math.max(0, Math.ceil(t - EPS) - 1)];
const FREEZE_T = idxOf(CAP.freeze) + 1;      // end of the freeze day
const TIER2_T = idxOf(CAP.tier2Start);

const SPRINTS = [
  ['S1', '2026-11-16', '2026-11-22'], ['S2', '2026-11-23', '2026-11-29'], ['S3', '2026-11-30', '2026-12-06'],
  ['S4', '2026-12-07', '2026-12-13'], ['S5', '2026-12-14', '2026-12-20'], ['S6', '2026-12-21', '2026-12-27'],
  ['S7', '2026-12-28', '2026-12-31'],
];
// post-RC sprints for the tier-2 PROJECTION (weekly, Monday-Sunday); re-planned at the RC go/no-go (REL-04, 08 s10)
const SPRINTS2 = [];
{ const d = new Date(CAP.tier2Start + 'T00:00:00Z'); for (let n = 8; n <= 17; n++) { const a = isoOf(d); d.setUTCDate(d.getUTCDate() + 6); SPRINTS2.push(['S' + n, a, isoOf(d)]); d.setUTCDate(d.getUTCDate() + 1); } }
const ALL_SPRINTS = [...SPRINTS, ...SPRINTS2];
const sprintOf = iso => { const s = ALL_SPRINTS.find(([, a, b]) => iso >= a && iso <= b); return s ? s[0] : 'BACKLOG'; };
const sprintEnd = sp => { const s = SPRINTS.find(x => x[0] === sp); let last = null; for (const d of WD) if (d >= s[1] && d <= s[2]) last = d; return last; };
const sprintWorkdays = sp => { const s = SPRINTS.find(x => x[0] === sp); return WD.filter(d => d >= s[1] && d <= s[2]); };

// ---------------------------------------------------------------- tasks
const csv = fs.readFileSync(path.join(ROOT, 'specs', 'task-dag.csv'), 'utf8').trim().split(/\r?\n/);
const H = csv[0].split(',');
const T = new Map();
const ORDER = [];
for (const line of csv.slice(1)) {
  const c = line.split(',');
  const o = Object.fromEntries(H.map((h, i) => [h, c[i]]));
  const id = o.task_id;
  T.set(id, { id, spec: o.spec, est: Number(o.estimate_days), pre: (o.prerequisites || '').split(/\s+/).filter(Boolean),
    ef: Number(o.earliest_finish_day), kind: 'dag' });
  ORDER.push(id);
}
const DAG_COUNT = ORDER.length;
const DAG_DAYS = ORDER.reduce((s, id) => s + T.get(id).est, 0);

// v1 stabilization stream (epic SW-1), run on the v1 repository, pinned to stream F in this order.
const V1 = [
  ['V1-01', 0.5, [], 'Untrack committed .env files, add secret scanning; credential rotation is gate HG-8'],
  ['V1-02', 1.0, ['V1-01'], 'Turn off TypeORM synchronize on all six module connections'],
  ['V1-03', 0.5, ['V1-02'], 'Slow query logging and a query-time baseline for production v1'],
  ['V1-04', 2.0, ['V1-02'], 'Serialize ledger_trigger transactionId and ledger_balance updates'],
  ['V1-05', 0.5, ['V1-04'], 'LedgerRepository.saveAll: one otherId UPDATE per call instead of one per pair'],
  ['V1-06', 1.0, ['V1-05'], 'BillService.create: bounded concurrency and awaited runner start'],
  ['V1-07', 0.5, [], 'BillConsumer: singleton scope instead of Scope.REQUEST'],
  ['V1-08', 0.5, ['V1-01'], 'CORS allow-list from env and per-route request timeouts'],
];
for (const [id, est, pre, summary] of V1) { T.set(id, { id, est, pre, kind: 'v1', summary }); ORDER.push(id); }

// release tasks (epic SW-10). simPre = tasks the simulation waits for (documented as Preconditions in the briefs).
const REL = [
  ['REL-01', 1.0, [], ['TM-00'], 'RC readiness: rc-verify script and release checklist'],
  ['REL-02', 0.5, ['REL-01'], null, 'RC cut: code freeze, release branch, tag v2.0.0-rc1, build artefact'],
  ['REL-03', 1.0, ['REL-02'], null, 'RC verification run of all gates on the tagged build'],
  ['REL-04', 0.5, ['REL-03'], null, 'Go/no-go meeting for the RC (human gate HG-9)'],
];
for (const [id, est, pre, simPre, summary] of REL) { T.set(id, { id, est, pre, simPre, kind: 'rel', summary }); ORDER.push(id); }
const simPre = t => (t.simPre ? [...t.pre, ...t.simPre] : t.pre);

// ---------------------------------------------------------------- epics
const EPICS = {
  'SW-1': 'v1 Stabilization', 'SW-2': 'v2 Platform and Identity', 'SW-3': 'v2 Testing and Golden-Master Harness',
  'SW-4': 'v2 Ledger', 'SW-5': 'v2 Customers', 'SW-6': 'v2 Inventory and Notifications', 'SW-7': 'v2 Billing and Bill Run',
  'SW-8': 'v2 Data Migration and Reconciliation', 'SW-9': 'v2 Shadow Run, Verification and Architecture Conformance',
  'SW-10': 'v2 Release Candidate and Cutover',
};
function epicOf(id) {
  if (/^V1-/.test(id)) return 'SW-1';
  if (/^REL-/.test(id)) return 'SW-10';
  if (/^(T0-SPIKE-|PI-)/.test(id) || id === 'TF-1') return 'SW-2';
  if (/^LG-/.test(id) || id === 'TF-2') return 'SW-4';
  if (/^CUST-/.test(id)) return 'SW-5';
  if (/^(INV-|NOT-)/.test(id) || id === 'TF-4') return 'SW-6';
  if (/^BILL-/.test(id)) return 'SW-7';
  if (['TM-06A', 'TM-06B', 'TM-07', 'TM-08'].includes(id)) return 'SW-8';
  if (['TM-11A', 'TM-11B', 'TM-12', 'TM-13', 'TM-14'].includes(id)) return 'SW-9';
  if (id === 'TM-15') return 'SW-10';
  if (/^TM-/.test(id)) return 'SW-3';
  throw new Error('no epic for ' + id);
}

// ---------------------------------------------------------------- gates (D-092, D-083, D-075)
const EXT = {
  'EXT-1': { what: 'anonymised v1 MySQL snapshot', owner: 'ops lead', tasks: ['TM-03', 'TM-04', 'TM-05', 'TM-09', 'LG-13', 'CUST-15', 'BILL-28', 'INV-9', 'PI-17'] },
  'EXT-2': { what: 'runnable v1 sandbox with libfaketime', owner: 'ops lead', tasks: ['TM-04', 'TM-05'] },
  'EXT-3': { what: 'recorded v1 HTTP traffic', owner: 'ops lead', tasks: ['TM-10'] },
  'EXT-4': { what: 'v1 performance baseline on dataset M', owner: 'ops lead', tasks: ['TM-12'] },
  'EXT-5': { what: 'staging environment', owner: 'ops lead', tasks: ['TM-14'] },
  'EXT-6': { what: 'finance sign-off of GM-S03, GM-S04, GM-S05, GM-S12, GM-S18, GM-S31, GM-S36', owner: 'finance lead', tasks: ['TM-05'] },
};
const HG = {
  'HG-1': { task: 'LG-14', approver: 'tech lead', what: 'first ledger perf baseline is representative' },
  'HG-2': { task: 'PI-16', approver: 'tech lead', what: 'every spec-01 verification finding closed or deferred' },
  'HG-3': { task: 'BILL-29', approver: 'tech lead and finance lead', what: 'spec-04 STOP-AND-ASK rows answered; billing perf baseline' },
  'HG-4': { task: 'TM-05', approver: 'finance lead', what: 'sign-off of seven GM scenarios (EXT-6)' },
  'HG-5': { task: 'TM-13', approver: 'tech lead', what: 'accepted security risks of the release' },
  'HG-6': { task: 'TM-14', approver: 'ops lead', what: 'restore drill executed in staging (EXT-5)' },
  'HG-7': { task: 'TM-15', approver: 'product owner and tech lead', what: 'cutover go/no-go checklist of 07 s5.4' },
  'HG-8': { task: 'V1-01', approver: 'ops lead', what: 'production and dev credentials found in git are rotated (new, this plan)', plan: true },
  'HG-9': { task: 'REL-04', approver: 'product owner and tech lead', what: 'RC go/no-go decision (new, this plan)', plan: true },
};
const HARD_T2 = { 'TM-15': 'cutover tier by D-046/D-075 (07 card says tier 2)' };
const gateReason = new Map();
for (const [e, v] of Object.entries(EXT)) for (const id of v.tasks) gateReason.set(id, [...(gateReason.get(id) || []), e]);
for (const [h, v] of Object.entries(HG)) if (!v.plan) gateReason.set(v.task, [...(gateReason.get(v.task) || []), h]);

// ---------------------------------------------------------------- graph helpers
for (const id of ORDER) for (const p of simPre(T.get(id))) if (!T.has(p)) throw new Error(`${id}: unknown prerequisite ${p}`);
const children = new Map(ORDER.map(id => [id, []]));
for (const id of ORDER) for (const p of simPre(T.get(id))) children.get(p).push(id);
function topo() {
  const indeg = new Map(ORDER.map(id => [id, simPre(T.get(id)).length]));
  const q = ORDER.filter(id => indeg.get(id) === 0); const out = [];
  while (q.length) { const id = q.shift(); out.push(id); for (const c of children.get(id)) { indeg.set(c, indeg.get(c) - 1); if (!indeg.get(c)) q.push(c); } }
  if (out.length !== ORDER.length) throw new Error('cycle in task graph');
  return out;
}
const TOPO = topo();
const TOPO_IX = new Map(TOPO.map((id, i) => [id, i]));
function descendants(set) {
  const out = new Set(); const st = [...set];
  while (st.length) { const x = st.pop(); for (const c of children.get(x)) if (!out.has(c)) { out.add(c); st.push(c); } }
  return out;
}
// priority: longest remaining chain of ideal days (task included), then smaller topological index
const tail = new Map();
for (const id of [...TOPO].reverse()) tail.set(id, T.get(id).est + Math.max(0, ...children.get(id).map(c => tail.get(c))));
const prio = (a, b) => (tail.get(b) - tail.get(a)) || (TOPO_IX.get(a) - TOPO_IX.get(b));

// ---------------------------------------------------------------- list scheduler
// fixed: Map id -> {start, finish, stream} already placed; pool: ids to place; release: earliest start
function schedule(pool, fixed, release, streamFree) {
  const res = new Map(fixed);
  const free = { ...streamFree };
  const todo = new Set(pool);
  const relOf = id => Math.max(release, taskRelease.get(id) || 0);
  while (todo.size) {
    const ready = t => [...todo].filter(id => simPre(T.get(id)).every(p => res.has(p) && res.get(p).finish <= t + EPS) && relOf(id) <= t + EPS);
    const tFree = Math.min(...STREAM_NAMES.map(s => free[s]));
    let t = Math.max(tFree, release);
    let cand = ready(t);
    while (!cand.length) {
      const next = [...res.values()].map(r => r.finish).concat([...todo].map(relOf)).filter(f => f > t + EPS);
      if (!next.length) throw new Error('deadlock: ' + [...todo].join(' '));
      t = Math.min(...next); cand = ready(t);
    }
    cand.sort(prio);
    const id = cand[0];
    const stream = STREAM_NAMES.find(s => free[s] <= t + EPS);
    const dur = r6(T.get(id).est * CAP.factor);
    res.set(id, { start: r6(t), finish: r6(t + dur), stream });
    free[stream] = r6(t + dur);
    todo.delete(id);
  }
  return { res, free };
}

const taskRelease = new Map(); // id -> earliest start set by the fill-up step (phase 1 only)

// phase 0: the v1 stream, sequential on stream F from day 0
const fixed0 = new Map();
let tv = 0;
for (const [id] of V1) { const d = r6(T.get(id).est * CAP.factor); fixed0.set(id, { start: tv, finish: r6(tv + d), stream: CAP.v1Stream }); tv = r6(tv + d); }
const free0 = Object.fromEntries(STREAM_NAMES.map(s => [s, s === CAP.v1Stream ? tv : 0]));

// phase 1: tier-1 candidates, iterated until every candidate finishes by the freeze
const gated = new Set([...gateReason.keys(), ...Object.keys(HARD_T2)]);
const gatedClosure = new Set([...gated, ...descendants(gated)]);
let cand = new Set(ORDER.filter(id => (T.get(id).kind === 'dag' || id === 'REL-01') && !gatedClosure.has(id)));
const capacityDeferred = new Map(); // id -> finish date in the iteration where it was dropped
let p1, iterations = 0;
for (;;) {
  iterations++;
  p1 = schedule(cand, fixed0, 0, free0);
  const late = [...cand].filter(id => p1.res.get(id).finish > FREEZE_T + EPS);
  if (!late.length) break;
  for (const id of late) capacityDeferred.set(id, finishDate(p1.res.get(id).finish));
  const drop = new Set([...late, ...descendants(new Set(late))]);
  cand = new Set([...cand].filter(id => !drop.has(id)));
}
// fill-up: re-admit deferred tasks one at a time (TM-00 and REL-01 first, then by priority) when the whole
// candidate set still finishes by the freeze. A re-admitted task gets the earliest release time (0 or the finish
// time of an already placed task, ascending) at which it fits without delaying anything past the freeze; this
// avoids list-scheduling anomalies where a low-priority task blocks a stream that a critical task needs.
// Repeat until no task can be added. Deterministic local improvement.
const fits = s => [...s.res.entries()].every(([id, r]) => T.get(id).kind === 'v1' || r.finish <= FREEZE_T + EPS);
// RC value slice first (D-098): readings entry, connection receipts and bill print/read APIs are re-admitted before
// pure critical-path fillers, so the RC can enter readings, bill, take payment and print.
const FIRST = ['TM-00', 'REL-01', 'BILL-11', 'BILL-12', 'BILL-23'];
for (let added = true; added;) {
  added = false;
  const ok = id => simPre(T.get(id)).every(p => cand.has(p) || T.get(p).kind === 'v1');
  const back = ORDER.filter(id => (T.get(id).kind === 'dag' || id === 'REL-01') && !gatedClosure.has(id) && !cand.has(id) && ok(id))
    .sort((a, b) => ((FIRST.includes(b) ? 1 : 0) - (FIRST.includes(a) ? 1 : 0)) || (FIRST.indexOf(a) - FIRST.indexOf(b)) || prio(a, b));
  for (const id of back) {
    if (!ok(id)) continue;
    const trial = new Set([...cand, id]);
    const dur = T.get(id).est * CAP.factor;
    const rels = [0, ...new Set([...p1.res.values()].map(r => r.finish))].filter(x => x + dur <= FREEZE_T + EPS).sort((a, b) => a - b);
    for (const rel of rels) {
      taskRelease.set(id, rel);
      const s = schedule(trial, fixed0, 0, free0);
      if (fits(s)) { cand = trial; p1 = s; added = true; iterations++; break; }
      taskRelease.delete(id);
    }
    if (added && FIRST.includes(id)) break; // re-sort so the next FIRST task is tried before any filler
  }
}
if (!cand.has('REL-01') && !process.env.DBG) throw new Error('REL-01 does not fit before the freeze');
// fixed-date release tasks after the freeze (not factored: calendar-bound)
const relStream = 'A';
const fixed1 = new Map(p1.res);
fixed1.set('REL-02', { start: FREEZE_T, finish: FREEZE_T + 0.5, stream: relStream });
fixed1.set('REL-03', { start: FREEZE_T + 0.5, finish: FREEZE_T + 1.5, stream: relStream });
fixed1.set('REL-04', { start: FREEZE_T + 1.5, finish: FREEZE_T + 2.0, stream: relStream });
const tier1 = new Set([...cand, ...V1.map(v => v[0]), 'REL-02', 'REL-03', 'REL-04']);

// phase 2: tier-2 projection from tier2Start on all streams
const pool2 = ORDER.filter(id => !tier1.has(id));
const free2 = Object.fromEntries(STREAM_NAMES.map(s => [s, TIER2_T]));
const p2 = schedule(pool2, fixed1, TIER2_T, free2);
const S = p2.res;

// tier-2 reasons
function reasonOf(id) {
  if (tier1.has(id)) return '';
  const r = [];
  if (HARD_T2[id]) r.push(HARD_T2[id]);
  if (gateReason.has(id)) r.push('needs ' + gateReason.get(id).join(', ') + ' before RC');
  if (!r.length) {
    const t2pre = simPre(T.get(id)).filter(p => !tier1.has(p));
    if (capacityDeferred.has(id) && !t2pre.length) r.push(`capacity: simulated finish ${capacityDeferred.get(id)} is after the ${CAP.freeze} freeze`);
    else if (t2pre.length) {
      const g = t2pre.filter(p => gatedClosure.has(p));
      r.push('depends on tier-2 ' + (g.length ? g : t2pre).join(', '));
    } else r.push('capacity');
  }
  return r.join('; ');
}

// ---------------------------------------------------------------- derived numbers
const rows = ORDER.map(id => {
  const t = T.get(id); const s = S.get(id); const tier = tier1.has(id) ? 1 : 2;
  const fin = finishDate(s.finish);
  const sprint = sprintOf(fin);
  if (tier === 2 && !SPRINTS2.some(x => x[0] === sprint)) throw new Error(`tier-2 ${id} finishes ${fin} outside the post-RC sprints`);
  const due = tier === 1 ? (fin <= CAP.rc && sprintEnd(sprint) < fin ? fin : sprintEnd(sprint)) : fin; // tier 2: projected finish
  return { id, epic: epicOf(id), tier, sprint, due, stream: s.stream, start: s.start, finish: s.finish,
    startDate: startDate(s.start), finishDate: fin, est: t.est, kind: t.kind, reason: reasonOf(id) };
});
const R = new Map(rows.map(r => [r.id, r]));
// invariants
if (!process.env.DBG) for (const r of rows) for (const p of simPre(T.get(r.id))) {
  const q = R.get(p);
  if (r.tier === 1 && q.tier === 2) throw new Error(`tier-1 ${r.id} depends on tier-2 ${p}`);
  if (q.finish > r.start + EPS) throw new Error(`${r.id} starts before ${p} finishes`);
  if (r.tier === 1 && q.due > r.due) throw new Error(`${p} due after dependant ${r.id}`);
}
if (!process.env.DBG) for (const s of STREAM_NAMES) {
  const xs = rows.filter(r => r.stream === s).sort((a, b) => a.start - b.start);
  for (let i = 1; i < xs.length; i++) if (xs[i].start < xs[i - 1].finish - EPS) throw new Error(`stream ${s} overlap ${xs[i - 1].id}/${xs[i].id}`);
}
const dagRows = rows.filter(r => r.kind === 'dag');
const t1dag = dagRows.filter(r => r.tier === 1), t2dag = dagRows.filter(r => r.tier === 2);
const sum = xs => Math.round(xs.reduce((s, r) => s + r.est, 0) * 10) / 10;
const tier2End = rows.filter(r => r.tier === 2).reduce((m, r) => (r.finishDate > m ? r.finishDate : m), '');
// tier-2 target = Friday on or after the projected tier-2 end
const tier2Target = (() => { const d = new Date(tier2End + 'T00:00:00Z'); while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1); return isoOf(d); })();
const epicDue = {};
for (const e of Object.keys(EPICS)) {
  const xs = rows.filter(r => r.epic === e && r.tier === 1);
  epicDue[e] = xs.length ? xs.reduce((m, r) => (r.due > m ? r.due : m), '') : tier2Target;
}

// critical path of the full DAG (ideal days, unlimited workers)
const efFull = new Map(); const predFull = new Map();
for (const id of TOPO) { const t = T.get(id); if (t.kind !== 'dag') continue; let best = 0, bp = null; for (const p of t.pre) if (efFull.get(p) > best) { best = efFull.get(p); bp = p; } efFull.set(id, best + t.est); predFull.set(id, bp); }
let endFull = [...efFull.entries()].sort((a, b) => b[1] - a[1] || TOPO_IX.get(a[0]) - TOPO_IX.get(b[0]))[0];
const cpFull = []; for (let x = endFull[0]; x; x = predFull.get(x)) cpFull.unshift(x);

// tier-1 slack vs the freeze (precedence-only backward pass from the freeze, using simulated starts)
const lf = new Map();
for (const id of [...TOPO].reverse()) {
  const r = R.get(id); if (r.tier !== 1 || /^REL-0[234]$/.test(id) || r.kind === 'v1') continue;
  const ch = children.get(id).filter(c => R.get(c).tier === 1 && !/^REL-0[234]$/.test(c));
  const l = Math.min(FREEZE_T, ...ch.map(c => lf.get(c) - r6(T.get(c).est * CAP.factor)));
  lf.set(id, l);
}
const slack = id => r6(lf.get(id) - R.get(id).finish);
// resource-constrained critical chain: walk back from the latest tier-1 v2 finish through the predecessor
// (prerequisite or same-stream task) that ends exactly when the task starts
const t1v2 = rows.filter(r => r.tier === 1 && (r.kind === 'dag' || r.id === 'REL-01'));
let last = t1v2.slice().sort((a, b) => b.finish - a.finish || TOPO_IX.get(a.id) - TOPO_IX.get(b.id))[0];
const chain = [];
for (let x = last; x;) {
  chain.unshift(x.id);
  const preds = simPre(T.get(x.id)).map(p => R.get(p)).filter(q => Math.abs(q.finish - x.start) < 1e-6);
  const same = rows.filter(q => q.tier === 1 && q.stream === x.stream && Math.abs(q.finish - x.start) < 1e-6);
  x = preds.sort((a, b) => TOPO_IX.get(a.id) - TOPO_IX.get(b.id))[0] || same[0] || null;
}

// ---------------------------------------------------------------- decisions (DEFAULT-NEEDS-HUMAN in 00-DECISIONS.md)
const DEC = [
  ['D-004 rows 16-18, D-005, D-048', 'Account masters in identity, ledger registry fed by billing, opening-balance posting by billing?', 'as decided (identity masters, billing listeners)', 'finance lead', ['LG-2', 'PI-20', 'BILL-22', 'BILL-26']],
  ['D-014', 'Does the front end accept money as JSON strings with 2 decimals?', 'strings out; string or number in', 'front-end owner', ['PI-03']],
  ['D-020, D-082', 'Can the front end send Idempotency-Key on every POST/PUT/PATCH/DELETE?', 'required; 400 VALIDATION_ERROR when missing', 'front-end owner', ['PI-07']],
  ['D-026', 'Keep the unbalanced-pairs switch (REJECT default, ACCEPT_AND_LOG for replay/migration) until the audit is clean?', 'REJECT; ACCEPT_AND_LOG in replay and migration', 'finance lead + tech lead', ['LG-3', 'LG-12']],
  ['D-028', 'Is rate limiting provided by the gateway (no Redis, no app rate limiting in v2.0)?', 'no Redis; gateway concern', 'ops/security lead', ['PI-01', 'TM-13']],
  ['D-031', 'Reading preview keeps v1 parity only?', 'v1 parity', 'product owner', ['CUST-7']],
  ['D-032', 'No tariff versioning in v2.0?', 'no versions; edits in place', 'product owner', ['CUST-5']],
  ['D-035', 'Firebase Storage adapter with signed-URL TTL PT15M?', 'Firebase, PT15M', 'ops lead', ['CUST-4', 'PI-18']],
  ['D-038', 'Accept this tier split, the RC scope and the calendar?', 'this plan', 'tech lead + product owner', ['T0-SPIKE-A']],
  ['D-040', 'Grant each new permission to every v1 role that reaches the screen today?', 'grant per 07 s3.4 row 2', 'product owner + customer admins', ['PI-09', 'PI-20', 'BILL-24', 'PI-17']],
  ['D-043', 'Bill-run SLO 50,000 bills <= 6 min; CI gate 10,000 <= 2 min?', 'hypotheses until EXT-4', 'ops lead', ['BILL-29', 'TM-12']],
  ['D-044', 'Penalty type NONE stores 0.00?', '0.00 (GM-S31 decides later)', 'finance lead', ['BILL-04']],
  ['D-046', 'Shadow/test-only endpoints stay out of module scope; E06/E20/E24/E25 rewritten?', 'out of module scope', 'tech lead + ops lead', ['TM-11A', 'TM-15']],
  ['D-047', 'Reject a second unrecognized-receipt settlement with 409 CONFLICT?', '409 CONFLICT', 'finance lead', ['BILL-13']],
  ['D-053', 'Caps DEV-A09 20,000 rows, DEV-A10 200 items, DEV-A11 1,000 rows acceptable?', 'as registered', 'ops lead + front-end owner', ['BILL-11', 'BILL-21', 'BILL-25', 'PI-20']],
  ['D-065', 'Complaint contact number = customer mobileNumber1?', 'mobileNumber1', 'product owner', ['CUST-19', 'INV-8']],
  ['D-074', 'Migration reload mode may rewrite ledger rows of NOT_CUTOVER tenants?', 'accepted with six guards', 'tech lead + finance lead', ['TM-06B', 'TM-07']],
  ['D-075', 'Shadow sync, write filter, backsync and TM-15 owned by 08 and tier 2?', 'yes', 'tech lead', ['TM-15']],
  ['D-078 (a)-(d)', 'DEV-A12 20,000-row cap; DEV-B18 balances move; facade permissions; directory contact number fallback?', 'as registered', 'product owner + ops lead + front-end owner', ['BILL-31', 'CUST-13']],
  ['D-080', 'Accept five spike tasks (6.5 d) as the Boot 4 gate?', 'five spikes', 'tech lead', ['T0-SPIKE-A']],
  ['D-081', 'Ledger and billing data access is JdbcClient with plain SQL?', 'JdbcClient / NamedParameterJdbcTemplate', 'tech lead', ['LG-2', 'LG-3', 'BILL-07']],
  ['D-083', 'Approver roles of human gates HG-1..HG-7?', 'roles of the HG table', 'tech lead, finance lead, ops lead, product owner', ['PI-16', 'LG-14', 'BILL-29', 'TM-05', 'TM-13', 'TM-14', 'TM-15']],
  ['D-086', 'v1 repository at $V1_REPO, default ../softwater-backend?', 'sibling folder', 'tech lead', ['V1-01', 'T0-SPIKE-A']],
  ['D-087', 'Second reversal of a receipt answers 400 REVERSED_ALREADY?', 'rejected (flag off)', 'finance lead', ['BILL-12']],
  ['D-088 (b)', 'Concession approve keeps the v1 error-swallowing quirk?', 'quirk kept (flag true)', 'finance lead', ['CUST-10B']],
  ['D-089', 'Cash transfer from an account without lines answers 400 NOT_ENOUGH_CASH_TO_TRANSFER?', '400', 'finance lead', ['BILL-16']],
  ['D-090', 'Concession re-approval answers 400 ALREADY_APPROVED?', '400', 'finance lead', ['CUST-10B']],
  ['DEV-B19, DEV-B20 (D-098)', 'Front end accepts the reshaped v1 routes: paged GET /meters, keyset GET /connections/ids, one add-to-bill and one next-installments route instead of per-kind routes?', 'as registered in 00 s9', 'front-end owner', ['CUST-6', 'CUST-7', 'CUST-11', 'BILL-23']],
  ['D-098 (contactDetails)', 'ConnectionQuery.contactDetails throws UnsupportedOperationException until CUST-19 merges?', 'yes; callers are tier 2 and use the CUST-2 test double', 'tech lead', ['CUST-6']],
  ['D-098 (A-CUS-17)', 'Which JMH Gradle plugin and version for TariffCalculatorBench?', 'none; STOP-AND-ASK in CUST-16', 'tech lead', ['CUST-16']],
  ['D-092, D-097 (3)', 'Who provides EXT-1..EXT-6 and by when?', 'none; dependent tasks tier 2', 'ops lead, finance lead', ['PI-17', 'TM-03', 'TM-04', 'TM-05', 'TM-09', 'TM-10', 'TM-12', 'TM-14', 'LG-13', 'CUST-15', 'BILL-28', 'INV-9']],
  ['PLAN-1 (this plan)', 'Capacity: 6 streams, 2 reviewers, factor 1.3, holidays 12-24/25 and 2027-01-01, freeze 12-29?', 'as in section 1', 'tech lead', ['T0-SPIKE-A']],
  ['PLAN-2 (this plan)', 'Register gates HG-8 (v1 credential rotation) and HG-9 (RC go/no-go)?', 'register both', 'tech lead', ['V1-01', 'REL-04']],
];
const decRows = DEC.map(([id, q, def, owner, tasks]) => {
  const first = tasks.slice().sort((a, b) => R.get(a).start - R.get(b).start || TOPO_IX.get(a) - TOPO_IX.get(b))[0];
  const by = R.get(first).startDate;
  return { id, q, def, owner, tasks, by, sprint: sprintOf(by) };
});

// ---------------------------------------------------------------- outputs
const fmt = x => x.toFixed(2);
const planCsv = ['task_id,epic,tier,sprint,due,stream,start_day,finish_day',
  ...rows.map(r => [r.id, r.epic, r.tier, r.sprint, r.due, r.stream, fmt(r.start), fmt(r.finish)].join(','))].join('\n') + '\n';
// jira/epics.yml: exactly one line per epic, no comments; due = latest due of the epic's tier-1 tasks
const epicsYml = Object.keys(EPICS).map(e => {
    const post = !rows.some(r => r.epic === e && r.tier === 1);
    return `${e}: { name: "${EPICS[e]}${post ? ' (post-RC)' : ''}", due: ${epicDue[e]} }`;
  }).join('\n') + '\n';

const G = {};
G.capacity = [
  '| Parameter | Value |', '|---|---|',
  `| Simulation start (day 0.00) | ${CAP.start} (Tuesday) |`,
  `| Implementer streams | ${CAP.streams} Claude Code streams, named ${STREAM_NAMES.join(', ')}; one task per stream at a time, no pre-emption |`,
  `| Human reviewers | ${CAP.reviewers} (review latency and rework are inside the factor) |`,
  `| Efficiency factor | ${CAP.factor} working days per ideal day (csv estimate) |`,
  `| Working days | Monday-Friday; holidays ${CAP.holidays.join(', ')} |`,
  `| Working days ${CAP.start}..${CAP.rc} | ${idxOf(CAP.rc) + 1} (stream-days: ${(idxOf(CAP.rc) + 1) * CAP.streams}) |`,
  `| Code freeze | end of ${CAP.freeze} (working day ${FREEZE_T}); release tasks use ${WD[FREEZE_T]} and ${WD[FREEZE_T + 1]} |`,
  `| v1 stream | V1-01..V1-08 pinned to stream ${CAP.v1Stream} from day 0 (${fmt(tv)} working days, ends ${finishDate(tv)}) |`,
  `| Tier-2 projection | starts ${CAP.tier2Start} on all ${CAP.streams} streams; EXT inputs assumed present by then |`,
].join('\n');

G.summary = [
  '| Set | Tasks | Ideal days |', '|---|---|---|',
  `| task-dag.csv | ${DAG_COUNT} | ${DAG_DAYS} |`,
  `| Tier 1 (csv tasks) | ${t1dag.length} | ${sum(t1dag)} |`,
  `| Tier 2 (csv tasks) | ${t2dag.length} | ${sum(t2dag)} |`,
  `| v1 stabilization V1-01..V1-08 (tier 1) | ${V1.length} | ${sum(rows.filter(r => r.kind === 'v1'))} |`,
  `| Release REL-01..REL-04 (tier 1) | ${REL.length} | ${sum(rows.filter(r => r.kind === 'rel'))} |`,
  '',
  `Simulation iterations until every tier-1 candidate finished by the freeze: ${iterations}. ` +
  `Last tier-1 v2 finish: ${last.id} on ${last.finishDate} (day ${fmt(last.finish)}). ` +
  `Projected tier-2 end: ${tier2End}; tier-2 target date (Friday on or after): ${tier2Target}.`,
].join('\n');

G.schedule = ['| Task | Epic | Tier | Sprint | Stream | Start | Finish | Due | Tier-2 reason |', '|---|---|---|---|---|---|---|---|---|',
  ...rows.slice().sort((a, b) => a.tier - b.tier || a.start - b.start || TOPO_IX.get(a.id) - TOPO_IX.get(b.id))
    .map(r => `| ${r.id} | ${r.epic} | ${r.tier} | ${r.sprint} | ${r.stream} | ${r.startDate} (${fmt(r.start)}) | ${r.finishDate} (${fmt(r.finish)}) | ${r.due} | ${r.reason} |`)].join('\n');

G.sprints = SPRINTS.map(([sp, a, b]) => {
  const xs = rows.filter(r => r.tier === 1 && r.sprint === sp).sort((x, y) => x.finish - y.finish || TOPO_IX.get(x.id) - TOPO_IX.get(y.id));
  const days = sprintWorkdays(sp);
  const lo = idxOf(days[0]), hi = idxOf(days[days.length - 1]) + 1;
  const busy = STREAM_NAMES.map(s => {
    let u = 0; for (const r of rows) if (r.stream === s && r.tier === 1) u += Math.max(0, Math.min(r.finish, hi) - Math.max(r.start, lo));
    return `${s} ${Math.round((u / (hi - lo)) * 100)}%`;
  }).join(', ');
  const byStream = STREAM_NAMES.map(s => `${s}: ${xs.filter(r => r.stream === s).map(r => r.id).join(' ') || '-'}`).join('; ');
  return `| ${sp} | ${a}..${b} (${days.length} wd) | ${xs.length} | ${byStream} | ${busy} |`;
});
G.sprints = ['| Sprint | Window | Tasks finishing | Task ids by stream | Stream utilisation (tier 1) |', '|---|---|---|---|---|', ...G.sprints].join('\n');

G.critical = [
  `Full scope (precedence only, unlimited streams, ideal days): ${cpFull.join(' > ')} = ${endFull[1]} ideal days = ${fmt(endFull[1] * CAP.factor)} working days at ${CAP.factor}, against ${idxOf(CAP.rc) + 1} working days to ${CAP.rc}. The full scope cannot reach the RC even with unlimited streams.`,
  '',
  `Tier-1 resource-constrained critical chain (each task starts when its predecessor - a prerequisite or the previous task on the same stream - ends): ${chain.join(' > ')}; ends ${last.finishDate}, ${fmt(FREEZE_T - last.finish)} working days before the freeze.`,
  '',
  'Slack of tier-1 csv tasks = latest finish allowed by the freeze and the tier-1 dependants (precedence only) minus simulated finish, in working days:',
  '',
  '| Slack band | Tasks |', '|---|---|',
  ...[[0, 1], [1, 3], [3, 6], [6, 99]].map(([a, b]) => {
    const xs = t1dag.concat(rows.filter(r => r.id === 'REL-01')).filter(r => slack(r.id) >= a - EPS && slack(r.id) < b - EPS).sort((x, y) => slack(x.id) - slack(y.id));
    return `| ${a} to < ${b === 99 ? 'max' : b} wd | ${xs.map(r => `${r.id} (${fmt(slack(r.id))})`).join(', ') || '-'} |`;
  }),
].join('\n');

G.ext = ['| Input | What | Owner role | Tasks | First task start (latest date needed) |', '|---|---|---|---|---|',
  ...Object.entries(EXT).map(([e, v]) => {
    const first = v.tasks.slice().sort((a, b) => R.get(a).start - R.get(b).start)[0];
    return `| ${e} | ${v.what} | ${v.owner} | ${v.tasks.join(', ')} | ${R.get(first).startDate} (${first}) |`;
  })].join('\n');
G.hg = ['| Gate | Task | Approver role | What is approved | Needed by (task finish) | Tier |', '|---|---|---|---|---|---|',
  ...Object.entries(HG).map(([h, v]) => `| ${h} | ${v.task} | ${v.approver} | ${v.what} | ${R.get(v.task).finishDate} | ${R.get(v.task).tier} |`)].join('\n');
G.decisions = ['| Decision | Question | Default in force | Owner role | Tasks affected | Answer by (first task start) | Sprint |', '|---|---|---|---|---|---|---|',
  ...decRows.slice().sort((a, b) => (a.by < b.by ? -1 : a.by > b.by ? 1 : 0)).map(d => `| ${d.id} | ${d.q} | ${d.def} | ${d.owner} | ${d.tasks.join(', ')} | ${d.by} | ${d.sprint} |`)].join('\n');

// ---------------------------------------------------------------- write / print
const summary = `tasks csv ${DAG_COUNT} (${DAG_DAYS} d); tier1 csv ${t1dag.length} (${sum(t1dag)} d); tier2 csv ${t2dag.length} (${sum(t2dag)} d); ` +
  `V1 ${V1.length}; REL ${REL.length}; last tier-1 finish ${last.finishDate}; tier-2 end ${tier2End}, target ${tier2Target}; iterations ${iterations}`;
console.log(summary);
for (const sp of SPRINTS.map(s => s[0])) console.log(sp, rows.filter(r => r.tier === 1 && r.sprint === sp).map(r => r.id).join(' '));
console.log('S1/S2 decisions:', decRows.filter(d => d.sprint === 'S1' || d.sprint === 'S2').map(d => `${d.id}@${d.by}`).join('; '));
if (process.argv.includes('--json')) console.log(JSON.stringify({ rows, decRows, chain, cpFull, epicDue, tier2Target }, null, 1));

if (WRITE) {
  fs.mkdirSync(path.join(ROOT, 'jira'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'jira', 'plan.csv'), planCsv);
  fs.writeFileSync(path.join(ROOT, 'jira', 'epics.yml'), epicsYml);
  const docPath = path.join(ROOT, 'specs', '08-delivery-plan.md');
  if (fs.existsSync(docPath)) {
    let doc = fs.readFileSync(docPath, 'utf8');
    for (const [k, v] of Object.entries(G)) {
      const re = new RegExp(`(<!-- GENERATED:${k} -->)[\\s\\S]*?(<!-- /GENERATED:${k} -->)`);
      if (!re.test(doc)) { console.error('missing GENERATED block ' + k); process.exitCode = 1; continue; }
      doc = doc.replace(re, `$1\n${v}\n$2`);
    }
    fs.writeFileSync(docPath, doc);
  }
  console.log('wrote jira/plan.csv, jira/epics.yml' + (fs.existsSync(docPath) ? ', specs/08-delivery-plan.md blocks' : ''));
}
