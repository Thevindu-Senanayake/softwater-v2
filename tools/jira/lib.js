// Shared readers for briefs, plan and Jira key maps (used by tools/jira and tools/agents). Node only, no dependencies.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SITE = process.env.JIRA_SITE || 'https://thevindu-senanayake.atlassian.net';
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const csv = rel => read(rel).trim().split('\n').slice(1).map(l => l.split(','));

const SPRINT_NAME = {
  S1: 'S1 (Nov 16-22)', S2: 'S2 (Nov 23-29)', S3: 'S3 (Nov 30-Dec 6)', S4: 'S4 (Dec 7-13)', S5: 'S5 (Dec 14-20)',
  S6: 'S6 (Dec 21-27)', S7: 'S7 (Dec 28-31)', S8: 'S8 (Jan 4-10)', S9: 'S9 (Jan 11-17)', S10: 'S10 (Jan 18-24)',
  S11: 'S11 (Jan 25-31)', S12: 'S12 (Feb 1-7)', S13: 'S13 (Feb 8-14)', S14: 'S14 (Feb 15-21)', S15: 'S15 (Feb 22-28)',
  S16: 'S16 (Mar 1-7)', S17: 'S17 (Mar 8-14)',
};
// Jira sprint ids of board 3 (S1=3 ... S17=19)
const SPRINT_ID = Object.fromEntries(Object.keys(SPRINT_NAME).map((s, i) => [s, i + 3]));

function plan() {
  return csv('jira/plan.csv').map(c => ({ id: c[0], epic: c[1], tier: c[2], sprint: c[3], due: c[4], stream: c[5], start: +c[6], finish: +c[7] }));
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
    id, fm, body: m[2], summary: g('summary'), epic: g('epic'), module: g('module'), tier: g('tier'), sprint: g('sprint'),
    due: g('due'), estimate: g('estimate_days'), spec: g('spec'), specSections: list(g('spec_sections')),
    dependsOn: list(g('depends_on')), blocks: list(g('blocks')), labels: list(g('labels')),
    contracts: list(g('contracts')), schemaFiles: list(g('schema_files')), subtasks: subs, subtaskTable: table,
    zeroOverlap: /Zero overlap: each subtask starts after the one above passes its acceptance check\./.test(raw),
  };
}
function taskIds() { return fs.readdirSync(path.join(ROOT, 'jira/tasks')).filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, '')).sort(); }

module.exports = { ROOT, SITE, read, csv, plan, keys, subtaskKeys, brief, taskIds, SPRINT_NAME, SPRINT_ID };
