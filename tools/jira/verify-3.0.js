#!/usr/bin/env node
// Compares live SW2 with the repository: due, sprint, story points, label, description text, subtasks and Blocks links.
// Needs JIRA_EMAIL and JIRA_API_TOKEN in the environment. Exit 1 on any difference.
'use strict';
const { SITE, plan, keys, subtaskKeys, brief, taskIds, csv, SPRINT_NAME } = require('./lib');
const { taskDescription, subtaskDescriptions } = require('./descriptions');
const AUTH = 'Basic ' + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString('base64');
const get = async u => { const r = await fetch(new URL(u, SITE), { headers: { Authorization: AUTH, Accept: 'application/json' } }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
const flat = n => !n ? '' : n.type === 'text' ? n.text : n.type === 'hardBreak' ? ' ' : (n.content || []).map(flat).join(n.type === 'doc' ? ' ' : ' ');
const norm = s => s.replace(/(^|\s)\d+\.(?=\s)/g, '').replace(/[*_`#|\-\[\]>\s☐☑\\]/g, '');
(async () => {
  const P = Object.fromEntries(plan().map(p => [p.id, p])), K = keys(), SK = subtaskKeys();
  const live = {}; let token;
  do { const j = await get(`/rest/api/3/search/jql?jql=${encodeURIComponent('project = SW2 AND issuetype in (Task, Subtask)')}&fields=summary,duedate,description,labels,issuelinks,customfield_10016,customfield_10020,parent&maxResults=100${token ? '&nextPageToken=' + token : ''}`);
    for (const i of j.issues) live[i.key] = i.fields; token = j.isLast ? null : j.nextPageToken; } while (token);
  const errs = []; let n = 0, ns = 0;
  const dag = Object.fromEntries(csv('specs/task-dag.csv').map(c => [c[0], (c[3] || '').split(/\s+/).filter(Boolean)]));
  for (const id of taskIds()) {
    const f = live[K[id]]; if (!f) { errs.push(`${id}: no issue ${K[id]}`); continue; } n++;
    const p = P[id], b = brief(id), done = !/^W\d+$/.test(p.sprint);
    if (done && (f.customfield_10020 || []).length && /^T0-SPIKE/.test(id)) errs.push(`${id}: a Done spike must have no sprint`);
    if (!done) {
      if (f.duedate !== p.due) errs.push(`${id}: due ${f.duedate} != ${p.due}`);
      const sp = (f.customfield_10020 || []).map(s => s.name); if (!sp.includes(SPRINT_NAME[p.sprint])) errs.push(`${id}: sprint ${sp} != ${SPRINT_NAME[p.sprint]}`);
    }
    if (f.customfield_10016 !== +b.estimate) errs.push(`${id}: points ${f.customfield_10016} != ${b.estimate}`);
    if (!(f.labels || []).includes('task-' + id)) errs.push(`${id}: label task-${id} missing`);
    if (norm(flat(f.description)) !== norm(taskDescription(id))) { const a = norm(flat(f.description)), c = norm(taskDescription(id)); let i = 0; while (i < a.length && a[i] === c[i]) i++; errs.push(`${id}: description differs at ${i}/${c.length}: jira[${a.slice(i, i + 40)}] brief[${c.slice(i, i + 40)}]`); }
    const have = new Set((f.issuelinks || []).filter(l => l.type.name === 'Blocks' && l.inwardIssue).map(l => l.inwardIssue.key));
    const hv2 = new Set((f.issuelinks || []).filter(l => l.type.name === 'Blocks' && l.outwardIssue).map(l => l.outwardIssue.key));
    for (const pre of dag[id] || []) if (K[pre] && !(have.has(K[pre]) || hv2.has(K[pre]))) errs.push(`${id}: no Blocks link with prerequisite ${pre}`);
    for (const s of b.subtasks) { const sf = live[SK[s.id]]; ns++; if (!sf) errs.push(`${s.id}: no subtask issue`); else if (!sf.summary.startsWith(s.id + ':')) errs.push(`${s.id}: summary ${sf.summary}`); else if (sf.parent && sf.parent.key !== K[id]) errs.push(`${s.id}: wrong parent`); else if (sf.customfield_10016 !== +s.est) errs.push(`${s.id}: points ${sf.customfield_10016} != ${s.est}`); }
  }
  console.log(`checked ${n} tasks, ${ns} subtasks; differences ${errs.length}`); errs.slice(0, 60).forEach(e => console.log('  ' + e)); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e.message); process.exit(2); });
