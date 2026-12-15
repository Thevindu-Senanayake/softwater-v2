#!/usr/bin/env node
// Pushes the 3.0 plan to Jira project SW2 (board 36): weekly sprints, then for every task the description, due date,
// start date, story points, labels and sprint; subtasks of the cards that have them; Blocks links of the DAG; epic dues.
// Needs JIRA_EMAIL and JIRA_API_TOKEN in the environment (never on the command line). Idempotent: safe to re-run.
// Usage: node tools/jira/push-3.0.js <stage>... [--only ID,ID] [--dry]
//   stages: sprints issues subtasks links epics
'use strict';
const fs = require('fs'), path = require('path');
const { ROOT, SITE, csv, plan, keys, subtaskKeys, brief, taskIds, SPRINT_NAME } = require('./lib');
const { taskDescription, subtaskDescriptions } = require('./descriptions');
const { convert } = require('./md2adf');
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const oi = args.indexOf('--only'); const ONLY = oi >= 0 ? new Set(args[oi + 1].split(',')) : null;
const stages = args.filter(a => ['sprints', 'issues', 'subtasks', 'links', 'epics'].includes(a));
const { JIRA_EMAIL, JIRA_API_TOKEN } = process.env;
if (!JIRA_EMAIL || !JIRA_API_TOKEN) throw new Error('set JIRA_EMAIL and JIRA_API_TOKEN in the environment');
const AUTH = 'Basic ' + Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString('base64');
const BOARD = 36;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(method, url, body) {
  if (DRY && method !== 'GET') { console.log('DRY', method, url, body ? JSON.stringify(body).slice(0, 120) : ''); return {}; }
  for (let t = 0; t < 5; t++) {
    const r = await fetch(new URL(url, SITE), { method, headers: { Authorization: AUTH, Accept: 'application/json', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429) { await sleep(2000 * (t + 1)); continue; }
    const txt = await r.text();
    if (!r.ok) throw new Error(`${method} ${url} -> ${r.status} ${txt.slice(0, 300)}`);
    await sleep(120);
    return txt ? JSON.parse(txt) : {};
  }
  throw new Error('rate limited: ' + url);
}
const P = Object.fromEntries(plan().map(p => [p.id, p]));
const K = keys();
const wk = s => +s.slice(1);
const monday = n => new Date(Date.UTC(2026, 11, 14 + 7 * (n - 1)));
const iso = d => d.toISOString().slice(0, 10);
const sprintIdsFile = path.join(ROOT, 'jira/sprint-ids.csv');
const sprintIds = () => fs.existsSync(sprintIdsFile) ? Object.fromEntries(csv('jira/sprint-ids.csv').map(c => [c[0], +c[1]])) : {};

async function sprints() {
  const ws = [...new Set(plan().map(p => p.sprint).filter(s => /^W\d+$/.test(s)))].sort();
  const have = [];
  for (let at = 0; ; at += 50) { const j = await api('GET', `/rest/agile/1.0/board/${BOARD}/sprint?startAt=${at}&maxResults=50`); have.push(...j.values); if (j.isLast) break; }
  const ids = sprintIds(); const lines = ['sprint,id'];
  for (const w of ws) {
    const n = wk(w), name = SPRINT_NAME[w];
    const end = new Date(monday(n).getTime() + 6 * 864e5);
    const body = { name, startDate: iso(monday(n)) + 'T03:00:00.000Z', endDate: iso(end) + 'T15:00:00.000Z' };
    let s = have.find(x => x.name === name) || (n === 1 ? have.find(x => x.id === 58) : null);
    if (s) { if (s.name !== name) await api('PUT', `/rest/agile/1.0/sprint/${s.id}`, { name, state: s.state, startDate: body.startDate, endDate: body.endDate }); ids[w] = s.id; }
    else { const r = await api('POST', '/rest/agile/1.0/sprint', { ...body, originBoardId: BOARD }); ids[w] = r.id; }
    lines.push(`${w},${ids[w]}`); console.log(w, ids[w], name);
  }
  if (!DRY) fs.writeFileSync(sprintIdsFile, lines.join('\n') + '\n');
}

async function issues() {
  const ids = sprintIds(); const bySprint = {};
  for (const id of taskIds()) {
    if (ONLY && !ONLY.has(id)) continue;
    const p = P[id], key = K[id]; if (!key) { console.log('no key', id); continue; }
    const b = brief(id);
    const f = { description: convert(taskDescription(id)), labels: ['task-' + id, ...b.labels.filter(l => /^[\w-]+$/.test(l))], customfield_10016: +b.estimate };
    if (/^W\d+$/.test(p.sprint)) {
      f.duedate = p.due; f.customfield_10015 = iso(monday(wk(p.sprint))) <= p.due ? iso(monday(wk(p.sprint))) : p.due;
      (bySprint[p.sprint] = bySprint[p.sprint] || []).push(key);
    }
    await api('PUT', `/rest/api/3/issue/${key}`, { fields: f });
    console.log('updated', id, key);
  }
  for (const [w, ks] of Object.entries(bySprint)) for (let i = 0; i < ks.length; i += 50) await api('POST', `/rest/agile/1.0/sprint/${ids[w]}/issue`, { issues: ks.slice(i, i + 50) });
  console.log('sprint assignment done');
}

async function subtasks() {
  const SK = subtaskKeys(); const lines = fs.readFileSync(path.join(ROOT, 'jira/subtask-keys.csv'), 'utf8').trim().split('\n');
  for (const id of taskIds()) {
    if (ONLY && !ONLY.has(id)) continue;
    const b = brief(id); if (!b.subtasks.length) continue;
    const desc = subtaskDescriptions(id);
    for (const s of b.subtasks) {
      let key = SK[s.id];
      const fields = { summary: `${s.id}: ${s.summary}`.slice(0, 250), description: convert(desc[s.id]), labels: ['task-' + id] };
      if (key) { await api('PUT', `/rest/api/3/issue/${key}`, { fields }); console.log('updated sub', s.id, key); }
      else {
        const r = await api('POST', '/rest/api/3/issue', { fields: { ...fields, project: { key: 'SW2' }, issuetype: { id: '10053' }, parent: { key: K[id] }, customfield_10016: +s.est } });
        key = r.key; lines.push(`${s.id},${key},${id}`); console.log('created sub', s.id, key);
      }
    }
  }
  if (!DRY) fs.writeFileSync(path.join(ROOT, 'jira/subtask-keys.csv'), lines.join('\n') + '\n');
}

async function links() {
  const dag = csv('specs/task-dag.csv').map(c => [c[0], (c[3] || '').split(/\s+/).filter(Boolean)]);
  const existing = new Set();
  let token;
  do {
    const u = `/rest/api/3/search/jql?jql=${encodeURIComponent('project = SW2 AND issuetype = Task')}&fields=issuelinks&maxResults=100${token ? '&nextPageToken=' + token : ''}`;
    const j = await api('GET', u);
    for (const i of j.issues) for (const l of i.fields.issuelinks || []) if (l.type.name === 'Blocks' && l.inwardIssue) existing.add(`${l.inwardIssue.key}>${i.key}`);
    token = j.isLast ? null : j.nextPageToken;
  } while (token);
  let n = 0;
  for (const [id, pre] of dag) for (const p of pre) {
    if (ONLY && !ONLY.has(id)) continue;
    if (!K[id] || !K[p]) continue;
    const a = K[p], b = K[id];                       // a blocks b
    if (existing.has(`${a}>${b}`) || existing.has(`${b}>${a}`)) continue;
    await api('POST', '/rest/api/3/issueLink', { type: { name: 'Blocks' }, inwardIssue: { key: a }, outwardIssue: { key: b } }); n++;
  }
  console.log('links created', n);
}

async function epics() {
  const E = Object.fromEntries(csv('jira/epic-keys.csv').map(c => [c[1], c[1]]));
  const byEpic = {};
  for (const p of plan()) if (/^\d{4}/.test(p.due)) { const e = byEpic[p.epic] = byEpic[p.epic] || { min: '9', max: '0' }; const st = iso(monday(wk(p.sprint))) <= p.due ? iso(monday(wk(p.sprint))) : p.due; if (st < e.min) e.min = st; if (p.due > e.max) e.max = p.due; }
  for (const [epic, r] of Object.entries(byEpic)) {
    const ep = csv('jira/epic-keys.csv').find(c => c[1] === epic); if (!ep) { console.log('no epic key', epic); continue; }
    await api('PUT', `/rest/api/3/issue/${epic}`, { fields: { duedate: r.max, customfield_10015: r.min } }); console.log('epic', epic, r.min, r.max);
  }
}

(async () => { for (const s of stages) { console.log('== ' + s); await { sprints, issues, subtasks, links, epics }[s](); } })().catch(e => { console.error(e.message); process.exit(1); });
