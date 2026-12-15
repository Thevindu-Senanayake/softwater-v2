#!/usr/bin/env node
// Softwater 3.0 delivery planner (PI3-00, spec 11 §0 "Tooling cutover", spec 27 §4.2-§4.7).
// Usage (from the repository root):
//   node specs/plan.js            check: schedule every card of specs/task-dag.csv and verify every milestone rule
//   node specs/plan.js --write    also write jira/plan.csv and jira/epics.yml (byte-identical on unchanged inputs)
//   node specs/plan.js --out=F    write the plan CSV to F instead of jira/plan.csv (ready.js freshness check)
//   node specs/plan.js --project  ignore milestone dates and print the date each milestone would get (re-dating aid)
// Exit 1 on any overrun, early execution, unbound deliverable or event, unknown id or cycle (spec 11 §0).
//
// Inputs: specs/task-dag.csv (the executable graph, by task-dag.js), specs/sw3-milestones.csv,
// specs/sw3-card-milestones.csv, specs/sw3-actuals.csv, specs/sw3-slices.csv, jira/epic-keys.csv.
// Rules (spec 11 §0):
//   release      every card finishes by its release milestone (card row value, otherwise 3.0)
//   needs        available_from: the card starts no earlier than the latest needs date
//   finish_by    the card finishes by the deliverable date
//   on_date      the event happens on that calendar date (even a holiday); the card's preparation work must finish
//                by the last working day before it; dependants start after the event (actuals: the recorded date)
//   start_by     the card starts on that date; its prerequisites finish before it
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const arg = k => { const a = process.argv.find(x => x === `--${k}` || x.startsWith(`--${k}=`)); return a ? (a.split('=')[1] || true) : null; };
const WRITE = !!arg('write'), PROJECT = !!arg('project'), OUT = arg('out');

// ---------------------------------------------------------------- capacity (user decision 2026-12-15, D-S3-158)
const CAP = {
  start: '2026-12-16',   // first working day of this plan; cards in DONE finished before it
  streams: 12,           // parallel implementer streams: about twice the v2 team capacity (6), spec 27 §4.4
  factor: 1.0,           // calendar working days per ideal day ("honest dates": 1 ideal day = 1 working day)
  holidays: ['2026-12-24', '2026-12-25', '2027-01-01'], // the v2 calendar's holidays; Sri Lankan poya days not modelled
};
// Cards Done in Jira SW2 before CAP.start (they take no capacity). Change only together with CAP.start.
const DONE = new Set(['T0-SPIKE-A', 'T0-SPIKE-B', 'T0-SPIKE-C', 'T0-SPIKE-D', 'T0-SPIKE-E']);
const SPRINT_START = '2026-12-14'; // W01 = Mon 2026-12-14 .. Sun 2026-12-20 (Asia/Colombo), weekly after it

const fail = [];
const die = m => { console.error('plan: ' + m); process.exit(1); };

// ---------------------------------------------------------------- csv
function rows(rel) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r/g, '');
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); out.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  const [h, ...rest] = out.filter(r => r.length > 1 || r[0]);
  return rest.map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] || '').trim()])));
}

// ---------------------------------------------------------------- calendar
const isoOf = d => d.toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const HOL = new Set(CAP.holidays);
const WD = [];
for (let d = CAP.start; WD.length < 600; d = addDays(d, 1)) {
  const dow = new Date(d + 'T00:00:00Z').getUTCDay();
  if (dow !== 0 && dow !== 6 && !HOL.has(d)) WD.push(d);
}
// time t (working days from CAP.start, 0 = start of the first day). A card on [t0, t1) starts on WD[floor(t0)] and
// finishes on WD[ceil(t1) - 1].
const EPS = 1e-9;
const r6 = x => Math.round(x * 1e6) / 1e6;
const startDate = t => WD[Math.floor(t + EPS)];
const finishDate = t => WD[Math.max(0, Math.ceil(t - EPS) - 1)];
const tFrom = iso => { const i = WD.findIndex(d => d >= iso); if (i < 0) die('date beyond the calendar ' + iso); return i; }; // start of the first working day >= iso
const tAfter = iso => tFrom(addDays(iso, 1));                // start of the first working day after iso
const tEndBefore = iso => tFrom(iso);                         // end of the last working day before iso
const sprintOf = iso => { const n = Math.floor((Date.parse(iso) - Date.parse(SPRINT_START)) / 864e5 / 7); return 'W' + String(n + 1).padStart(2, '0'); };

