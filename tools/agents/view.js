#!/usr/bin/env node
// Readable live view of one orchestrated task: every builder and reviewer run plus the orchestrator's status lines,
// merged in time order. It only reads tools/agents/out/orchestrator/logs/; closing it never touches an agent.
//
//   node tools/agents/view.js <ID>            follow the task live (Ctrl+C to stop)
//   node tools/agents/view.js <ID> --once     print what is there and exit
//   --out <dir>                                read another orchestrator output folder
//
// Opened in its own terminal window by `node tools/agents/orchestrate.js show <ID>|--all`.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const optIdx = argv.indexOf('--out');
const OUT = optIdx >= 0 ? path.resolve(argv[optIdx + 1]) : path.join(ROOT, 'tools/agents/out/orchestrator');   // --out: another checkout's
const LOGS = path.join(OUT, 'logs');
const id = argv[0];
const once = process.argv.includes('--once');
if (!/^[A-Z][A-Z0-9-]*$/.test(id || '')) { console.error('usage: view.js <ID> [--once]'); process.exit(2); }

const term = process.stdout;
const width = () => Math.max(60, Math.min(term.columns || 110, 130));
const color = term.isTTY || once ? (n, s) => `\x1b[${n}m${s}\x1b[0m` : (n, s) => s;
const dim = s => color(90, s), bold = s => color(1, s), cyan = s => color(36, s), green = s => color(32, s);
const red = s => color(31, s), yellow = s => color(33, s), magenta = s => color(35, s);
const out = s => term.write(s.replace(/\r?\n/g, '\r\n'));
const hhmm = t => (t ? new Date(t).toTimeString().slice(0, 8) : '        ');
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

let key = '';
try { const st = JSON.parse(fs.readFileSync(path.join(OUT, 'state.json'), 'utf8')); key = (st.tasks[id] || {}).key || ''; } catch { /* no state yet */ }
if (term.isTTY) out(`\x1b]0;${id}${key ? ' · ' + key : ''}\x07`);

