#!/usr/bin/env node
// Exports the Jira status of every task to tools/agents/out/jira-status.json, the input of tools/agents/ready.js and of
// the Obsidian vault's status sync.
//
// Two sources:
//   node tools/jira/status.js --from-export FILE...   Jira search results saved as JSON (issues.nodes[] or issues[] with
//                                                     fields.summary, fields.status.name, optional labels and assignee),
//                                                     e.g. from the Atlassian MCP searchJiraIssuesUsingJql tool
//   node tools/jira/status.js --rest                  Jira Cloud REST API; needs JIRA_EMAIL and JIRA_API_TOKEN in the
//                                                     environment (never on the command line), JIRA_SITE optional
// Output: { generatedAt, source, tasks: { "PI-04": { key, status, labels, assignee } } }
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT, SITE, taskIds } = require('./lib');

const OUT = path.join(ROOT, 'tools/agents/out/jira-status.json');

function fromNodes(nodes) {
  const tasks = {};
  for (const n of nodes) {
    const f = n.fields || {};
    const id = String(f.summary || '').split(':')[0];
    if (!/^[A-Z][A-Z0-9-]*$/.test(id)) continue;                 // subtasks ("PI-04.1: ...") and epics are skipped
    tasks[id] = { key: n.key, status: f.status && f.status.name, labels: f.labels || [], assignee: f.assignee ? f.assignee.displayName : null };
  }
  return tasks;
}

async function fromRest() {
  const { JIRA_EMAIL, JIRA_API_TOKEN } = process.env;
  if (!JIRA_EMAIL || !JIRA_API_TOKEN) throw new Error('set JIRA_EMAIL and JIRA_API_TOKEN in the environment');
  const auth = 'Basic ' + Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString('base64');
  const nodes = [];
  let token;
  do {
    const u = new URL('/rest/api/3/search/jql', SITE);
    u.searchParams.set('jql', 'project = SW2 AND issuetype = Task ORDER BY key');
    u.searchParams.set('fields', 'summary,status,labels,assignee');
    u.searchParams.set('maxResults', '100');
    if (token) u.searchParams.set('nextPageToken', token);
    const r = await fetch(u, { headers: { Authorization: auth, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`Jira answered ${r.status} ${r.statusText}`);
    const j = await r.json();
    nodes.push(...(j.issues || []));
    token = j.isLast ? null : j.nextPageToken;
  } while (token);
  return fromNodes(nodes);
}

function write(tasks, source) {
  const ids = taskIds();
  const missing = ids.filter(id => !tasks[id]);
  const unknown = Object.keys(tasks).filter(id => !ids.includes(id));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), source, tasks }, null, 1) + '\n');
  const by = {};
  for (const t of Object.values(tasks)) by[t.status] = (by[t.status] || 0) + 1;
  console.log(`tasks ${Object.keys(tasks).length} | ${Object.entries(by).map(([s, n]) => `${s} ${n}`).join(' | ')} -> tools/agents/out/jira-status.json`);
  if (missing.length) console.log('  no Jira issue found for: ' + missing.join(', '));
  if (unknown.length) console.log('  Jira tasks without a brief: ' + unknown.join(', '));
  return missing.length || unknown.length ? 1 : 0;
}

if (require.main === module) {
  const a = process.argv.slice(2);
  (async () => {
    if (a[0] === '--from-export' && a.length > 1) {
      const nodes = a.slice(1).flatMap(f => { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return (j.issues && (j.issues.nodes || j.issues)) || []; });
      process.exit(write(fromNodes(nodes), 'export: ' + a.slice(1).map(f => path.basename(f)).join(', ')));
    } else if (a[0] === '--rest') {
      process.exit(write(await fromRest(), 'rest ' + SITE));
    } else {
      console.error('usage: node tools/jira/status.js --from-export FILE... | --rest');
      process.exit(2);
    }
  })().catch(e => { console.error(e.message); process.exit(1); });
}
module.exports = { fromNodes, OUT };