// ---------------------------------------------------------------- inputs
const DAG = rows('specs/task-dag.csv');
const T = new Map(DAG.map(r => [r.task_id, { id: r.task_id, spec: r.spec, est: Number(r.estimate_days),
  pre: r.prerequisites.split(/\s+/).filter(Boolean) }]));
for (const t of T.values()) for (const p of t.pre) if (!T.has(p)) die(`${t.id}: unknown prerequisite ${p}`);
for (const d of DONE) if (!T.has(d)) die(`DONE card ${d} is not in task-dag.csv`);
const MS = new Map(rows('specs/sw3-milestones.csv').map(r => [r.milestone, r]));
const CM = new Map(rows('specs/sw3-card-milestones.csv').map(r => [r.card, r]));
const ACT = new Map(rows('specs/sw3-actuals.csv').map(r => [r.milestone, r]));
const SLICES = rows('specs/sw3-slices.csv');
const EPIC = new Map(rows('jira/epic-keys.csv').map(r => [r.slice, r]));
const list = v => (v || '').split(';').map(x => x.trim()).filter(Boolean);
for (const [c, r] of CM) {
  if (!T.has(c)) die(`sw3-card-milestones.csv: ${c} is not in the executable graph`);
  for (const m of [r.release, ...list(r.needs), ...list(r.deliverable)].filter(Boolean)) if (!MS.has(m)) die(`${c}: unknown milestone ${m}`);
}
const releaseOf = id => (CM.get(id) && CM.get(id).release) || '3.0';
const needsOf = id => list(CM.get(id) && CM.get(id).needs);
const delivOf = id => list(CM.get(id) && CM.get(id).deliverable);
// Asia/Colombo calendar date of an actuals timestamp (finding R13-2)
const colomboDate = ts => isoOf(new Date(Date.parse(ts) + 5.5 * 3600e3));

// slice and epic of a card: 3.0 cards by their spec number; kept v2 cards by the slice that took over their spec
const V2_SPEC_SLICE = { '01': '11', '02': '13', '03': '12', '07': '26' };
const SLICE_OF_SPEC = new Map(SLICES.map(s => [s.spec_file.slice(0, 2), s.slice]));
function epicOf(id) {
  const t = T.get(id);
  const slice = SLICE_OF_SPEC.get(V2_SPEC_SLICE[t.spec] || t.spec);
  const e = slice && EPIC.get(slice);
  if (!e) die(`${id}: no epic for spec ${t.spec}`);
  return e.key;
}

// ---------------------------------------------------------------- graph helpers
const kids = new Map([...T.keys()].map(id => [id, []]));
for (const t of T.values()) for (const p of t.pre) kids.get(p).push(t.id);
const TOPO = [];
{ const indeg = new Map([...T.values()].map(t => [t.id, t.pre.length])); const q = [...T.keys()].filter(id => !indeg.get(id)).sort();
  while (q.length) { const id = q.shift(); TOPO.push(id); for (const c of kids.get(id)) { indeg.set(c, indeg.get(c) - 1); if (!indeg.get(c)) q.push(c); } }
  if (TOPO.length !== T.size) die('cycle in task-dag.csv'); }
const IX = new Map(TOPO.map((id, i) => [id, i]));
const work = id => (DONE.has(id) ? 0 : T.get(id).est * CAP.factor);
const tail = new Map();
for (const id of [...TOPO].reverse()) tail.set(id, work(id) + Math.max(0, ...kids.get(id).map(c => tail.get(c))));
const prio = (a, b) => (tail.get(b) - tail.get(a)) || (IX.get(a) - IX.get(b)) || (a < b ? -1 : 1);

// milestone dates in effect (actuals override an on_date event: R12-1)
function msDate(name) {
  const m = MS.get(name);
  if (m.rule === 'on_date' && ACT.has(name)) return colomboDate(ACT.get(name).actual_at);
  return m.date;
}