function wrap(text, indent) {
  const w = width() - indent.length, lines = [];
  for (const para of String(text).split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(' ')) {
      if (line && (line + ' ' + word).length > w) { lines.push(line); line = word; } else line = line ? line + ' ' + word : word;
    }
    lines.push(line);
  }
  return lines.join('\n' + indent);
}
// paths are shown relative to the task's worktree (../sw-wt/<dir>/)
function rel(p) {
  const s = String(p).split('\\\\').join('\\').replace(/\//g, '\\');
  const m = s.match(/\\sw-wt\\[^\\]+\\(.*)$/);
  return (m ? m[1] : s).replace(/\\/g, '/');
}
// Codex wraps every command in pwsh -Command '...Set-Location...; <command>; exit $LASTEXITCODE'
function shortCommand(cmd) {
  let s = String(cmd).trim();
  const m = s.match(/^"?[^"]*?(?:pwsh|powershell)(?:\.exe)?"?\s+(?:-NoProfile\s+)?-Command\s+([\s\S]*)$/i);
  if (m) { s = m[1].trim(); if (s.length > 1 && (s[0] === "'" || s[0] === '"') && s.endsWith(s[0])) s = s.slice(1, -1); }
  s = s.replace(/^if \(!\(Test-Path[\s\S]*?-ErrorAction Stop; /, '').replace(/; exit "'\$LASTEXITCODE'"$/, '').replace(/'"'/g, "'");
  s = s.split('\\\\').join('\\').replace(/[A-Za-z]:\\[^\s'"]*\\sw-wt\\[^\\\s'"]+\\?/g, '');
  return clip(s.replace(/\s*\r?\n\s*/g, ' ⏎ '), width() - 16);
}
function tail(text, n) {
  const lines = String(text || '').trim().split(/\r?\n/).filter(Boolean).slice(-n);
  return lines.map(l => dim('           │ ' + clip(l, width() - 14))).join('\n') + (lines.length ? '\n' : '');
}

// ---------- file edits are grouped so 20 package-info files take two lines, not twenty ----------
let edits = [], lastEdit = 0;
function addEdit(t, kind, p) { edits.push({ t, kind, p: rel(p) }); lastEdit = Date.now(); }
function flushEdits() {
  if (!edits.length) return;
  const groups = [];
  for (const e of edits) { const g = groups[groups.length - 1]; if (g && g.kind === e.kind) g.items.push(e); else groups.push({ kind: e.kind, items: [e] }); }
  for (const g of groups) {
    const verb = { add: 'created', delete: 'deleted' }[g.kind] || 'edited ';
    if (g.items.length <= 4) { for (const e of g.items) out(`${dim(hhmm(e.t))}  ${yellow('✎')} ${verb} ${e.p}\n`); continue; }
    const parts = g.items.map(e => e.p.split('/'));
    let n = 0; while (parts.every(p => p.length > n + 1 && p[n] === parts[0][n])) n++;
    const prefix = parts[0].slice(0, n).join('/');
    const names = parts.map(p => p.slice(n).join('/'));
    out(`${dim(hhmm(g.items[0].t))}  ${yellow('✎')} ${verb} ${g.items.length} files${prefix ? ' in ' + prefix + '/' : ''}\n`);
    out(dim('           ' + wrap(names.slice(0, 6).join(', ') + (names.length > 6 ? `, … (+${names.length - 6})` : ''), '           ')) + '\n');
  }
  edits = [];
}

// ---------- renderers ----------
function header(f, t) {
  const m = f.name.match(/-(build|review)-(\d+)\.log$/);
  const label = `${id}${key ? ' · ' + key : ''} · ${m[1]} run ${m[2]}`;
  out(`\n${bold(cyan('━━ ' + label + ' '))}${dim('━'.repeat(Math.max(3, width() - label.length - 14)) + ' ' + hhmm(t))}\n`);
}
function event(r) {
  const paint = { wait: yellow, warn: red }[r.level] || cyan;
  out(`${dim(hhmm(r._t))}  ${paint('── ' + r.text + ' ──')}\n`);
}
function message(t, text) { out(`\n${dim(hhmm(t))}  ${magenta('●')} ${wrap(text, '           ')}\n`); }

function codex(f, r) {
  const it = r.item || {}, t = r._t;
  if (r.type === 'thread.started') return out(dim(`           session ${r.thread_id}\n`));
  if (r.type === 'turn.completed') { const u = r.usage || {}; return out(`${dim(hhmm(t))}  ${dim('── turn finished · ' + (u.output_tokens || 0).toLocaleString() + ' tokens written, ' + (u.input_tokens || 0).toLocaleString() + ' read ──')}\n`); }
  if (r.type === 'turn.failed' || r.type === 'error') return out(`${dim(hhmm(t))}  ${red('✗ ' + clip(JSON.stringify(r.error || r.message || r), width() - 14))}\n`);
  if (r.type !== 'item.completed') return;
  if (it.type === 'agent_message') return message(t, it.text);
  if (it.type === 'command_execution') {
    const ok = String(it.exit_code) === '0';
    out(`${dim(hhmm(t))}  ${ok ? green('✓') : red('✗')} ${shortCommand(it.command)}${ok ? '' : red('  exit ' + it.exit_code)}\n`);
    if (!ok) out(tail(it.aggregated_output, 8));
    return;
  }
  if (it.type === 'web_search') return out(`${dim(hhmm(t))}  ${cyan('⌕')} ${dim(it.query || (it.action && it.action.url) || 'web search')}\n`);
  if (it.type === 'error') return out(`${dim(hhmm(t))}  ${red('✗ ' + clip(it.message || '', width() - 14))}\n`);
}

function claude(f, r) {
  const t = r._t;
  if (r.type === 'system' && r.subtype === 'init') return out(dim(`           session ${r.session_id}\n`));
  if (r.type === 'assistant') {
    for (const c of (r.message && r.message.content) || []) {
      if (c.type === 'text' && c.text.trim()) message(t, c.text.trim());
      if (c.type === 'tool_use') f.tools[c.id] = c;
    }
    return;
  }
  if (r.type === 'user') {
    for (const c of (r.message && r.message.content) || []) {
      if (c.type !== 'tool_result') continue;
      const u = f.tools[c.tool_use_id] || { name: '?', input: {} }, i = u.input || {};
      const text = Array.isArray(c.content) ? c.content.map(x => x.text || '').join('\n') : c.content;
      const mark = c.is_error ? red('✗') : green('✓');
      if (u.name === 'Edit' || u.name === 'MultiEdit' || u.name === 'Write') {
        if (c.is_error) out(`${dim(hhmm(t))}  ${red('✗')} ${u.name.toLowerCase()} ${rel(i.file_path)}\n${tail(text, 3)}`);
        else addEdit(t, u.name === 'Write' ? 'add' : 'update', i.file_path);
        continue;
      }
      flushEdits();
      if (u.name === 'Bash') out(`${dim(hhmm(t))}  ${mark} ${clip(String(i.command || '').replace(/\s*\r?\n\s*/g, ' ⏎ '), width() - 16)}\n`);
      else if (u.name === 'Read') out(`${dim(hhmm(t))}  ${mark} read ${rel(i.file_path)}\n`);
      else if (u.name === 'Grep' || u.name === 'Glob') out(`${dim(hhmm(t))}  ${cyan('⌕')} ${u.name.toLowerCase()} ${clip(String(i.pattern || ''), 60)}${i.path ? dim(' in ' + rel(i.path)) : ''}\n`);
      else out(`${dim(hhmm(t))}  ${mark} ${u.name}\n`);
      if (c.is_error) out(tail(text, 6));
    }
    return;
  }
  if (r.type === 'result') {
    const u = r.usage || {};
    const verdict = String(r.result || '').match(/^REVIEW: (APPROVE|CHANGES)/m);
    out(`${dim(hhmm(t))}  ${dim('── run finished · ' + (u.output_tokens || 0).toLocaleString() + ' tokens written ──')}${verdict ? '  ' + (verdict[1] === 'APPROVE' ? green : yellow)(bold(verdict[0])) : ''}\n`);
  }
}

// ---------- following the files ----------
const files = new Map();   // name -> { name, pos, rest, started, tools, kind, birth }
function scan() {
  let names = [];
  try { names = fs.readdirSync(LOGS).filter(n => n.startsWith(id + '-') && /^(build|review)-\d+\.log$|^events\.log$/.test(n.slice(id.length + 1))); } catch { return; }
  for (const name of names) if (!files.has(name)) {
    let birth = Date.now(); try { const s = fs.statSync(path.join(LOGS, name)); birth = s.birthtimeMs || s.mtimeMs; } catch { /* raced */ }
    files.set(name, { name, pos: 0, rest: '', started: false, tools: {}, kind: name.endsWith('events.log') ? 'events' : null, birth, n: 0 });
  }
}
function read(f) {
  const file = path.join(LOGS, f.name);
  let size; try { size = fs.statSync(file).size; } catch { return []; }
  if (size <= f.pos) return [];
  const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(size - f.pos);
  fs.readSync(fd, buf, 0, buf.length, f.pos); fs.closeSync(fd); f.pos = size;
  const lines = (f.rest + buf.toString('utf8')).split('\n'); f.rest = lines.pop();
  const recs = [];
  for (const l of lines) {
    let r; try { r = JSON.parse(l); } catch { continue; }
    // logs written before stamp.js have no times: keep their order, placed at the file's creation time
    const t = r._t ? Date.parse(r._t) : f.birth + (f.n++) * 1e-3;
    recs.push({ f, r, t });
  }
  return recs;
}
function render({ f, r, t }) {
  if (f.kind === 'events') { flushEdits(); return event(r); }
  if (!f.kind) f.kind = r.type === 'thread.started' || r.type === 'turn.started' || r.item ? 'codex' : 'claude';
  if (!f.started) { flushEdits(); f.started = true; header(f, r._t || t); }
  if (r.raw) { flushEdits(); return out(dim(`${hhmm(r._t)}  ! ${clip(r.raw, width() - 14)}\n`)); }
  if (f.kind === 'codex' && r.type === 'item.completed' && r.item && r.item.type === 'file_change') {
    for (const ch of r.item.changes || []) addEdit(r._t, ch.kind, ch.path);
    return;
  }
  const before = edits.length;
  if (f.kind === 'claude' && r.type === 'user') return claude(f, r);
  if (before) flushEdits();
  (f.kind === 'codex' ? codex : claude)(f, r);
}
function pump() {
  scan();
  const recs = [];
  for (const f of files.values()) recs.push(...read(f));
  recs.sort((a, b) => a.t - b.t).forEach(render);
  if (edits.length && (once || Date.now() - lastEdit > 1500)) flushEdits();
}

pump();
if (once) { flushEdits(); process.exit(0); }
if (!files.size) out(dim(`waiting for ${id}: no runs yet in ${LOGS}\n`));
setInterval(pump, 500);
