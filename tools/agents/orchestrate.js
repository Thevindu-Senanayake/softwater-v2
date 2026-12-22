#!/usr/bin/env node
// Orchestrator: runs the agent loop of docs/agents/workflow.md without a person passing messages.
//
//   node tools/agents/orchestrate.js watch [--max 3] [--poll 60]   loop until something needs the maintainer, then print
//                                                                   one line "EVENT {json}" and exit 0
//   node tools/agents/orchestrate.js watch --once --max 0             one step without starting builders (dry run)
//   node tools/agents/orchestrate.js status                         tasks the orchestrator tracks
//   node tools/agents/orchestrate.js launch <ID>                    start the builder for one ready task now
//   node tools/agents/orchestrate.js answer <ID> --file <answer.md> answer a STOP-AND-ASK: Jira comment, label back to
//                                                                   agent-claimed, resume the builder with the answer
//   node tools/agents/orchestrate.js check                          show the agent commands and whether they run
//   node tools/agents/orchestrate.js show <ID> | --all              open a live session view (tools/agents/view.js) of
//                                                                   one task, or of every tracked task, in its own window
//
// watch opens a view for each builder it launches (--no-show to turn that off). Agents run hidden under
// tools/agents/stamp.js, which timestamps every log line; status lines go to logs/<ID>-events.log.
//
// What it does by itself (every --poll seconds):
//   - fills up to --max builder slots with ready tasks (ready.js rules): worktree, Jira In Progress + agent-claimed,
//     builder agent started headless in the worktree with the orchestrated prompt;
//   - when a builder ends with "STOP-AND-ASK <ID>": posts the block as a Jira comment, agent-claimed -> agent-blocked,
//     and wakes the maintainer (EVENT blocked);
//   - when a task pull request is open: Jira In Review; failing checks go back to the builder (twice, then EVENT
//     ci-failed); green checks start the reviewer agent (always a different agent from the builder) in a review
//     worktree; its verdict is posted on the pull request; REVIEW: CHANGES goes back to the builder (three rounds, then
//     EVENT review-stuck); REVIEW: APPROVE wakes the maintainer to merge (EVENT ready-to-merge);
//     a pull request that conflicts with main goes back to the builder to rebase, before the review and again if main
//     moves after the approval (EVENT conflict when the builder cannot be resumed);
//   - when the pull request is merged: Jira Done, agent-* labels removed, worktrees removed, next ready tasks started.
// It never merges, never edits briefs or specs, and never answers a STOP-AND-ASK.
//
// Needs JIRA_EMAIL and JIRA_API_TOKEN in the environment (user variables are read too), gh logged in, and the agent CLIs:
// builder Codex CLI (`codex exec`), reviewer Claude Code CLI (`claude -p`); --builder / --reviewer swap them.
// State and logs: tools/agents/out/orchestrator/ (not committed).
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { ROOT, SITE, keys } = require('../jira/lib');

const OUT = path.join(ROOT, 'tools/agents/out/orchestrator');
const STATE = path.join(OUT, 'state.json');
const LOCK = path.join(OUT, 'watch.lock');
const LOGS = path.join(OUT, 'logs');
const REPO = 'Thevindu-Senanayake/softwater-v2';
const MAX_CI_ROUNDS = 2, MAX_REVIEW_ROUNDS = 3;

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const BUILDER = opt('--builder', 'codex'), REVIEWER = opt('--reviewer', 'claude');

