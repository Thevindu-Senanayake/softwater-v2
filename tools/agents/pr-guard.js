#!/usr/bin/env node
// Pull request guard for agent work (AGENTS.md sections 5 and 9). Checks:
//   1. the task id: PR title "<ID> (<KEY>): ..." and/or branch "task/<ID>" name an existing brief, and agree with each
//      other; KEY is the task's Jira key from jira/keys.csv (the Jira GitHub integration links the PR through it);
//   2. protected paths (specs/, jira/, contracts/, schema/, golden-master/, .github/, AGENTS.md, CLAUDE.md, docs/agents/,
//      tools/agents/, tools/jira/) change only where the brief's "Files to create or modify" table names them, unless
//      the pull request has the label spec-change;
//   3. no environment file (.env, .env.*, except .env.example) is added or changed;
//   4. no commit on the branch carries a co-author or agent trailer (AGENTS.md section 5a);
//   5. the task is not a v1 task (V1-01..V1-08 are out of scope for agents).
// A pull request with the label maintenance is not a task (repository upkeep by the maintainer: docs, tools, workflow):
// checks 1 and 5 are skipped and protected paths are allowed; checks 3 and 4 still apply. Only the maintainer adds
// the labels maintenance and spec-change (AGENTS.md section 5).
//   6. every commit on the branch is signed (has a signature header; GitHub's rebase merge drops signatures on main, so
//      the main ruleset cannot require them; verifying the key is left to GitHub's "Verified" badge on the branch).
//
// Usage: node tools/agents/pr-guard.js [--base REF] [--branch NAME] [--title TEXT] [--labels a,b]
//   defaults: --base origin/main, --branch $GITHUB_HEAD_REF or the current branch, --title $PR_TITLE, --labels $PR_LABELS
// Exit 0 = pass, 1 = violations, 2 = usage error.
'use strict';
const { execFileSync } = require('child_process');
const { ROOT, brief, taskIds, keys } = require('../jira/lib');

const PROTECTED = [/^specs\//, /^jira\//, /^contracts\//, /^schema\//, /^golden-master\//, /^\.github\//, /^AGENTS\.md$/,
  /^CLAUDE\.md$/, /^docs\/agents\//, /^tools\/agents\//, /^tools\/jira\//];
const ENV_FILE = /(^|\/)\.env(\.[^/]*)?$/;

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] !== undefined ? a[i + 1] : d; };
const git = (...x) => execFileSync('git', x, { cwd: ROOT, encoding: 'utf8' }).trim();

// Brief path cell -> regular expression. Handles `*`, `**`, `{g1..g9}`, `<journey>`, a trailing `/` (whole folder) and
// cells listing several paths separated by ", ".
function cellPatterns(cell) {
  // "schema/platform/V2__a.sql, V3__b.sql": an item without a folder is in the folder of the item before it
  let dir = '';
  return cell.split(/,\s+/).map(p => p.trim().replace(/^`|`$/g, '')).filter(Boolean).map(p => {
    if (p.includes('/')) dir = p.slice(0, p.lastIndexOf('/') + 1); else p = dir + p;
    let re = '';
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === '*' && p[i + 1] === '*') { re += '.*'; i++; if (p[i + 1] === '/') i++; }
      else if (c === '*') re += '[^/]*';
      else if (c === '{') { const j = p.indexOf('}', i); re += '[^/]+'; i = j; }
      else if (c === '<') { const j = p.indexOf('>', i); re += '[^/]+'; i = j; }
      else re += c.replace(/[.+?^$()|[\]\\]/g, '\\$&');
    }
    return new RegExp('^' + re + (p.endsWith('/') ? '.*' : '') + '$');
  });
}