// ---------------------------------------------------------------- list scheduler
const STREAMS = Array.from({ length: CAP.streams }, (_, i) => String.fromCharCode(65 + i));
const res = new Map(); // id -> {start, finish, stream}
const free = Object.fromEntries(STREAMS.map(s => [s, 0]));
for (const d of DONE) res.set(d, { start: 0, finish: 0, stream: '-', done: true });
// earliest time dependants may start after a card: after the event date for an on_date card, its finish otherwise
function releaseAfter(id) {
  const r = res.get(id);
  if (!PROJECT) for (const d of delivOf(id)) if (MS.get(d).rule === 'on_date') return Math.max(r.finish, tAfter(msDate(d)));
  return r.finish;
}
function earliest(id) {
  let t = 0;
  for (const p of T.get(id).pre) t = Math.max(t, releaseAfter(p));
  for (const n of needsOf(id)) t = Math.max(t, tFrom(msDate(n)));       // available_from
  if (!PROJECT) for (const d of delivOf(id)) if (MS.get(d).rule === 'start_by') t = Math.max(t, tFrom(msDate(d)));
  return t;
}
const todo = new Set([...T.keys()].filter(id => !DONE.has(id)));
let now = 0;
while (todo.size) {
  const ready = [...todo].filter(id => T.get(id).pre.every(p => res.has(p)));
  const cands = ready.filter(id => earliest(id) <= now + EPS).sort(prio);
  const stream = STREAMS.find(s => free[s] <= now + EPS);
  if (cands.length && stream) {
    const id = cands[0];
    res.set(id, { start: r6(now), finish: r6(now + work(id)), stream });
    free[stream] = r6(now + work(id));
    todo.delete(id);
    continue;
  }
  const next = [...Object.values(free), ...ready.map(earliest), ...[...res.values()].map(r => r.finish)].filter(x => x > now + EPS);
  if (!next.length) die('deadlock: ' + [...todo].join(' '));
  now = Math.min(...next);
}

// ---------------------------------------------------------------- milestone rules
const fin = id => finishDate(res.get(id).finish);
const sta = id => startDate(res.get(id).start);
const bound = new Map(); // milestone -> cards
for (const [c, r] of CM) for (const m of list(r.deliverable)) bound.set(m, [...(bound.get(m) || []), c]);
const proposals = [];
for (const [name, m] of MS) {
  if (m.kind === 'client input') continue;
  const cards = m.kind === 'release' ? [...T.keys()].filter(id => !DONE.has(id) && releaseOf(id) === name) : bound.get(name) || [];
  if (!cards.length) {
    // 3.1-P2 is the one milestone exempt from binding (RP17-12): no 3.0 card belongs to it
    if (name !== '3.1-P2') fail.push(`${name}: ${m.kind} bound to no card`);
    continue;
  }
  const date = msDate(name);
  if (m.rule === 'finish_by') {
    for (const c of cards.filter(c => fin(c) > date)) fail.push(`OVERRUN ${c} finishes ${fin(c)}, after ${name} (finish_by ${date})`);
    proposals.push([name, cards.map(fin).sort().pop(), date]);
  } else if (m.rule === 'on_date') {
    for (const c of cards) if (res.get(c).finish > tEndBefore(date) + EPS) fail.push(`OVERRUN ${c} preparation finishes ${fin(c)}, not before the ${name} event on ${date}`);
    proposals.push([name, addDays(cards.map(fin).sort().pop(), 1), date]);
  } else if (m.rule === 'start_by') {
    for (const c of cards) {
      if (sta(c) > date) fail.push(`OVERRUN ${c} starts ${sta(c)}, after ${name} (start_by ${date})`);
      for (const p of T.get(c).pre) if (res.get(p).finish > tFrom(date) + EPS) fail.push(`OVERRUN ${p} (prerequisite of ${c}) finishes ${fin(p)}, not before ${name} on ${date}`);
    }
    proposals.push([name, cards.map(sta).sort().pop(), date]);
  } else fail.push(`${name}: unknown rule ${m.rule}`);
}
// a start_by card may not wait on a later needs date (spec 11 §0)
for (const [c] of CM) for (const d of delivOf(c)) if (MS.get(d).rule === 'start_by')
  for (const n of needsOf(c)) if (msDate(n) > msDate(d)) fail.push(`${c}: needs ${n} (${msDate(n)}) after its start_by ${d} (${msDate(d)})`);

