#!/usr/bin/env node
// Ready-task dispatcher. A task is READY when its Jira status is "To Do", it has no claim label, and every task in
// its brief's depends_on is "Done". Statuses come from tools/agents/out/jira-status.json (node tools/jira/status.js).
//
// Usage:
//   node tools/agents/ready.js                  list ready tasks (tier, sprint, plan start order) and write prompts
//   node tools/agents/ready.js --max 3          only the first 3
//   node tools/agents/ready.js --tier 1         only tier-1 tasks
//   node tools/agents/ready.js --worktrees      also create one git worktree per ready task on branch task/<ID>
//   node tools/agents/ready.js --blocked        show every To Do task that is not ready and what it waits for
//
// Prompts go to tools/agents/out/prompts/<ID>.md; worktrees go to ../sw-wt/<ID> (from this repo, base main).
// Tasks of module v1 (V1-01..V1-08, which change the v1 repository) are out of scope for agents and never offered;
// no v2 task depends on them (checked on every run).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ROOT, plan, brief, taskIds } = require('../jira/lib');

const STATUS_FILE = path.join(ROOT, 'tools/agents/out/jira-status.json');
const OUT = path.join(ROOT, 'tools/agents/out/prompts');
const WT_ROOT = path.resolve(ROOT, '..', 'sw-wt');
const V1_REPO = path.resolve(ROOT, '..', 'softwater-backend');   // next to the main checkout (D-086)
const CLAIM_LABELS = ['agent-claimed', 'agent-blocked'];
// Inputs a brief needs only part-way, not to start (the brief says so); the prompt warns instead of the task waiting.
const LATE_INPUTS = {
  'TM-05': { 'EXT-6': 'needed only for gate HG-4, the last acceptance item (brief Preconditions)' },
  'INV-9': { 'EXT-1': 'needed only for the golden-master part of INV-9.4; the rest proceeds (brief Preconditions)' },
};
// Subtask-level links that are not in depends_on (Jira link T0-SPIKE-C blocks PI-01.2).
const SUBTASK_DEPS = { 'PI-01': [{ sub: 'PI-01.2', dep: 'T0-SPIKE-C', why: 'creates PostgresTestContainer with the Testcontainers 2 names T0-SPIKE-C records in S0-15 (A-PLT-07)' }] };

// External inputs EXT-n (spec 08, generated table): an input exists when docs/inputs/EXT-n.md is committed.
function externalInputs() {
  const sec = (require('../jira/lib').read('specs/08-delivery-plan.md').split('<!-- GENERATED:ext -->')[1] || '').split('<!-- /GENERATED:ext -->')[0];
  const need = {};
  for (const line of sec.split('\n')) {
    const c = line.split('|').map(x => x.trim());
    if (!/^EXT-\d+$/.test(c[1] || '')) continue;
    for (const id of c[4].split(',').map(x => x.trim()).filter(Boolean)) (need[id] = need[id] || []).push(c[1]);
  }
  if (!Object.keys(need).length) throw new Error('no EXT table found in specs/08-delivery-plan.md');
  return need;
}
const hasInput = ext => fs.existsSync(path.join(ROOT, 'docs/inputs', ext + '.md'));

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };

const isV1 = t => t.b.module === 'v1';

function load() {
  if (!fs.existsSync(STATUS_FILE)) { console.error('missing tools/agents/out/jira-status.json: run node tools/jira/status.js first'); process.exit(2); }
  const st = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
  const P = Object.fromEntries(plan().map(p => [p.id, p]));
  const tasks = taskIds().map(id => {
    const b = brief(id), s = st.tasks[id];
    if (!s) throw new Error(`${id}: no Jira status in jira-status.json`);
    if (!P[id]) throw new Error(`${id}: not in jira/plan.csv`);
    return { id, b, p: P[id], key: s.key, status: s.status, labels: s.labels || [] };
  });
  return { st, tasks, by: Object.fromEntries(tasks.map(t => [t.id, t])) };
}

