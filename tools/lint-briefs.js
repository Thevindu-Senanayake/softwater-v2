#!/usr/bin/env node
// Lints jira/tasks/*.md against specs/09-task-brief-template.md (3.0 rules, PI3-00). Usage: node tools/lint-briefs.js [--quiet]
// Exit code 0 = all briefs valid. Pure Node (no dependencies); the YAML subset used by the template is parsed inline.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'jira', 'tasks');
const quiet = process.argv.includes('--quiet');

const SECTIONS = ['Goal', 'Read first', 'Preconditions', 'Files to create or modify', 'Behaviour', 'Interfaces',
  'Acceptance criteria', 'Tests to write', 'Out of scope', 'Assumptions and open questions',
  'Rules for the implementer', 'Subtasks'];
// 3.0 modules (the "new module" lines of specs 14-25) plus the v2 ones still used by kept cards
const MODULES = new Set(['platform', 'identity', 'ledger', 'customers', 'cashbank', 'invoice', 'receipts', 'suppliers',
  'purchasing', 'payments', 'inventory', 'billing', 'agency', 'servicerequest', 'notifications', 'outputs', 'testing',
  'migration', 'release']);
// 3.0 plan (specs/plan.js): sprint, due and epic of every card come from jira/plan.csv; releases from sw3-milestones.csv
const PLAN = new Map();
const planFile = path.join(ROOT, 'jira', 'plan.csv');
if (fs.existsSync(planFile)) for (const l of fs.readFileSync(planFile, 'utf8').trim().split(/\r?\n/).slice(1)) {
  const c = l.split(','); PLAN.set(c[0], { epic: c[1], release: c[2], sprint: c[3], due: c[4] });
}
const RELEASES = new Set(fs.readFileSync(path.join(ROOT, 'specs', 'sw3-milestones.csv'), 'utf8').split(/\r?\n/)
  .map(l => l.split(',')).filter(c => c[2] === 'release').map(c => c[0]));
const FORBIDDEN = [/\betc\.?(\s|$)/i, /\band so on\b/i, /\bTBD\b/, /\bTODO\b/, /\bas appropriate\b/i, /\bsimilar to\b/i,
  /\bif needed\b/i, /\bwhere applicable\b/i, /\bor similar\b/i, /\bvarious\b/i, /\bappropriate\b/i,
  /\bhandle errors\b/i, /\bbest practices?\b/i];
const STANDARD_MARK = 'Do not invent class names, method signatures, table or column names';

function parseFront(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) return null;
  const fm = {};
  const lines = m[1].split(/\r?\n/);
  let cur = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim()) continue;
    const sub = line.match(/^\s+-\s+\{(.*)\}\s*$/);
    if (sub && cur) {
      const o = {};
      for (const part of sub[1].split(/,\s*(?=\w+:)/)) {
        const kv = part.match(/^\s*(\w+):\s*(.*)$/);
        if (kv) o[kv[1]] = kv[2].replace(/^"|"$/g, '').trim();
      }
      fm[cur].push(o);
      continue;
    }
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    cur = kv[1];
    const v = kv[2].trim();
    if (v === '') fm[cur] = [];
    else if (v.startsWith('[')) fm[cur] = v.slice(1, -1).split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
    else fm[cur] = v.replace(/^"|"$/g, '');
  }
  return { fm, body: m[2] };
}

function allJavaSymbols() {
  const set = new Set();
  const root = path.join(ROOT, 'contracts', 'src', 'main', 'java');
  (function walk(d) {
    if (!fs.existsSync(d)) return;
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.java')) set.add(path.relative(root, p).replace(/\\/g, '/').replace(/\.java$/, '').replace(/\//g, '.'));
    }
  })(root);
  return set;
}

const errors = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);

if (!fs.existsSync(DIR)) { console.error(`no ${DIR}`); process.exit(2); }
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.md')).sort();
const symbols = allJavaSymbols();
const briefs = new Map();

for (const f of files) {
  const id0 = f.replace(/\.md$/, '');
  const text = fs.readFileSync(path.join(DIR, f), 'utf8');
  const p = parseFront(text);
  if (!p) { err(id0, 'missing YAML front matter'); continue; }
  // v1 briefs (module v1) belong to the old Jira project SW, are frozen and are outside the 3.0 graph (AGENTS.md)
  if (p.fm.module === 'v1') continue;
  briefs.set(id0, p);
}

