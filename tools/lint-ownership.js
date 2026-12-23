#!/usr/bin/env node
// File-ownership lint for the task briefs. node tools/lint-ownership.js [--root DIR] [--json] [--write-baseline]
// Reads the "Files to create or modify" table of every jira/tasks/*.md (v1 cards skipped), the DAG (specs/task-dag.csv)
// and `git ls-files`, and fails on collisions that make a builder stop or two parallel builders overwrite each other:
//   R1 two cards both "create" the same file                     (one owner per new file; use create/modify to share)
//   R2 a "modify" row whose file is not on main and has no creator among the card's ancestors
//   R3 a "create" row for a file that already exists on main      (say create/modify or replace; skipped for DONE cards)
//   R4 a directory or wildcard row                                (name each file, or register an owned tree in specs/owned-trees.csv)
//   R7 owners of one registered tree must be ordered by the DAG; R8 a tree registry entry that no row uses
//   R5 a file written by cards the DAG does not order             (register it in specs/shared-files.csv with a policy)
// "On main" means the base ref: --base REF, else origin/main when it exists, else the working tree (git ls-files).
// Known, accepted findings live in specs/ownership-baseline.csv as `rule,card,path`; only new findings fail.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.resolve(opt('--root', path.join(__dirname, '..')));

function git(...args) {
  const r = cp.spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout : '';
}
function expand(p) {
  const m = p.match(/\{([^{}]+)\}/);
  return m ? m[1].split(',').flatMap(x => expand(p.replace(m[0], x.trim()))) : [p];
}
function csv(file) {
  const f = path.join(ROOT, file);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).slice(1).filter(l => l.trim()).map(l => l.split(',')) : [];
}