// compliance lines (spec 11 §0 "Missed window", R13-1, R14-2): an on_date event recorded later than its date is met
// late, not an overrun; the line is printed with the report and, on failure, on standard error
const compliance = [];
for (const [name, m] of MS) if (m.rule === 'on_date' && ACT.has(name)) {
  const act = msDate(name);
  if (act > m.date) compliance.push(`${name}: planned ${m.date}, actual ${act}, late by ${Math.round((Date.parse(act) - Date.parse(m.date)) / 864e5)} days`);
}

// ---------------------------------------------------------------- outputs
const out = [];
for (const id of [...T.keys()].sort((a, b) => res.get(a).finish - res.get(b).finish || IX.get(a) - IX.get(b))) {
  const r = res.get(id);
  if (r.done) { out.push({ id, epic: epicOf(id), release: releaseOf(id), sprint: 'DONE', due: 'DONE', stream: '-', start: 0, finish: 0 }); continue; }
  const due = fin(id);
  out.push({ id, epic: epicOf(id), release: releaseOf(id), sprint: sprintOf(due), due, stream: r.stream, start: r.start, finish: r.finish });
}
const planCsv = ['task_id,epic,release,sprint,due,stream,start_day,finish_day',
  ...out.map(o => [o.id, o.epic, o.release, o.sprint, o.due, o.stream, o.start.toFixed(2), o.finish.toFixed(2)].join(','))].join('\n') + '\n';
const epicDue = {};
for (const o of out) if (o.due !== 'DONE' && (!epicDue[o.epic] || o.due > epicDue[o.epic])) epicDue[o.epic] = o.due;
const epicsYml = ['# Generated by specs/plan.js from jira/epic-keys.csv and the plan; due = the latest card due date of the epic.',
  ...[...EPIC.values()].map(e => `${e.key}: { name: "${e.summary}", slice: "${e.slice}", due: ${epicDue[e.key]} }`)].join('\n') + '\n';

// report
const crit = [];
{ let cur = [...res.entries()].filter(([, r]) => !r.done).sort((a, b) => b[1].finish - a[1].finish)[0][0];
  while (cur) { crit.unshift(cur); const ps = T.get(cur).pre.filter(p => !DONE.has(p)); cur = ps.sort((a, b) => res.get(b).finish - res.get(a).finish)[0]; } }
const bySprint = {}; for (const o of out) bySprint[o.sprint] = (bySprint[o.sprint] || 0) + 1;
const rel = {}; for (const o of out) if (o.due !== 'DONE' && (!rel[o.release] || o.due > rel[o.release])) rel[o.release] = o.due;
console.log(`cards ${T.size} (done ${DONE.size}), ${[...T.keys()].reduce((a, id) => a + work(id), 0)} ideal days left; ${CAP.streams} streams, factor ${CAP.factor}, from ${CAP.start}`);
console.log('last card per release: ' + Object.entries(rel).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`critical chain: ${crit.join(' > ')}`);
console.log('cards per sprint: ' + Object.entries(bySprint).sort().map(([k, v]) => `${k} ${v}`).join(', '));
if (PROJECT) {
  console.log('\nmilestone | projected | current');
  for (const [n, p, c] of proposals) console.log(`${n} | ${p} | ${c}${p > c ? '  <- later' : ''}`);
}
for (const c of compliance) console.log('COMPLIANCE ' + c);
if (fail.length && !PROJECT) { for (const c of compliance) console.error('COMPLIANCE ' + c); console.error(fail.join('\n')); console.error(`PLAN: FAIL (${fail.length} problems)`); process.exit(1); }
if (WRITE || OUT) fs.writeFileSync(OUT ? path.resolve(OUT) : path.join(ROOT, 'jira', 'plan.csv'), planCsv);
if (WRITE) fs.writeFileSync(path.join(ROOT, 'jira', 'epics.yml'), epicsYml);
if (!PROJECT) console.log('PLAN: PASS' + (WRITE ? ' (wrote jira/plan.csv, jira/epics.yml)' : ''));
