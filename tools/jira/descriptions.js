#!/usr/bin/env node
// Builds the Jira description (Markdown) of every task and subtask from its brief, the same text that was pushed in
// November 2026. Rebuilt on 2026-12-08 after the original generator was lost; checked against all 420 live descriptions.
//
// Usage:
//   node tools/jira/descriptions.js                 write tools/agents/out/jira/<ID>.md for all tasks and subtasks
//   node tools/jira/descriptions.js PI-04 PI-04.1   print the given descriptions to stdout
//   node tools/jira/descriptions.js --check FILE... compare with Jira search exports (JSON with issues.nodes[].fields
//                                                   {summary, description}); exit 1 on any difference
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT, plan, keys, subtaskKeys, brief, taskIds, SPRINT_NAME } = require('./lib');

const P = Object.fromEntries(plan().map(p => [p.id, p]));
const K = keys();
const SK = subtaskKeys();
const code = xs => xs.length ? xs.map(x => '`' + x + '`').join(', ') : 'none';

function taskDescription(id) {
  const b = brief(id), p = P[id];
  if (!p) throw new Error(`${id}: not in jira/plan.csv`);
  // 3.0 (D-S3-158): sprint and due come from the plan; a DONE card has neither
  const when = p.due === 'DONE' ? '**Sprint:** done before the 3.0 plan' : `**Sprint:** ${SPRINT_NAME[p.sprint]} | **Due:** ${p.due}`;
  const header = [
    `**Task ID:** ${id} | **Release:** ${p.release} | ${when} | **Estimate:** ${b.estimate} d | **Module:** ${b.module}`,
    `**Blocked by (task ids):** ${b.dependsOn.join(', ') || 'none'} | **Blocks:** ${b.blocks.join(', ') || 'none'} (Jira "Blocks" links mirror these; find a task by its label task-<id>)`,
    `**Brief (source of truth):** \`softwater-backend-v2/jira/tasks/${id}.md\` | **Spec:** \`${b.spec}\` sections ${b.specSections.join(', ')}`,
    `**Contracts:** ${code(b.contracts)} | **Schema files:** ${code(b.schemaFiles)}`,
  ];
  return header.join('\n') + '\n\n---\n' + b.body.replace(/^\n+/, '').replace(/\n+$/, '') + '\n';
}

function subtaskDescriptions(id) {
  const b = brief(id), key = K[id], out = {};
  // Before jira/keys.csv maps the parent (a new Jira project), name it by task id only.
  const parentRef = key ? `${id} (${key})` : id;
  b.subtasks.forEach((s, i) => {
    const t = b.subtaskTable[s.id];
    if (!t) throw new Error(`${s.id}: not in the Subtasks table of ${id}`);
    const prev = i > 0 ? b.subtasks[i - 1].id : null;
    const order = prev ? (b.zeroOverlap ? `starts after ${prev} passes its acceptance check (zero overlap)` : `after ${prev}`) : `first subtask of ${id}`;
    const extra = s.id === 'PI-01.2' ? '. Also blocked by T0-SPIKE-C (Jira link): it creates `PostgresTestContainer` with the Testcontainers 2 names that T0-SPIKE-C records in S0-15' : '';
    out[s.id] = [
      `**Subtask:** ${s.id} (${i + 1} of ${b.subtasks.length}) | **Parent task:** ${parentRef} | **Estimate:** ${t.estimate} | **Module:** ${b.module}`,
      `**Order:** ${order}${extra}`,
      `**Brief (source of truth):** \`softwater-backend-v2/jira/tasks/${id}.md\`, section Subtasks. Goal, files, behaviour, tests and rules are in the parent task ${key || id}.`,
      '', '## Acceptance check', '', t.check, '',
      '## Done when', '', `- [ ] ${t.check.replace(/\.$/, '')}.`,
    ].join('\n') + '\n';
  });
  return out;
}

function all() {
  const out = {};
  for (const id of taskIds()) { out[id] = taskDescription(id); Object.assign(out, subtaskDescriptions(id)); }
  return out;
}

// Plain-text comparison: Jira re-renders Markdown (bullets, escapes, checkboxes, issue keys as smart links),
// so markup characters and whitespace are dropped on both sides before comparing.
const norm = s => s.replace(/\r/g, '').replace(/https:\/\/[a-z0-9.-]+\/browse\/([A-Z][A-Z0-9]*-\d+)#icft=[A-Z][A-Z0-9]*-\d+/g, '$1')
  .replace(/&#92;/g, '\\').replace(/\\(.)/g, '$1').replace(/☐/g, '').replace(/[*_`#|\-\[\]>\s]/g, '');

function check(files) {
  const want = all();
  const nodes = files.flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).issues.nodes);
  const seen = new Set(), errs = [];
  for (const n of nodes) {
    const id = n.fields.summary.split(':')[0];
    if (!want[id]) { errs.push(`${n.key} ${id}: no brief text for this issue`); continue; }
    seen.add(id);
    const a = norm(n.fields.description || ''), b = norm(want[id]);
    if (a !== b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; errs.push(`${id} ${n.key}: differs at ${i}: jira[${a.slice(i, i + 50)}] brief[${b.slice(i, i + 50)}]`); }
  }
  console.log(`compared ${seen.size} issues (${nodes.length} in exports, ${Object.keys(want).length} generated); differences ${errs.length}`);
  errs.slice(0, 40).forEach(e => console.log('  ' + e));
  return errs.length ? 1 : 0;
}

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a[0] === '--check') process.exit(check(a.slice(1)));
  const d = all();
  if (a.length) { for (const id of a) { if (!d[id]) { console.error('unknown id ' + id); process.exit(2); } process.stdout.write(d[id]); } }
  else {
    const dir = path.join(ROOT, 'tools/agents/out/jira');
    fs.mkdirSync(dir, { recursive: true });
    for (const [id, s] of Object.entries(d)) fs.writeFileSync(path.join(dir, id + '.md'), s);
    console.log(`wrote ${Object.keys(d).length} descriptions to tools/agents/out/jira/`);
  }
}
module.exports = { taskDescription, subtaskDescriptions, all, norm };
