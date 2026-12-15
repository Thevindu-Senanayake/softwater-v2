#!/usr/bin/env node
// Ready-task dispatcher, Softwater 3.0 (PI3-00, spec 11 §0 "Dispatch rule" and "Tooling cutover").
// A card is READY when it is in the executable graph (specs/task-dag.csv), its Jira status is "To Do", it has no claim
// label, every DAG prerequisite is "Done", and its date gates are open on today's Asia/Colombo date:
//   needs (available_from)  every client input it needs has reached its date (sw3-card-milestones.csv)
//   on_date                 never offered before the event date (an actuals row gives the date it really happened)
// Statuses come from tools/agents/out/jira-status.json (node tools/jira/status.js).
//
// It refuses to run (exit 3, nothing offered) unless all of these hold:
//   - every slice of specs/sw3-slices.csv is WRITTEN and specs/sw3-dispatch-approval.md exists (dispatch rule 1-2);
//   - PI3-00 and PI3-00R are Done in Jira (rules 3-4; both are built by hand and never offered here);
//   - specs/task-dag.hash equals the hash of the current inputs (node specs/task-dag.js);
//   - the planner, run now into a temporary file, passes and gives a file byte-identical to jira/plan.csv;
//   - every executable card has a brief, a plan row and a Jira status, and its brief depends_on equals the DAG edges.
//
// Usage:
//   node tools/agents/ready.js                  list ready cards (sprint, plan start order) and write prompts
//   node tools/agents/ready.js --max 3          only the first 3
//   node tools/agents/ready.js --release 3.0    only cards of that release
//   node tools/agents/ready.js --worktrees      also create one git worktree per ready card on branch task/<ID>
//   node tools/agents/ready.js --blocked        show every To Do card that is not ready and what it waits for
//
// Prompts go to tools/agents/out/prompts/<ID>.md; worktrees go to ../sw-wt/<ID> (from this repo, base main).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { ROOT, read, plan, brief, taskIds } = require('../jira/lib');

const STATUS_FILE = path.join(ROOT, 'tools/agents/out/jira-status.json');
const OUT = path.join(ROOT, 'tools/agents/out/prompts');
const WT_ROOT = path.resolve(ROOT, '..', 'sw-wt');
const V1_REPO = path.resolve(ROOT, '..', 'softwater-backend');   // next to the main checkout (D-086), read-only
const CLAIM_LABELS = ['agent-claimed', 'agent-blocked'];
const HAND_BUILT = ['PI3-00', 'PI3-00R'];                         // never offered (spec 11 §0 "PI3-00 bootstrap")
// Subtask-level links that are not in depends_on (Jira link T0-SPIKE-C blocks PI-01.2).
const SUBTASK_DEPS = { 'PI-01': [{ sub: 'PI-01.2', dep: 'T0-SPIKE-C', why: 'creates PostgresTestContainer with the Testcontainers 2 names T0-SPIKE-C records in S0-15 (A-PLT-07)' }] };

// ---- small csv reader (quoted fields)
function rows(rel) {
  const text = read(rel); const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); out.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  const [h, ...rest] = out.filter(r => r.length > 1 || r[0]);
  return rest.map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] || '').trim()])));
}
// today's calendar date in Asia/Colombo (UTC+05:30, no daylight saving)
const colomboDate = (ms = Date.now()) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
const TODAY = process.env.SW_TODAY || colomboDate();   // SW_TODAY: test override only

function refuse(msg) { const e = new Error('READY REFUSED: ' + msg); e.refused = true; throw e; }

