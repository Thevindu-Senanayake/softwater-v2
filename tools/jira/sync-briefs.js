#!/usr/bin/env node
// Rewrites the planning fields of every brief's front matter from the graph and the plan (PI3-00, spec 11 §0:
// "Briefs ... with depends_on equal to the DAG edges"): depends_on and blocks from specs/task-dag.csv; epic, release,
// sprint and due from jira/plan.csv. The v2 field 'tier' is removed. Body text is never touched.
// Usage: node tools/jira/sync-briefs.js [--check]   (--check: exit 1 if any brief would change)
'use strict';
const fs = require('fs'), path = require('path');
const { ROOT, csv } = require('./lib');
const CHECK = process.argv.includes('--check');
const dag = new Map(csv('specs/task-dag.csv').map(c => [c[0], (c[3] || '').split(/\s+/).filter(Boolean)]));
const kids = new Map([...dag.keys()].map(id => [id, []]));
for (const [id, pre] of dag) for (const p of pre) kids.get(p).push(id);
const plan = new Map(csv('jira/plan.csv').map(c => [c[0], { epic: c[1], release: c[2], sprint: c[3], due: c[4] }]));
const sortIds = a => [...a].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
const dir = path.join(ROOT, 'jira', 'tasks');
let changed = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.md'))) {
  const id = f.slice(0, -3);
  if (!dag.has(id)) continue;                       // v1 briefs stay outside the graph
  const p = plan.get(id);
  if (!p) { console.error(`${id}: in task-dag.csv but not in jira/plan.csv`); process.exit(1); }
  const file = path.join(dir, f), text = fs.readFileSync(file, 'utf8');
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) { console.error(`${id}: no front matter`); process.exit(1); }
  let fm = m[1].split('\n').filter(l => !/^(tier|release):/.test(l));
  const set = (k, v, after) => {
    const i = fm.findIndex(l => l.startsWith(k + ':'));
    if (i >= 0) fm[i] = `${k}: ${v}`;
    else fm.splice(fm.findIndex(l => l.startsWith(after + ':')) + 1, 0, `${k}: ${v}`);
  };
  set('epic', p.epic, 'summary');
  set('release', p.release, 'module');
  set('sprint', p.sprint, 'release');
  set('due', p.due, 'sprint');
  set('depends_on', `[${sortIds(dag.get(id)).join(', ')}]`, 'estimate_days');
  set('blocks', `[${sortIds(kids.get(id)).join(', ')}]`, 'depends_on');
  const next = text.replace(m[0], `---\n${fm.join('\n')}\n---\n`);
  if (next !== text) { changed++; if (CHECK) console.error(`${id}: front matter out of date`); else fs.writeFileSync(file, next); }
}
console.log(`${changed} brief(s) ${CHECK ? 'out of date' : 'updated'}`);
if (CHECK && changed) process.exit(1);