// ---------- environment ----------
function userEnv(name) {
  if (process.env[name]) return process.env[name];
  if (process.platform !== 'win32') return '';
  try { return execFileSync('powershell', ['-NoProfile', '-Command', `[Environment]::GetEnvironmentVariable('${name}','User')`], { encoding: 'utf8' }).trim(); }
  catch { return ''; }
}
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gh = (...a) => execFileSync('gh', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// ---------- state ----------
function load() { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { tasks: {} }; } }
function save(s) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s, null, 2)); }
const alive = pid => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// ---------- Jira (REST) ----------
let AUTH;
async function jira(method, p, body) {
  if (!AUTH) {
    const email = userEnv('JIRA_EMAIL'), token = userEnv('JIRA_API_TOKEN');
    if (!email || !token) throw new Error('JIRA_EMAIL and JIRA_API_TOKEN must be set');
    AUTH = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');
  }
  const r = await fetch(new URL(p, SITE), { method, headers: { Authorization: AUTH, Accept: 'application/json', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`Jira ${method} ${p}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}
async function toStatus(key, name) {
  // idempotent: a poll cut short by a network error after the move can retry it safely
  const { fields } = await jira('GET', `/rest/api/2/issue/${key}?fields=status`);
  if (fields.status && fields.status.name === name) return;
  const { transitions } = await jira('GET', `/rest/api/2/issue/${key}/transitions`);
  const t = transitions.find(x => x.to && x.to.name === name);
  if (!t) throw new Error(`${key}: no transition to ${name}`);
  await jira('POST', `/rest/api/2/issue/${key}/transitions`, { transition: { id: t.id } });
}
const labels = (key, add = [], remove = []) => jira('PUT', `/rest/api/2/issue/${key}`, { update: { labels: [...add.map(l => ({ add: l })), ...remove.map(l => ({ remove: l }))] } });
const comment = (key, text) => jira('POST', `/rest/api/2/issue/${key}/comment`, { body: text });
async function jiraTasks() {
  const out = {}; let token;
  do {
    const u = `/rest/api/3/search/jql?jql=${encodeURIComponent('project = SW2 AND issuetype = Task')}&fields=summary,status,labels&maxResults=100` + (token ? `&nextPageToken=${token}` : '');
    const j = await jira('GET', u);
    for (const n of j.issues || []) { const id = String(n.fields.summary || '').split(':')[0]; if (/^[A-Z][A-Z0-9-]*$/.test(id)) out[id] = { key: n.key, status: n.fields.status.name, labels: n.fields.labels || [] }; }
    token = j.isLast ? null : j.nextPageToken;
  } while (token);
  return out;
}

// ---------- agents ----------
// Each agent reads its prompt on stdin (no user text on a command line) and writes a log; the last answer and the
// session id are read back from the log, so a run can be resumed with a follow-up message.
const AGENTS = {
  codex: {
    // codex-cli 0.174: --approve-for-me replaced --full-auto (workspace-write sandbox, automatic approval review);
    // resume keeps the session's sandbox and takes its options after the subcommand.
    start: () => ['codex', ['exec', '--json', '--approve-for-me', '-c', 'sandbox_workspace_write.network_access=true', '-']],
    resume: sid => ['codex', ['exec', 'resume', '--json', '-c', 'sandbox_workspace_write.network_access=true', sid, '-']],
    parse(text) {
      let sid = null, last = '';
      for (const line of text.split(/\r?\n/)) {
        let e; try { e = JSON.parse(line); } catch { continue; }
        if (e.type === 'thread.started') sid = e.thread_id;
        if (e.type === 'item.completed' && e.item && e.item.type === 'agent_message') last = e.item.text || last;
      }
      return { sid, last };
    },
  },
  claude: {
    // stream-json writes every step as it happens (view.js renders it); the last "result" line has the reply
    start: () => ['claude', ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep']],
    resume: sid => ['claude', ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--resume', sid, '--allowedTools', 'Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep']],
    parse(text) {
      let sid = null, last = '';
      for (const line of text.split(/\r?\n/)) {
        let e; try { e = JSON.parse(line); } catch { continue; }
        if (e.session_id) sid = e.session_id;
        if (e.type === 'result') last = e.result || last;
      }
      return { sid, last };
    },
  },
};

// Windows: a child started through cmd.exe (shell: true) loses its redirected output, so agents start without a shell.
// claude is an .exe. The Codex CLI is an npm package whose launcher (bin/codex.js) starts the native codex.exe in a
// visible console; the orchestrator starts codex.exe itself, hidden, with the two variables the launcher sets.
const RESOLVED = {}, AGENT_ENV = {};
function resolve(cmd) {
  if (RESOLVED[cmd]) return RESOLVED[cmd];
  let r = [cmd, []];
  if (process.platform === 'win32') {
    let found = [];
    try { found = execFileSync('where', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).filter(Boolean); } catch { /* not on PATH */ }
    const exe = found.find(f => f.toLowerCase().endsWith('.exe'));
    if (exe) r = [exe, []];
    else {
      let root = '';
      try { root = execFileSync('cmd', ['/d', '/c', 'npm root -g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* no npm */ }
      const pkg = path.join(root, '@openai', 'codex');
      const exe = path.join(pkg, 'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe');
      const js = path.join(pkg, 'bin', 'codex.js');
      if (cmd === 'codex' && root && fs.existsSync(exe)) { r = [exe, []]; AGENT_ENV.codex = { CODEX_MANAGED_BY_NPM: '1', CODEX_MANAGED_PACKAGE_ROOT: pkg }; }
      else if (cmd === 'codex' && root && fs.existsSync(js)) r = [process.execPath, [js]];
    }
  }
  return (RESOLVED[cmd] = r);
}

function run(agent, cwd, input, logName, sid) {
  fs.mkdirSync(LOGS, { recursive: true });
  const file = path.join(LOGS, logName);
  const fd = fs.openSync(file, 'w');
  const [name, a] = sid ? AGENTS[agent].resume(sid) : AGENTS[agent].start();
  const [cmd, pre] = resolve(name);
  const env = { ...process.env, ...(AGENT_ENV[name] || {}) };
  const child = spawn(process.execPath, [STAMP, cmd, ...pre, ...a], { cwd, env, detached: true, stdio: ['pipe', fd, fd], windowsHide: true });
  child.stdin.end(input);
  child.unref();
  fs.closeSync(fd);
  return { pid: child.pid, log: file, agent };
}
const STAMP = path.join(__dirname, 'stamp.js');
// status lines for the session view: logs/<ID>-events.log, one JSON object per line
function note(id, text, level = 'info') {
  try { fs.mkdirSync(LOGS, { recursive: true }); fs.appendFileSync(path.join(LOGS, `${id}-events.log`), JSON.stringify({ _t: new Date().toISOString(), text, level }) + '\n'); }
  catch { /* the view is optional */ }
}
// opens tools/agents/view.js for a task in a new console window (Windows Terminal when it is the default terminal).
// `start` is the only launch that creates a visible console: Node's `detached` gives the child no console at all.
// The command line is constant except the validated task id, and runs from the repository root.
function show(id) {
  if (!/^[A-Z][A-Z0-9-]*$/.test(id)) throw new Error(`not a task id: ${id}`);
  const root = path.resolve(__dirname, '..', '..');
  if (process.platform !== 'win32') { console.log(`run: node tools/agents/view.js ${id}`); return; }
  // the first quoted argument of `start` is the window title; verbatim so Node does not escape the quotes
  spawn('cmd.exe', ['/d', '/c', `start "${id}" node tools\\agents\\view.js ${id}`],
    { cwd: root, detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref();
}
const result = proc => { try { return AGENTS[proc.agent].parse(fs.readFileSync(proc.log, 'utf8')); } catch { return { sid: null, last: '' }; } };

// ---------- prompts ----------
function builderPrompt(id) {
  const R = require('./ready');
  const d = R.load();
  return R.prompt(d.by[id], d.st, d.by, { orchestrated: true });
}
function reviewerPrompt(t, pr, dir) {
  return `You are the reviewer of pull request ${pr.url} for task ${t.id} (${t.key}) of the Softwater v2 rewrite.
Follow AGENTS.md section 10 in the v2 repository root. You did not write this code.

- Work in ${dir}: a worktree checked out at the pull request head ${pr.sha.slice(0, 10)} (read-only for you).
- Brief: jira/tasks/${t.id}.md. Compare the diff \`git diff origin/main...HEAD\` with the brief, not with the author's text.
- Run every command in the brief's "Acceptance criteria" and the checks of AGENTS.md section 8.
- Do not commit, push, comment on GitHub or change Jira; the orchestrator posts your verdict.
- This is a single non-interactive run: nothing resumes you after your reply ends. Run every command in the foreground
  and wait for it, however long Gradle takes; never start a background task or say you will continue later. Run
  \`./gradlew --stop\` before your verdict so the review worktree can be removed.

End your reply with exactly one verdict line, then the problems if any:
REVIEW: APPROVE
or
REVIEW: CHANGES
- <one problem per line, naming the brief line or acceptance item it breaks, and the file>
`;
}

// ---------- GitHub ----------
function prs() {
  const j = JSON.parse(gh('pr', 'list', '-R', REPO, '--state', 'all', '--limit', '50', '--json', 'number,url,title,headRefName,headRefOid,state,isDraft,mergeable,statusCheckRollup'));
  const out = {};
  for (const p of j) {
    const m = p.headRefName.match(/^task\/([A-Z][A-Z0-9-]*)$/);
    if (!m || (out[m[1]] && out[m[1]].state === 'OPEN')) continue;
    const checks = (p.statusCheckRollup || []).map(c => ({ name: c.name || c.context, state: (c.conclusion || c.state || c.status || '').toUpperCase() }));
    const pending = checks.some(c => ['', 'PENDING', 'QUEUED', 'IN_PROGRESS', 'EXPECTED'].includes(c.state));
    const failed = checks.filter(c => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED'].includes(c.state)).map(c => c.name);
    out[m[1]] = { number: p.number, url: p.url, sha: p.headRefOid, state: p.state, draft: p.isDraft, mergeable: p.mergeable || 'UNKNOWN', checks: checks.length && !pending ? (failed.length ? 'failed' : 'green') : 'pending', failed };
  }
  return out;
}
function reviewWorktree(id, sha) {
  const dir = path.resolve(ROOT, '..', 'sw-wt', id + '-review');
  git(ROOT, 'fetch', '-q', 'origin', `refs/heads/task/${id}`);
  if (fs.existsSync(dir)) { git(dir, 'checkout', '-q', '--detach', sha); } else git(ROOT, 'worktree', 'add', '-q', '--detach', dir, sha);
  return dir;
}
function removeWorktrees(id) {
  for (const d of [id, id + '-review']) {
    const dir = path.resolve(ROOT, '..', 'sw-wt', d);
    if (fs.existsSync(dir)) { try { git(ROOT, 'worktree', 'remove', '--force', dir); } catch (e) { log(`could not remove ${dir}: ${e.message.split('\n')[0]}`); } }
  }
}

// ---------- the loop ----------
const wake = (type, t, extra = {}) => ({ type, task: t && t.id, key: t && t.key, ...extra });

async function launch(s, id, jt) {
  const R = require('./ready');
  const d = R.load();
  const wt = R.worktree(d.by[id]);
  const t = s.tasks[id] = { id, key: jt.key, builder: BUILDER, reviewer: REVIEWER, phase: 'building', ciRounds: 0, reviewRounds: 0, worktree: R.wtPath(d.by[id]) };
  await toStatus(t.key, 'In Progress');
  await labels(t.key, ['agent-claimed'], ['agent-blocked']);
  await comment(t.key, `Claimed by ${BUILDER} (orchestrator) on branch task/${id}`);
  t.proc = run(BUILDER, t.worktree, builderPrompt(id), `${id}-build-1.log`);
  note(id, `${BUILDER} builder started on task/${id} · Jira In Progress`);
  log(`launched ${id} (${t.key}) with ${BUILDER}: ${wt}`);
  if (!args.includes('--no-show')) show(id);
}

// a pull request that conflicts with main cannot be merged (and GitHub runs no pull_request checks on it)
const rebaseMessage = (t, p) => `${p.url} conflicts with main, so it cannot be merged. Rebase task/${t.id} onto origin/main and resolve the conflicts: for rows other tasks appended to a shared document such as docs/boot4-spike.md, keep both sides in order. Re-run this task's acceptance commands, push with --force-with-lease (commits stay signed, no trailers), run ./gradlew --stop, and end your reply with DONE.`;
function resumeBuilder(t, message, why) {
  const sid = t.sid || (t.proc && result(t.proc).sid);
  if (!sid || t.builder === 'external') return false;
  t.sid = sid;
  const n = (t.runs || 1) + 1; t.runs = n;
  t.proc = run(t.builder, t.worktree, message, `${t.id}-build-${n}.log`, sid);
  t.phase = 'building';
  note(t.id, `${why}: builder resumed (run ${n})`);
  log(`resumed ${t.id} builder (${why})`);
  return true;
}

async function step(s, max) {
  const jt = await jiraTasks();
  const pr = prs();
  // tasks someone else started (for example in the Codex desktop app) are followed once they have a pull request
  for (const [id, p] of Object.entries(pr)) if (p.state === 'OPEN' && !s.tasks[id] && jt[id]) {
    s.tasks[id] = { id, key: jt[id].key, builder: 'external', reviewer: REVIEWER, phase: 'pr', ciRounds: 0, reviewRounds: 0 };
    log(`following ${id}: pull request ${p.url} opened outside the orchestrator`);
  }

  for (const t of Object.values(s.tasks)) {
    if (t.phase === 'done') continue;
    const p = pr[t.id];

    if (p && p.state === 'MERGED') {
      await toStatus(t.key, 'Done');
      await labels(t.key, [], ['agent-claimed', 'agent-blocked']);
      await comment(t.key, `Merged: ${p.url}`);
      removeWorktrees(t.id);
      try { git(ROOT, 'branch', '-D', `task/${t.id}`); } catch { /* no local branch */ }
      t.phase = 'done';
      note(t.id, `pull request #${p.number} merged · Jira Done`);
      log(`${t.id} merged: Done`);
      continue;
    }

    if (t.phase === 'building' && !alive(t.proc && t.proc.pid)) {
      const r = result(t.proc); if (r.sid) t.sid = r.sid;
      const ask = r.last.match(/^STOP-AND-ASK[\s\S]*/m);
      if (ask) {
        await comment(t.key, ask[0].trim());
        await labels(t.key, ['agent-blocked'], ['agent-claimed']);
        await toStatus(t.key, 'Stop and ask');
        t.phase = 'blocked';
        note(t.id, 'STOP-AND-ASK posted to Jira · waiting for an answer', 'wait');
        return wake('blocked', t, { question: ask[0].trim(), log: t.proc.log });
      }
      if (p && p.state === 'OPEN') t.phase = 'pr';
      else { t.phase = 'stalled'; note(t.id, 'builder ended without a pull request · needs the maintainer', 'warn'); return wake('no-pull-request', t, { last: r.last.slice(-1500), log: t.proc.log }); }
    }

    if (t.phase === 'pr' && p && p.state === 'OPEN' && !p.draft) {
      if (!t.inReview) { await toStatus(t.key, 'In Review'); await comment(t.key, `Pull request: ${p.url}`); t.inReview = true; note(t.id, `pull request #${p.number} open · Jira In Review · waiting for checks`); }
      if (p.checks === 'pending') continue;
      if (p.checks === 'failed') {
        if (t.ciRounds < MAX_CI_ROUNDS && resumeBuilder(t, `The checks of ${p.url} failed: ${p.failed.join(', ')}. Read the failing logs with gh, fix them on task/${t.id} following AGENTS.md (signed commits, no trailers), push, and end your reply with DONE.`, 'CI failed')) { t.ciRounds++; t.inReview = false; await toStatus(t.key, 'In Progress'); continue; }
        t.phase = 'stuck'; note(t.id, `checks still failing (${p.failed.join(', ')}) · needs the maintainer`, 'warn'); return wake('ci-failed', t, { pr: p.url, failed: p.failed });
      }
      if (t.reviewedSha === p.sha) continue;
      if (p.mergeable === 'UNKNOWN') continue;   // GitHub is still computing it
      if (p.mergeable === 'CONFLICTING') {
        if (resumeBuilder(t, rebaseMessage(t, p), 'conflicts with main')) { t.inReview = false; await toStatus(t.key, 'In Progress'); continue; }
        t.phase = 'stuck'; note(t.id, `pull request #${p.number} conflicts with main · needs the maintainer`, 'warn'); return wake('conflict', t, { pr: p.url });
      }
      const dir = reviewWorktree(t.id, p.sha);
      t.review = run(t.reviewer, dir, reviewerPrompt(t, p, dir), `${t.id}-review-${t.reviewRounds + 1}.log`);
      t.reviewedSha = p.sha; t.phase = 'reviewing';
      note(t.id, `checks green · ${t.reviewer} review started at ${p.sha.slice(0, 10)}`);
      log(`review of ${t.id} started with ${t.reviewer} at ${p.sha.slice(0, 10)}`);
      continue;
    }

    if (t.phase === 'reviewing' && !alive(t.review && t.review.pid)) {
      const r = result(t.review);
      const v = r.last.match(/^REVIEW: (APPROVE|CHANGES)[\s\S]*/m);
      if (!v) { t.phase = 'stuck'; note(t.id, 'review ended without a verdict · needs the maintainer', 'warn'); return wake('review-unreadable', t, { pr: p && p.url, log: t.review.log }); }
      const body = path.join(LOGS, `${t.id}-review-${t.reviewRounds + 1}.md`);
      fs.writeFileSync(body, `${v[0].replace(/^REVIEW: (\w+)/, `REVIEW: $1 ${t.reviewer}`)}\n\n(posted by the orchestrator)`);
      gh('pr', 'comment', String(p.number), '-R', REPO, '--body-file', body);
      t.reviewRounds++;
      note(t.id, `review verdict ${v[1]} posted on pull request #${p.number}`);
      if (v[1] === 'APPROVE') { t.phase = 'ready'; note(t.id, 'approved · ready for the maintainer to merge (Rebase and merge)', 'wait'); return wake('ready-to-merge', t, { pr: p.url }); }
      if (t.reviewRounds < MAX_REVIEW_ROUNDS && resumeBuilder(t, `The reviewer requested changes on ${p.url}:\n\n${v[0]}\n\nFix each point on task/${t.id} following AGENTS.md, push, and end your reply with DONE.`, 'review changes')) {
        await toStatus(t.key, 'In Progress'); t.inReview = false; continue;
      }
      t.phase = 'stuck'; note(t.id, `review asked for changes ${MAX_REVIEW_ROUNDS} times · needs the maintainer`, 'warn'); return wake('review-stuck', t, { pr: p.url, review: v[0] });
    }

    if (t.phase === 'ready' && p && p.state === 'OPEN' && p.sha !== t.reviewedSha) t.phase = 'pr';   // new commits: review again
    if (t.phase === 'ready' && p && p.state === 'OPEN' && p.mergeable === 'CONFLICTING') {            // main moved after the approval
      if (resumeBuilder(t, rebaseMessage(t, p), 'conflicts with main after approval')) { t.inReview = false; await toStatus(t.key, 'In Progress'); continue; }
      t.phase = 'stuck'; note(t.id, `pull request #${p.number} conflicts with main · needs the maintainer`, 'warn'); return wake('conflict', t, { pr: p.url });
    }
  }

  // fill free builder slots
  const busy = Object.values(s.tasks).filter(t => t.builder !== 'external' && !['done'].includes(t.phase)).length;
  if (busy < max) {
    fs.writeFileSync(path.join(ROOT, 'tools/agents/out/jira-status.json'), JSON.stringify({ generatedAt: new Date().toISOString(), source: 'orchestrator', tasks: jt }, null, 2));
    if (git(ROOT, 'rev-parse', '--abbrev-ref', 'HEAD') === 'main') git(ROOT, 'pull', '-q', '--ff-only');   // worktrees start from the latest main
    else git(ROOT, 'fetch', '-q', 'origin', 'main:main');
    const R = require('./ready');
    const { ready } = R.classify(R.load());
    for (const t of ready.filter(t => !s.tasks[t.id]).slice(0, max - busy)) await launch(s, t.id, jt[t.id]);
  }
  return null;
}

async function watch() {
  fs.mkdirSync(OUT, { recursive: true });
  if (fs.existsSync(LOCK) && alive(+fs.readFileSync(LOCK, 'utf8'))) { console.error('another watcher is running'); process.exit(2); }
  fs.writeFileSync(LOCK, String(process.pid));
  const max = +opt('--max', 3), poll = +opt('--poll', 60) * 1000;
  if (BUILDER === REVIEWER) { console.error('builder and reviewer must be different agents'); process.exit(2); }
  log(`watching: builder ${BUILDER}, reviewer ${REVIEWER}, max ${max}, poll ${poll / 1000}s`);
  try {
    // network blips (Jira or GitHub unreachable for a moment) are retried on the next poll; state is saved after every
    // step, so a step cut short is simply run again. Only MAX_NET_RETRIES failures in a row wake the maintainer.
    const MAX_NET_RETRIES = 5;
    const transient = m => /fetch failed|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|HTTP 5\d\d|\b50[234]\b|https:\/\/api\.github\.com\/\S*": (EOF|unexpected EOF)|i\/o timeout|TLS handshake timeout|connection reset by peer/i.test(m);
    let netFailures = 0;
    for (;;) {
      const s = load();
      let ev = null;
      try { ev = await step(s, max); netFailures = 0; }
      catch (e) {
        const m = String(e.message || e);
        if (transient(m) && ++netFailures <= MAX_NET_RETRIES) log(`network error (${netFailures}/${MAX_NET_RETRIES}), retrying next poll: ${m.slice(0, 200)}`);
        else ev = wake('error', null, { message: m.slice(0, 2000) });
      }
      save(s);
      if (ev) { console.log('EVENT ' + JSON.stringify(ev)); return; }
      if (args.includes('--once')) { log('one step done, nothing needs the maintainer'); return; }
      await new Promise(r => setTimeout(r, poll));
    }
  } finally { try { fs.unlinkSync(LOCK); } catch { /* gone */ } }
}

async function main() {
  const cmd = args[0];
  if (cmd === 'watch') return watch();
  if (cmd === 'status') {
    const s = load();
    for (const t of Object.values(s.tasks)) console.log(`${t.id.padEnd(11)} ${t.key.padEnd(7)} ${t.phase.padEnd(10)} builder ${t.builder}${t.proc ? (alive(t.proc.pid) ? ' (running)' : ' (ended)') : ''} reviewer ${t.reviewer} ci ${t.ciRounds} review ${t.reviewRounds}`);
    return;
  }
  if (cmd === 'launch') {
    const id = args[1], s = load(), jt = await jiraTasks();
    if (!jt[id]) throw new Error(`${id}: no Jira task`);
    if (s.tasks[id] && s.tasks[id].phase !== 'done') throw new Error(`${id} is already tracked (${s.tasks[id].phase})`);
    await launch(s, id, jt[id]); save(s); return;
  }
  if (cmd === 'answer') {
    const id = args[1], file = opt('--file'), s = load(), t = s.tasks[id];
    if (!t || !file) throw new Error('usage: answer <ID> --file <answer.md>');
    const text = fs.readFileSync(file, 'utf8').trim();
    await comment(t.key, `ANSWER to STOP-AND-ASK ${id}\n\n${text}`);
    await labels(t.key, ['agent-claimed'], ['agent-blocked']);
    await toStatus(t.key, 'In Progress');
    if (!resumeBuilder(t, `Answer to your STOP-AND-ASK from the maintainer:\n\n${text}\n\nContinue the task from the committed state following AGENTS.md.`, 'answer')) t.phase = 'pr';
    save(s); return;
  }
  if (cmd === 'show') {
    const s = load();
    const ids = args.includes('--all') ? Object.values(s.tasks).filter(t => t.phase !== 'done').map(t => t.id) : [args[1]];
    if (!ids.length || !ids[0]) throw new Error('usage: show <ID> | --all');
    for (const id of ids) { show(id); console.log(`opened the session view of ${id}`); }
    return;
  }
  if (cmd === 'check') {
    for (const [name, a] of Object.entries(AGENTS)) {
      const [c, pre] = resolve(a.start()[0]);
      let v = 'not found';
      try { v = execFileSync(c, [...pre, '--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0]; } catch { /* missing */ }
      console.log(`${name.padEnd(7)} ${v} | start: ${a.start().flat().join(' ')}`);
    }
    console.log(`Jira credentials: ${userEnv('JIRA_EMAIL') && userEnv('JIRA_API_TOKEN') ? 'present' : 'MISSING'}`);
    return;
  }
  console.error('usage: orchestrate.js watch|status|launch <ID>|answer <ID> --file F|show <ID>|--all|check'); process.exit(2);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { AGENTS, prs, run, result };
