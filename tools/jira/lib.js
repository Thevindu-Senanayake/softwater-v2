// Shared readers for briefs, plan and Jira key maps (used by tools/jira and tools/agents). Node only, no dependencies.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SITE = process.env.JIRA_SITE || 'https://thevindu-senanayake.atlassian.net';
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const csv = rel => read(rel).trim().split('\n').slice(1).map(l => l.split(','));

// 3.0 weekly sprints (D-S3-158): W01 = Mon 14 Dec 2026 .. Sun 20 Dec 2026 (Asia/Colombo), then every 7 days
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SPRINT_NAME = {};
for (let n = 1; n <= 30; n++) {
  const a = new Date(Date.UTC(2026, 11, 14 + 7 * (n - 1))), b = new Date(a.getTime() + 6 * 864e5);
  const d = x => `${MON[x.getUTCMonth()]} ${x.getUTCDate()}`;
  const w = 'W' + String(n).padStart(2, '0');
  SPRINT_NAME[w] = `${w} (${d(a)}-${a.getUTCMonth() === b.getUTCMonth() ? b.getUTCDate() : d(b)})`;
}
// Jira sprint ids of the SW2 board (36), written when the sprints are created (jira/sprint-ids.csv: sprint,id)
const SPRINT_ID = fs.existsSync(path.join(ROOT, 'jira/sprint-ids.csv'))
  ? Object.fromEntries(csv('jira/sprint-ids.csv').map(c => [c[0], +c[1]])) : {};

function plan() {
  return csv('jira/plan.csv').map(c => ({ id: c[0], epic: c[1], release: c[2], sprint: c[3], due: c[4], stream: c[5], start: +c[6], finish: +c[7] }));
}
function keys() { return Object.fromEntries(csv('jira/keys.csv').map(c => [c[0], c[1]])); }
function subtaskKeys() { return Object.fromEntries(csv('jira/subtask-keys.csv').map(c => [c[0], c[1]])); }

const list = v => { v = (v || '').trim(); if (!v || v === '[]') return []; return v.replace(/^\[|\]$/g, '').split(',').map(x => x.trim().replace(/^"|"$/g, '')).filter(Boolean); };

function brief(id) {
  const raw = read(`jira/tasks/${id}.md`);
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${id}: no front matter`);
  const fm = m[1];
  const g = k => (fm.match(new RegExp('^' + k + ':\\s*(.*)$', 'm')) || [])[1];
  const subs = [...fm.matchAll(/^\s+- \{ id: ([^,]+), summary: "(.*)", estimate_days: ([\d.]+) \}$/gm)].map(x => ({ id: x[1], summary: x[2], est: x[3] }));
  // the Subtasks table of the body carries the acceptance check of each subtask
  const table = {};
  const sec = m[2].split(/^## Subtasks\s*$/m)[1] || '';
  // split a table row on '|' that is neither escaped nor inside a `code span`
  const cells = line => { const out = []; let cur = '', tick = false; for (let i = 0; i < line.length; i++) { const ch = line[i];
    if (ch === '`') tick = !tick; if (ch === '|' && !tick && line[i - 1] !== '\\') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  for (const line of sec.split('\n')) {
    const c = cells(line).map(s => s.trim());
    if (c.length >= 6 && /^[A-Z][A-Z0-9-]*\.\d+$/.test(c[1])) table[c[1]] = { summary: c[2], estimate: c[3], check: c[4] };
  }
  return {
    id, fm, body: m[2], summary: g('summary'), epic: g('epic'), module: g('module'), release: g('release'), sprint: g('sprint'),
    due: g('due'), estimate: g('estimate_days'), spec: g('spec'), specSections: list(g('spec_sections')),
    dependsOn: list(g('depends_on')), blocks: list(g('blocks')), labels: list(g('labels')),
    contracts: list(g('contracts')), schemaFiles: list(g('schema_files')), subtasks: subs, subtaskTable: table,
    zeroOverlap: /Zero overlap: each subtask starts after the one above passes its acceptance check\./.test(raw),
  };
}
// the cards of the 3.0 executable graph (specs/task-dag.csv); v1 briefs of the old project SW are left out
function taskIds() {
  const dag = new Set(csv('specs/task-dag.csv').map(c => c[0]));
  return fs.readdirSync(path.join(ROOT, 'jira/tasks')).filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, '')).filter(id => dag.has(id)).sort();
}

module.exports = { ROOT, SITE, read, csv, plan, keys, subtaskKeys, brief, taskIds, SPRINT_NAME, SPRINT_ID };
