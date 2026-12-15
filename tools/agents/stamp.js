#!/usr/bin/env node
// Runs one agent CLI and writes its output to stdout with the time of every line, so a session can be replayed with
// real step times (tools/agents/view.js). Started by orchestrate.js, detached and hidden; the agent is its child.
//
//   node tools/agents/stamp.js <command> [args...]      stdin is passed to the command
//
// A JSON line gets "_t" (ISO time) as its first key; any other line becomes {"_t": ..., "raw": "<line>"}.
// The exit code is the command's.
'use strict';
const { spawn } = require('child_process');

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) { console.error('usage: stamp.js <command> [args...]'); process.exit(2); }

const now = () => new Date().toISOString();
const emit = line => {
  if (!line.trim()) return;
  const t = line.trimStart();
  process.stdout.write(t.startsWith('{') && t.trimEnd().endsWith('}') && t.slice(1).trim() !== '}'
    ? `{"_t":"${now()}",${t.slice(1)}\n`
    : JSON.stringify({ _t: now(), raw: line }) + '\n');
};
function lines(stream) {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', d => { const parts = (rest + d).split(/\r?\n/); rest = parts.pop(); parts.forEach(emit); });
  stream.on('end', () => { if (rest) emit(rest); rest = ''; });
}

const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
lines(child.stdout);
lines(child.stderr);
process.stdin.pipe(child.stdin);
child.on('error', e => { emit(`stamp: could not start ${cmd}: ${e.message}`); process.exitCode = 127; });
// exit when the agent exits: a process it left behind (for example a Gradle daemon) may hold its output pipes open,
// and waiting for them would keep the run looking alive to the orchestrator
child.on('exit', code => {
  process.exitCode = code == null ? 1 : code;
  setTimeout(() => process.exit(), 2000).unref();
});