// paths a brief creates or modifies (first column of its '## Files to create or modify' table)
const filesOf = new Map();
for (const [id, { body }] of briefs) {
  const sec = (body.match(/^## Files to create or modify\s*$([\s\S]*?)(?=^## )/m) || ['', ''])[1];
  filesOf.set(id, new Set([...sec.matchAll(/^\|\s*`([^`]+)`/gm)].map(m => m[1])));
}
const createdCache = new Map();
function createdUpTo(id) {
  if (createdCache.has(id)) return createdCache.get(id);
  const out = new Set(filesOf.get(id) || []);
  for (const a of ancestors(id)) for (const f of filesOf.get(a) || []) out.add(f);
  createdCache.set(id, out); return out;
}

const epics = new Set();
const epicsFile = path.join(ROOT, 'jira', 'epics.yml');
let epicDue = {};
if (fs.existsSync(epicsFile)) {
  for (const l of fs.readFileSync(epicsFile, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z][A-Z0-9]*-\d+):\s*\{.*due:\s*(\d{4}-\d{2}-\d{2})/);
    if (m) { epics.add(m[1]); epicDue[m[1]] = m[2]; }
  }
}

for (const [id, { fm, body }] of briefs) {
  for (const k of ['id', 'summary', 'epic', 'module', 'release', 'sprint', 'due', 'estimate_days', 'depends_on', 'blocks', 'labels', 'spec', 'contracts', 'schema_files'])
    if (fm[k] === undefined) err(id, `front matter missing '${k}'`);
  if (fm.id !== id) err(id, `front matter id '${fm.id}' differs from file name`);
  if (fm.summary && fm.summary.length > 100) err(id, 'summary longer than 100 chars');
  if (fm.module && !MODULES.has(fm.module)) err(id, `unknown module '${fm.module}'`);
  if (fm.release && !RELEASES.has(fm.release)) err(id, `release '${fm.release}' is not a release in specs/sw3-milestones.csv`);
  const pl = PLAN.get(id);
  if (!pl) err(id, 'not in jira/plan.csv (run node specs/plan.js --write)');
  else for (const k of ['epic', 'release', 'sprint', 'due']) if (String(fm[k]) !== pl[k]) err(id, `${k} '${fm[k]}' differs from jira/plan.csv '${pl[k]}'`);
  if (epics.size && fm.epic && epicDue[fm.epic] && fm.due !== 'DONE' && fm.due > epicDue[fm.epic]) err(id, `due ${fm.due} later than epic ${fm.epic} due ${epicDue[fm.epic]}`);
  if (epics.size && fm.epic && !epics.has(fm.epic)) err(id, `epic '${fm.epic}' not in jira/epics.yml`);
  const est = Number(fm.estimate_days);
  if (!(est > 0)) err(id, 'estimate_days must be > 0');
  for (const d of fm.depends_on || []) if (!briefs.has(d)) err(id, `depends_on '${d}' has no brief`);
  for (const d of fm.blocks || []) if (!briefs.has(d)) err(id, `blocks '${d}' has no brief`);
  for (const d of fm.depends_on || []) {
    const b = briefs.get(d);
    if (b && !(b.fm.blocks || []).includes(id)) err(id, `depends_on '${d}' but '${d}' does not list '${id}' in blocks`);
  }
  if (fm.spec && !fs.existsSync(path.join(ROOT, fm.spec))) err(id, `spec file '${fm.spec}' not found`);
  // 3.0: contracts and schema files are created by the slices' contract and schema cards; a brief may name one that this
  // card or one of its ancestors creates (its '## Files to create or modify' table), otherwise it must exist now
  for (const c of fm.contracts || []) if (!symbols.has(c) && !createdUpTo(id).has(`contracts/src/main/java/${c.replace(/\./g, '/')}.java`))
    err(id, `contract symbol '${c}' neither in contracts/ nor created by this card or an ancestor`);
  for (const s of fm.schema_files || []) if (!fs.existsSync(path.join(ROOT, s)) && !createdUpTo(id).has(s)) err(id, `schema file '${s}' neither found nor created by this card or an ancestor`);

  // sections in order
  let last = -1;
  for (const s of SECTIONS) {
    const m = body.match(new RegExp(`^## ${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'));
    if (!m) { err(id, `missing section '## ${s}'`); continue; }
    if (m.index < last) err(id, `section '${s}' out of order`);
    last = m.index;
  }
  // section contents non-trivial
  const secBody = s => {
    const m = body.match(new RegExp(`^## ${s}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'));
    return m ? m[1].trim() : '';
  };
  for (const s of ['Goal', 'Behaviour', 'Acceptance criteria', 'Tests to write', 'Out of scope'])
    if (secBody(s).length < 40) err(id, `section '${s}' is empty or too short`);
  if (!body.includes(STANDARD_MARK)) err(id, 'standard implementer rules block missing or altered');
  if (!/specs\/00-ARCHITECTURE\.md/.test(secBody('Read first'))) err(id, "'Read first' must list specs/00-ARCHITECTURE.md");
  // paths referenced in Read first must exist
  for (const m of secBody('Read first').matchAll(/`((?:specs|contracts|schema|tools)\/[^`#\s]+)`/g)) {
    if (!fs.existsSync(path.join(ROOT, m[1].replace(/[*]/g, ''))) && !createdUpTo(id).has(m[1])) err(id, `'Read first' path not found and not created by this card or an ancestor: ${m[1]}`);
  }
  // forbidden wording (ignore the standard block and front matter)
  const scan = body.replace(/## Rules for the implementer[\s\S]*?(?=^## |$)/m, '');
  for (const re of FORBIDDEN) { const m = scan.match(re); if (m) err(id, `forbidden wording '${m[0].trim()}'`); }
  // subtasks
  const subs = fm.subtasks || [];
  if (est >= 2 && subs.length === 0) err(id, 'estimate >= 2 days requires subtasks');
  if (subs.length) {
    let sum = 0;
    subs.forEach((s, i) => {
      if (!s.id || !s.id.startsWith(id + '.')) err(id, `subtask id '${s.id}' must start with '${id}.'`);
      const e = Number(s.estimate_days);
      if (!(e >= 0.5 && e <= 2)) err(id, `subtask ${s.id} estimate must be 0.5..2 (got ${s.estimate_days})`);
      sum += e || 0;
      if (!s.summary) err(id, `subtask ${s.id} missing summary`);
    });
    if (Math.abs(sum - est) > 0.01) err(id, `subtask estimates sum to ${sum}, task estimate is ${est}`);
    for (const s of subs) if (s.id && !secBody('Subtasks').includes(s.id)) err(id, `subtask ${s.id} not listed in '## Subtasks' table`);
  }
}

// task-dag.csv is the single source for ids, estimates and prerequisites (D-091)
const dagFile = path.join(ROOT, 'specs', 'task-dag.csv');
const dag = new Map();
if (fs.existsSync(dagFile)) {
  const L = fs.readFileSync(dagFile, 'utf8').trim().split(/\r?\n/);
  const h = L[0].split(',');
  const ix = n => h.indexOf(n);
  for (const l of L.slice(1)) {
    const c = l.split(',');
    dag.set(c[ix('task_id')], { est: Number(c[ix('estimate_days')]), pre: (c[ix('prerequisites')] || '').split(/\s+/).filter(Boolean) });
  }
}
for (const [id, { fm }] of briefs) {
  const d = dag.get(id);
  if (!d) {
    if (fm.module !== 'v1' && fm.module !== 'release') err(id, 'task id not in specs/task-dag.csv (only module v1/release briefs may be outside it)');
    continue;
  }
  if (Math.abs(d.est - Number(fm.estimate_days)) > 0.01) err(id, `estimate_days ${fm.estimate_days} differs from task-dag.csv ${d.est}`);
  const a = [...(fm.depends_on || [])].sort().join(' '), b = [...d.pre].sort().join(' ');
  if (a !== b) err(id, `depends_on [${a}] differs from task-dag.csv [${b}]`);
}
for (const id of dag.keys()) if (!briefs.has(id) && briefs.size) err(id, 'task in specs/task-dag.csv has no brief');

// fakes: the owner task of every fake a brief uses must be the task itself or an ancestor (D-079)
const fakesFile = path.join(ROOT, 'specs', 'fakes.csv');
const fakeOwner = new Map();
if (fs.existsSync(fakesFile)) {
  for (const l of fs.readFileSync(fakesFile, 'utf8').trim().split(/\r?\n/).slice(1)) {
    const c = l.split(',');
    fakeOwner.set(c[0], c[3]);
  }
}
function ancestors(id, seen = new Set()) {
  const b = briefs.get(id);
  for (const d of (b && b.fm.depends_on) || []) if (!seen.has(d)) { seen.add(d); ancestors(d, seen); }
  return seen;
}
for (const [id, { body }] of briefs) {
  const used = new Set([...body.matchAll(/\b(Fake[A-Z]\w+|MutableBusinessClock)\b/g)].map(m => m[1]));
  if (!used.size) continue;
  const anc = ancestors(id);
  const filesSec = (body.match(/^## Files to create or modify\s*$([\s\S]*?)(?=^## )/m) || ['', ''])[1];
  for (const f of used) {
    if (/(Test|IT|Tests)$/.test(f)) continue;            // test classes such as FakeConformanceTest are not fakes
    const o = fakeOwner.get(f);
    if (!o) {
      // a module-internal fake (06-contracts s10 MODULE_INTERNAL_FAKES) is allowed only in the brief that creates it
      if (!filesSec.includes(f)) err(id, `uses ${f}, which is neither in specs/fakes.csv nor created by this task`);
      continue;
    }
    if (o !== id && !anc.has(o)) err(id, `uses ${f} owned by ${o}, which is not an ancestor`);
  }
}

// v1 citations: $V1_REPO/src/... paths must exist in the sibling v1 checkout (D-086). LINT_SKIP_V1=1 skips this check
// where no v1 checkout exists (CI without the V1_REPOSITORY variable); run it locally before changing a brief.
// The default is the folder next to the main checkout, also from a worktree (../sw-wt/<ID>), via git's common directory.
function v1Default() {
  try {
    const common = require('child_process').execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
    return path.resolve(path.dirname(common), '..', 'softwater-backend');
  } catch { return path.resolve(ROOT, '..', 'softwater-backend'); }
}
const V1 = process.env.V1_REPO || v1Default();
if (process.env.LINT_SKIP_V1 === '1') console.log('v1 citation check skipped (LINT_SKIP_V1=1)');
else for (const [id, { body }] of briefs) {
  for (const m of body.matchAll(/`\$V1_REPO\/([^`#:\s]+)/g)) {
    if (!fs.existsSync(path.join(V1, m[1]))) err(id, `v1 path not found: $V1_REPO/${m[1]}`);
  }
}

// cycles
const state = {};
function dfs(id, stack) {
  if (state[id] === 2) return;
  if (state[id] === 1) { err(id, `dependency cycle: ${[...stack, id].join(' -> ')}`); return; }
  state[id] = 1;
  const b = briefs.get(id);
  for (const d of (b && b.fm.depends_on) || []) if (briefs.has(d)) dfs(d, [...stack, id]);
  state[id] = 2;
}
for (const id of briefs.keys()) dfs(id, []);
// a dependency must be scheduled no later than its dependant
for (const [id, { fm }] of briefs) for (const d of fm.depends_on || []) {
  const b = briefs.get(d);
  if (!b) continue;
  if (fm.due === 'DONE' && b.fm.due !== 'DONE') err(id, `DONE but its dependency ${d} is not`);
  else if (fm.due !== 'DONE' && b.fm.due !== 'DONE' && b.fm.due > fm.due) err(id, `due ${fm.due} earlier than dependency ${d} due ${b.fm.due}`);
}

if (!quiet) console.log(`${briefs.size} briefs checked`);
if (errors.length) { console.error(errors.join('\n')); console.error(`\nBRIEF LINT: FAIL (${errors.length} problems)`); process.exit(1); }
console.log('BRIEF LINT: PASS');