function analyze() {
  const dag = new Map();
  for (const c of csv('specs/task-dag.csv')) dag.set(c[0], (c[3] || '').split(' ').filter(Boolean));
  const memo = new Map();
  const anc = id => { if (memo.has(id)) return memo.get(id); const s = new Set(); memo.set(id, s);
    for (const p of dag.get(id) || []) { s.add(p); for (const a of anc(p)) s.add(a); } return s; };
  // files on the base branch, not on this branch: a task branch creates its own files, which must not count as "already on main"
  const ref = opt('--base', '') || (git('rev-parse', '--verify', '-q', 'origin/main') ? 'origin/main' : '');
  const onMain = new Set((ref ? git('ls-tree', '-r', '--name-only', ref) : git('ls-files')).split('\n').filter(Boolean));
  const shared = new Map(csv('specs/shared-files.csv').map(c => [c[0], c[1]]));
  const trees = new Map(csv('specs/owned-trees.csv').map(c => [c[0], c[1].split(' ').filter(Boolean)]));
  const treeUsed = new Set();

  const rows = [], done = new Set();
  const dir = path.join(ROOT, 'jira', 'tasks');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort()) {
    const id = f.slice(0, -3), t = fs.readFileSync(path.join(dir, f), 'utf8');
    if (/^module:\s*v1\s*$/m.test(t)) continue;
    if (/^due:\s*DONE\s*$/m.test(t)) done.add(id);
    const sec = (t.split(/^## Files to create or modify\s*$/m)[1] || '').split(/^## /m)[0];
    // path macros: Paths: `C/` = `app/src/main/java/...`; a row path starting with a macro is expanded
    const macros = [...sec.matchAll(/`([A-Za-z]+\/)`\s*=\s*`([^`]+)`/g)].map(m => [m[1], m[2]]);
    for (const line of sec.split('\n')) {
      const m = line.match(/^\|\s*(.+?)\s*\|\s*(create\/modify|create|modify|delete)\b[^|]*\|/i);
      if (!m) continue;
      let last = '';
      for (const raw of [...m[1].matchAll(/`([^`]+)`/g)].map(x => x[1])) for (const p0 of expand(raw).flatMap(x => x.split(/,\s+/))) {
        let p = p0;
        for (const [k, v] of macros) if (p.startsWith(k)) { p = v + p.slice(k.length); break; }
        if (p.includes('/')) last = p.slice(0, p.lastIndexOf('/') + 1); else if (last) p = last + p;
        rows.push({ id, path: p, act: m[2].toLowerCase() });
      }
    }
  }

  const found = []; // {rule, card, path, msg}
  const add = (rule, card, p, msg) => found.push({ rule, card, path: p, msg });
  const by = new Map();
  for (const r of rows) { if (/\*|\/$/.test(r.path)) {
      if (trees.has(r.path) && trees.get(r.path).includes(r.id)) { treeUsed.add(r.path); continue; }
      add('R4', r.id, r.path, `directory or wildcard row '${r.path}': name each file or register an owned tree`); continue; }
    if (!by.has(r.path)) by.set(r.path, []); by.get(r.path).push(r); }
  const ordered = (a, b) => anc(a).has(b) || anc(b).has(a);

  for (const [p, rs] of by) {
    const live = rs.filter(r => !done.has(r.id));
    const creates = live.filter(r => r.act === 'create');
    if (creates.length > 1) for (const r of creates) add('R1', r.id, p, `also created by ${creates.filter(x => x !== r).map(x => x.id).join(', ')}`);
    if (!onMain.has(p)) for (const r of live.filter(x => x.act === 'modify')) {
      if (!rs.some(x => x !== r && (x.act === 'create' || x.act === 'create/modify') && (anc(r.id).has(x.id) || done.has(x.id))))
        add('R2', r.id, p, 'modifies a file that is not on main and that no ancestor card creates');
    }
    if (onMain.has(p)) for (const r of live.filter(x => x.act === 'create')) add('R3', r.id, p, "'create' of a file that already exists on main: say create/modify");
    const writers = [...new Set(live.filter(r => r.act !== 'delete').map(r => r.id))];
    if (writers.length > 1 && !shared.has(p)) {
      const bad = [];
      for (let i = 0; i < writers.length; i++) for (let j = i + 1; j < writers.length; j++) if (!ordered(writers[i], writers[j])) bad.push(`${writers[i]}/${writers[j]}`);
      if (bad.length) add('R5', writers[0], p, `written by ${writers.length} cards, ${bad.length} pairs unordered (e.g. ${bad.slice(0, 2).join(', ')}): register it in specs/shared-files.csv`);
    }
  }
  for (const [p, owners] of trees) {
    if (!treeUsed.has(p)) { add('R8', '-', p, 'listed in specs/owned-trees.csv but no brief row uses it'); continue; }
    for (let i = 0; i < owners.length; i++) for (let j = i + 1; j < owners.length; j++)
      if (!ordered(owners[i], owners[j])) add('R7', owners[i], p, `tree owners ${owners[i]} and ${owners[j]} are not ordered by the DAG`);
  }
  for (const p of shared.keys()) if (!by.has(p)) add('R6', '-', p, 'listed in specs/shared-files.csv but no brief writes it');
  return found;
}

const found = analyze();
const key = f => `${f.rule},${f.card},${f.path}`;
if (argv.includes('--write-baseline')) {
  fs.writeFileSync(path.join(ROOT, 'specs', 'ownership-baseline.csv'), 'rule,card,path\n' + [...new Set(found.filter(f => f.rule !== 'R6').map(key))].sort().join('\n') + '\n');
  console.log(`wrote specs/ownership-baseline.csv (${found.length} entries)`); process.exit(0);
}
const base = new Set(csv('specs/ownership-baseline.csv').map(c => c.join(',')));
const fresh = found.filter(f => !base.has(key(f)));
const stale = [...base].filter(b => !found.some(f => key(f) === b));
if (argv.includes('--json')) console.log(JSON.stringify({ found, fresh, stale }, null, 1));
for (const f of fresh) console.error(`${f.card}: [${f.rule}] ${f.path}: ${f.msg}`);
for (const s of stale) console.error(`baseline: entry '${s}' no longer applies: remove it from specs/ownership-baseline.csv`);
const n = fresh.length + stale.length;
console.error(n ? `\nOWNERSHIP LINT: FAIL (${n} problems)` : `OWNERSHIP LINT: PASS (${found.length} accepted in baseline)`);
process.exit(n ? 1 : 0);