// ---- the gates of spec 11 §0; returns the DAG and milestone maps
function gates(statusOf) {
  const slices = rows('specs/sw3-slices.csv');
  const open = slices.filter(s => s.status !== 'WRITTEN');
  if (open.length) refuse(`slice(s) not WRITTEN: ${open.map(s => s.slice).join(', ')}`);
  if (!fs.existsSync(path.join(ROOT, 'specs/sw3-dispatch-approval.md'))) refuse('specs/sw3-dispatch-approval.md is missing (the user has not approved release)');
  for (const id of HAND_BUILT) if (statusOf(id) !== 'Done') refuse(`${id} is ${statusOf(id) || 'not in Jira'}; it must be Done before dispatch`);
  const want = read('specs/task-dag.hash').trim(), have = require('../../specs/dag-hash').dagHash();
  if (want !== have) refuse('specs/task-dag.hash does not match the current inputs: run node specs/task-dag.js and node specs/plan.js --write, then commit');
  const tmp = path.join(os.tmpdir(), `sw-plan-${process.pid}.csv`);
  try { execFileSync(process.execPath, [path.join(ROOT, 'specs/plan.js'), '--out=' + tmp], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { refuse('the planner fails:\n' + String(e.stderr || e.message)); }
  const fresh = fs.readFileSync(tmp, 'utf8'); fs.unlinkSync(tmp);
  if (fresh !== fs.readFileSync(path.join(ROOT, 'jira/plan.csv'), 'utf8')) refuse('jira/plan.csv is stale: run node specs/plan.js --write and commit');
  const dag = new Map(rows('specs/task-dag.csv').map(r => [r.task_id, r.prerequisites.split(/\s+/).filter(Boolean)]));
  const ms = new Map(rows('specs/sw3-milestones.csv').map(r => [r.milestone, r]));
  const act = new Map(rows('specs/sw3-actuals.csv').map(r => [r.milestone, r]));
  const cm = new Map(rows('specs/sw3-card-milestones.csv').map(r => [r.card, r]));
  return { dag, ms, act, cm };
}
const list = v => (v || '').split(';').map(x => x.trim()).filter(Boolean);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };

function load() {
  if (!fs.existsSync(STATUS_FILE)) { console.error('missing tools/agents/out/jira-status.json: run node tools/jira/status.js first'); process.exit(2); }
  const st = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
  const g = gates(id => (st.tasks[id] || {}).status);
  const P = Object.fromEntries(plan().map(p => [p.id, p]));
  const briefs = new Set(taskIds());
  const tasks = [...g.dag.keys()].map(id => {
    if (!briefs.has(id)) refuse(`${id}: in the executable graph but has no brief jira/tasks/${id}.md`);
    const b = brief(id), s = st.tasks[id];
    if (!s) refuse(`${id}: no Jira status in jira-status.json`);
    if (!P[id]) refuse(`${id}: not in jira/plan.csv`);
    if (!sameSet(b.dependsOn, g.dag.get(id))) refuse(`${id}: brief depends_on [${b.dependsOn}] differs from the DAG [${g.dag.get(id)}]`);
    return { id, b, p: P[id], key: s.key, status: s.status, labels: s.labels || [] };
  });
  return { st, g, tasks, by: Object.fromEntries(tasks.map(t => [t.id, t])) };
}

// date gates of a card on TODAY (Asia/Colombo): client inputs it needs, and its on_date event
function dateWaits(id, g) {
  const out = [], r = g.cm.get(id);
  if (!r) return out;
  for (const n of list(r.needs)) if (TODAY < g.ms.get(n).date) out.push(`${n} (from ${g.ms.get(n).date})`);
  for (const d of list(r.deliverable)) {
    const m = g.ms.get(d);
    if (m.rule !== 'on_date') continue;
    const date = g.act.has(d) ? colomboDate(Date.parse(g.act.get(d).actual_at)) : m.date;
    if (TODAY < date) out.push(`${d} (on ${date})`);
  }
  return out;
}
// start_by cards whose date has passed while they are still To Do (a missed start is reported, not hidden)
function missedStarts({ tasks, g }) {
  const out = [];
  for (const t of tasks) for (const d of list((g.cm.get(t.id) || {}).deliverable)) {
    const m = g.ms.get(d);
    if (m.rule === 'start_by' && TODAY > m.date && t.status === 'To Do') out.push(`MISSED START ${t.id} (${t.key}): ${d} was ${m.date}`);
  }
  return out;
}

function classify({ tasks, by, g }) {
  const ready = [], blocked = [];
  for (const t of tasks) {
    if (HAND_BUILT.includes(t.id) || t.status !== 'To Do') continue;
    const claim = t.labels.filter(l => CLAIM_LABELS.includes(l));
    const waits = [...g.dag.get(t.id).filter(d => by[d].status !== 'Done'), ...dateWaits(t.id, g)];
    if (claim.length || waits.length) blocked.push({ t, claim, waits }); else ready.push(t);
  }
  const sp = p => (p.sprint === 'DONE' ? 0 : +p.sprint.slice(1));
  const ord = (a, b) => (sp(a.p) - sp(b.p)) || (a.p.start - b.p.start) || a.id.localeCompare(b.id);
  ready.sort(ord);
  blocked.sort((x, y) => ord(x.t, y.t));
  return { ready, blocked, excluded: [] };
}
const wtPath = t => path.join(WT_ROOT, t.id);

function notes(t, by) {
  const out = [];
  for (const s of SUBTASK_DEPS[t.id] || []) out.push(`Subtask ${s.sub} starts only after ${s.dep} is Done (now: ${by[s.dep].status}); it ${s.why}. If it is not Done when you reach ${s.sub}, stop after the previous subtask, open the PR as a draft and follow STOP-AND-ASK.`);
  return out.length ? '\n## Notes from the dispatcher\n\n' + out.map(x => '- ' + x).join('\n') + '\n' : '';
}

const MANUAL_STEPS = t => `1. Claim: set ${t.key} to In Progress and add label \`agent-claimed\` (Atlassian MCP or Jira UI). If it is already claimed, stop.
2. Read the brief's "Read first" list and Preconditions. If a precondition fails, follow STOP-AND-ASK in AGENTS.md.
3. Implement each subtask in order; run its acceptance check before starting the next. Every commit is signed with the
   configured key and has no co-author or other agent trailer (AGENTS.md section 5a). Never change the v1 repository.
4. Run the brief's tests and the checks listed in AGENTS.md ("Before you open the pull request").
5. Push \`task/${t.id}\`, open a pull request titled \`${t.id} (${t.key}): ${t.b.summary}\` using the template, move
   ${t.key} to In Review and comment the PR link on it.
6. Do not set Done yourself: the task becomes Done when a reviewer (a different agent or a human) approves and the PR is merged.
`;
// Orchestrated runs (tools/agents/orchestrate.js): the orchestrator owns Jira and reads the end of the agent's reply.
const ORCH_STEPS = t => `This run is driven by the orchestrator (AGENTS.md section 12). It has already claimed ${t.key} in Jira and handles every
Jira change; do not touch Jira. Nobody reads your messages while you work: decide from the brief, or stop and ask.

1. Read the brief's "Read first" list and Preconditions.
2. Implement each subtask in order; run its acceptance check before starting the next. Every commit is signed with the
   configured key and has no co-author or other agent trailer (AGENTS.md section 5a). Never change the v1 repository.
3. Run the brief's tests and the checks listed in AGENTS.md ("Before you open the pull request").
4. Push \`task/${t.id}\` and open a pull request with \`gh pr create\`, titled \`${t.id} (${t.key}): ${t.b.summary}\`, body
   from \`.github/pull_request_template.md\`. End your reply with the line \`DONE <pull request url>\`.
5. STOP-AND-ASK (AGENTS.md section 6): commit and push what you have, then end your reply with the block, starting with the
   line \`STOP-AND-ASK ${t.id}\` (Question, Source, Default I would use, State). The orchestrator posts it in Jira and
   resumes you with the answer.
6. If you are resumed with failing checks or review comments, fix them on the same branch, push, and end with \`DONE\` again.
7. Environment. Your sandbox blocks writes outside the worktree (Gradle's caches, the system temp folder), so run Gradle,
   \`bash contracts/compile.sh\` and Docker commands outside the sandbox (escalated) from the start; never change build
   files, Gradle settings or the temp folder to work around it. If a JDK is not found, set \`JAVA_HOME\` to the Temurin 21
   under the user's \`.gradle/jdks\` for that command. A precondition "task X DONE" is met when X's work is on \`main\`;
   the Jira export in the repository can be stale. Never restart Docker Desktop or WSL; if Docker stops answering, stop
   with STOP-AND-ASK. Run \`./gradlew --stop\` before you end every reply.
`;

function prompt(t, st, by, { orchestrated = false } = {}) {
  const repo = `the v2 repository, worktree ${wtPath(t)}`;
  const subs = t.b.subtasks.length ? t.b.subtasks.map((s, i) => `${i + 1}. ${s.id}: ${s.summary}`).join('\n') : '(none: the task is one unit)';
  return `# Task ${t.id} (${t.key}): ${t.b.summary}

You are a coding agent working on task **${t.id}** of Softwater 3.0 (the v2 repository). Follow \`AGENTS.md\` in the v2 repository
root exactly; it overrides anything here that conflicts with it.

- Work in: ${repo}, branch \`task/${t.id}\`.
- v1 repository (read-only): \`V1_REPO=${V1_REPO.split(path.sep).join('/')}\`; set it in your shell before running \`node tools/lint-briefs.js\`.
- Source of truth: \`jira/tasks/${t.id}.md\` in the v2 repository (read it in full before writing code; never edit it).
- Spec: \`${t.b.spec}\` sections ${t.b.specSections.join(', ')}.
- Jira: ${t.key} (release ${t.p.release}, sprint ${t.p.sprint}, due ${t.p.due}, estimate ${t.b.estimate} d).
- Dependencies (all Done when this prompt was made, status export ${st.generatedAt}): ${t.b.dependsOn.join(', ') || 'none'}.

## Subtasks, in order (one commit each, message "${t.id}.n: <summary>")

${subs}

## Steps

${orchestrated ? ORCH_STEPS(t) : MANUAL_STEPS(t)}` + notes(t, by);
}

function git(cwd, ...a) { return execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }

function worktree(t) {
  const repo = ROOT;
  const dir = wtPath(t);
  if (fs.existsSync(dir)) return `exists ${dir}`;
  if (!fs.existsSync(path.join(repo, '.git'))) return `SKIPPED: ${repo} is not a git repository`;
  let base;
  try { base = 'main'; git(repo, 'rev-parse', '--verify', base); }
  catch { return `SKIPPED: no commit to branch from in ${repo}`; }
  fs.mkdirSync(WT_ROOT, { recursive: true });
  let exists = true; try { git(repo, 'rev-parse', '--verify', `refs/heads/task/${t.id}`); } catch { exists = false; }
  git(repo, 'worktree', 'add', dir, ...(exists ? [`task/${t.id}`] : ['-b', `task/${t.id}`, base]));
  return `created ${dir} (branch task/${t.id}${exists ? ', existing' : ' from ' + base})`;
}

if (require.main === module) {
  let data;
  try { data = load(); } catch (e) { if (e.refused) { console.error(e.message); process.exit(3); } throw e; }
  let { ready, blocked } = classify(data);
  const rel = opt('--release');
  if (rel && rel !== true) { ready = ready.filter(t => t.p.release === rel); blocked = blocked.filter(x => x.t.p.release === rel); }
  const max = +opt('--max') || 0;
  if (max) ready = ready.slice(0, max);

  const counts = {}; for (const t of data.tasks) counts[t.status] = (counts[t.status] || 0) + 1;
  console.log(`status export ${data.st.generatedAt} | today ${TODAY} (Asia/Colombo) | ${Object.entries(counts).map(([s, n]) => `${s} ${n}`).join(' | ')} | ready ${ready.length} | waiting ${blocked.length}`);
  for (const l of missedStarts(data)) console.log(l);
  // compliance lines of the planner (late extract, spec 11 §0 "Missed window")
  for (const l of execFileSync(process.execPath, [path.join(ROOT, 'specs/plan.js')], { cwd: ROOT, encoding: 'utf8' }).split('\n')) if (l.startsWith('COMPLIANCE ')) console.log(l);

  if (opt('--blocked')) {
    for (const { t, claim, waits } of blocked) console.log(`  ${t.id.padEnd(11)} ${t.p.release.padEnd(6)} ${t.p.sprint.padEnd(4)} ${claim.length ? 'claimed: ' + claim.join(',') : 'waits for: ' + waits.join(', ')}`);
    process.exit(0);
  }

  fs.mkdirSync(OUT, { recursive: true });
  // prompts of tasks that are no longer ready are stale
  for (const old of fs.readdirSync(OUT).filter(x => x.endsWith('.md'))) fs.unlinkSync(path.join(OUT, old));
  for (const t of ready) {
    fs.writeFileSync(path.join(OUT, t.id + '.md'), prompt(t, data.st, data.by));
    let wt = '';
    if (opt('--worktrees')) { try { wt = ' | ' + worktree(t); } catch (e) { wt = ' | worktree FAILED: ' + e.message.split('\n')[0]; } }
    console.log(`  ${t.id.padEnd(11)} ${t.key.padEnd(7)} ${t.p.release.padEnd(6)} ${t.p.sprint.padEnd(4)} due ${t.p.due} ${t.b.estimate}d${wt}`);
  }
  if (ready.length) {
    const ex = ready[0];
    console.log(`\nprompts: tools/agents/out/prompts/<ID>.md. Launch one agent per task from its worktree, for example:`);
    console.log(`  cd ${wtPath(ex)} && claude "$(cat ${path.join(OUT, ex.id + '.md').replace(/\\/g, '/')})"`);
    console.log(`  cd ${wtPath(ex)} && codex "$(cat ${path.join(OUT, ex.id + '.md').replace(/\\/g, '/')})"`);
  }
}
module.exports = { load, classify, prompt, worktree, wtPath, gates, dateWaits, missedStarts };