function classify({ tasks, by }) {
  const ready = [], blocked = [], excluded = [], ext = externalInputs();
  for (const t of tasks) {
    if (isV1(t)) { excluded.push(t); continue; }
    const v1dep = t.b.dependsOn.filter(d => isV1(by[d]));
    if (v1dep.length) throw new Error(`${t.id} depends on out-of-scope v1 task(s) ${v1dep.join(', ')}`);
    if (t.status !== 'To Do') continue;
    const claim = t.labels.filter(l => CLAIM_LABELS.includes(l));
    const late = LATE_INPUTS[t.id] || {};
    const waits = [...t.b.dependsOn.filter(d => by[d].status !== 'Done'),
      ...(ext[t.id] || []).filter(e => !late[e] && !hasInput(e)).map(e => e + ' (docs/inputs/' + e + '.md)')];
    if (claim.length || waits.length) blocked.push({ t, claim, waits }); else ready.push(t);
  }
  const ord = (a, b) => (+a.p.tier - +b.p.tier) || (+a.p.sprint.slice(1) - +b.p.sprint.slice(1)) || (a.p.start - b.p.start) || a.id.localeCompare(b.id);
  ready.sort(ord);
  blocked.sort((x, y) => ord(x.t, y.t));
  return { ready, blocked, excluded };
}
const wtPath = t => path.join(WT_ROOT, t.id);

function notes(t, by) {
  const out = [];
  for (const s of SUBTASK_DEPS[t.id] || []) out.push(`Subtask ${s.sub} starts only after ${s.dep} is Done (now: ${by[s.dep].status}); it ${s.why}. If it is not Done when you reach ${s.sub}, stop after the previous subtask, open the PR as a draft and follow STOP-AND-ASK.`);
  for (const [e, why] of Object.entries(LATE_INPUTS[t.id] || {})) out.push(`External input ${e} (docs/inputs/${e}.md) is ${hasInput(e) ? 'present' : 'MISSING'}: ${why}. If it is missing when you need it, follow STOP-AND-ASK.`);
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

You are a coding agent working on task **${t.id}** of the Softwater v2 rewrite. Follow \`AGENTS.md\` in the v2 repository
root exactly; it overrides anything here that conflicts with it.

- Work in: ${repo}, branch \`task/${t.id}\`.
- v1 repository (read-only): \`V1_REPO=${V1_REPO.split(path.sep).join('/')}\`; set it in your shell before running \`node tools/lint-briefs.js\`.
- Source of truth: \`jira/tasks/${t.id}.md\` in the v2 repository (read it in full before writing code; never edit it).
- Spec: \`${t.b.spec}\` sections ${t.b.specSections.join(', ')}.
- Jira: ${t.key} (tier ${t.p.tier}, sprint ${t.p.sprint}, due ${t.p.due}, estimate ${t.b.estimate} d).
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
  const data = load();
  let { ready, blocked, excluded } = classify(data);
  const tier = opt('--tier');
  if (tier && tier !== true) { ready = ready.filter(t => t.p.tier === tier); blocked = blocked.filter(x => x.t.p.tier === tier); }
  const max = +opt('--max') || 0;
  if (max) ready = ready.slice(0, max);

  const counts = {}; for (const t of data.tasks) counts[t.status] = (counts[t.status] || 0) + 1;
  console.log(`status export ${data.st.generatedAt} | ${Object.entries(counts).map(([s, n]) => `${s} ${n}`).join(' | ')} | ready ${ready.length} | waiting ${blocked.length} | out of scope (v1) ${excluded.length}`);

  if (opt('--blocked')) {
    for (const { t, claim, waits } of blocked) console.log(`  ${t.id.padEnd(11)} T${t.p.tier} ${t.p.sprint.padEnd(4)} ${claim.length ? 'claimed: ' + claim.join(',') : 'waits for: ' + waits.join(', ')}`);
    process.exit(0);
  }

  fs.mkdirSync(OUT, { recursive: true });
  // prompts of tasks that are no longer ready are stale
  for (const old of fs.readdirSync(OUT).filter(x => x.endsWith('.md'))) fs.unlinkSync(path.join(OUT, old));
  for (const t of ready) {
    fs.writeFileSync(path.join(OUT, t.id + '.md'), prompt(t, data.st, data.by));
    let wt = '';
    if (opt('--worktrees')) { try { wt = ' | ' + worktree(t); } catch (e) { wt = ' | worktree FAILED: ' + e.message.split('\n')[0]; } }
    console.log(`  ${t.id.padEnd(11)} ${t.key.padEnd(7)} T${t.p.tier} ${t.p.sprint.padEnd(4)} due ${t.p.due} ${t.b.estimate}d${wt}`);
  }
  if (ready.length) {
    const ex = ready[0];
    console.log(`\nprompts: tools/agents/out/prompts/<ID>.md. Launch one agent per task from its worktree, for example:`);
    console.log(`  cd ${wtPath(ex)} && claude "$(cat ${path.join(OUT, ex.id + '.md').replace(/\\/g, '/')})"`);
    console.log(`  cd ${wtPath(ex)} && codex "$(cat ${path.join(OUT, ex.id + '.md').replace(/\\/g, '/')})"`);
  }
}
module.exports = { load, classify, prompt, externalInputs, worktree, wtPath };