function allowedPatterns(id) {
  const sec = (brief(id).body.split(/^## Files to create or modify\s*$/m)[1] || '').split(/^## /m)[0];
  const out = [];
  for (const line of sec.split('\n')) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|/);
    if (!m || /^-+$/.test(m[1]) || /^path$/i.test(m[1])) continue;
    // a cell may hold several code spans: `a`, `b`
    const spans = [...m[1].matchAll(/`([^`]+)`/g)].map(x => x[1]);
    for (const c of spans.length ? spans : [m[1]]) out.push(...cellPatterns(c));
  }
  return out;
}

function main() {
  const base = opt('--base', 'origin/main');
  let branch = opt('--branch', process.env.GITHUB_HEAD_REF || '');
  if (!branch) { try { branch = git('rev-parse', '--abbrev-ref', 'HEAD'); } catch { branch = ''; } }
  const title = opt('--title', process.env.PR_TITLE || '');
  const labels = opt('--labels', process.env.PR_LABELS || '').split(',').map(s => s.trim()).filter(Boolean);
  const ids = new Set(taskIds());
  const errs = [];

  const maint = labels.includes('maintenance');
  const tm = title.match(/^([A-Z][A-Z0-9-]*) \(([A-Z][A-Z0-9]*-\d+)\):\s/) || [];
  const fromTitle = tm[1];
  const fromBranch = (branch.match(/^task\/([A-Z][A-Z0-9-]*)$/) || [])[1];
  const id = maint ? null : fromTitle || fromBranch;
  if (maint) { if (fromTitle || fromBranch) errs.push(`label maintenance is for work that is not a task, but the ${fromTitle ? 'title' : 'branch'} names task ${fromTitle || fromBranch}`); }
  else {
    if (title && !fromTitle) errs.push(`title must start "<ID> (<Jira key>): ", for example "PI-01 (SW2-19): ..." (title "${title}")`);
    if (!id) errs.push(`no task id: title must start "<ID> (<Jira key>): " or branch must be "task/<ID>" (title "${title}", branch "${branch}")`);
    else if (!ids.has(id)) errs.push(`task id ${id} has no brief jira/tasks/${id}.md`);
    else if (brief(id).module === 'v1') errs.push(`task ${id} changes the v1 repository and is out of scope for agents`);
    // Until jira/keys.csv maps a task, any <PROJECT>-<n> key is accepted; once mapped, the key must match.
    else if (tm[2] && keys()[id] && keys()[id] !== tm[2]) errs.push(`title names Jira key ${tm[2]} but ${id} is ${keys()[id]}`);
    if (fromTitle && fromBranch && fromTitle !== fromBranch) errs.push(`title names ${fromTitle} but branch names ${fromBranch}`);
  }

  let files;
  try { files = git('diff', '--name-only', '--diff-filter=ACMRD', `${base}...HEAD`).split('\n').filter(Boolean); }
  catch (e) { console.error(`cannot diff against ${base}: ${e.message.split('\n')[0]}`); process.exit(2); }

  const allowed = id && ids.has(id) ? allowedPatterns(id) : [];
  const exempt = labels.find(l => l === 'spec-change' || l === 'maintenance');
  for (const f of files) {
    if (ENV_FILE.test(f) && !/\.env\.example$/.test(f)) errs.push(`environment file in the diff: ${f}`);
    if (PROTECTED.some(r => r.test(f)) && !allowed.some(r => r.test(f))) {
      if (exempt) console.log(`  allowed by label ${exempt}: ${f}`);
      else errs.push(`protected path not in the "Files to create or modify" table of ${id || '?'}: ${f}`);
    }
  }

  // trailers and attribution lines naming an agent or co-author
  const TRAILER = /^(co-authored-by|signed-off-by|generated-by|assisted-by):|generated with \[?(claude|codex|cursor|copilot|gemini)/im;
  const US = String.fromCharCode(31), RS = String.fromCharCode(30);   // field and record separators of git log --format
  let commits;
  try { commits = git('log', '--format=%H%x1f%B%x1e', `${base}..HEAD`).split(RS).map(x => x.trim()).filter(Boolean); }
  catch (e) { console.error(`cannot list commits since ${base}: ${e.message.split(/\r?\n/)[0]}`); process.exit(2); }
  for (const c of commits) {
    const [h, body] = c.split(US);
    const m = (body || '').match(TRAILER);
    if (m) errs.push(`commit ${h.slice(0, 10)} has a forbidden trailer or attribution line: "${m[0]}"`);
    const raw = git('cat-file', 'commit', h), end = raw.search(/\r?\n\r?\n/);
    const head = end < 0 ? raw : raw.slice(0, end);   // the header, before the message
    if (!/^gpgsig(-sha256)? /m.test(head)) errs.push(`commit ${h.slice(0, 10)} is not signed (AGENTS.md section 5a)`);
  }

  console.log(`pr-guard: ${maint ? 'maintenance' : 'task ' + (id || '?')} | base ${base} | ${commits.length} commits | ${files.length} changed files | ${errs.length} problems`);
  errs.forEach(e => console.log('  ' + e));
  return errs.length ? 1 : 0;
}

if (require.main === module) process.exit(main());
module.exports = { cellPatterns, allowedPatterns };
