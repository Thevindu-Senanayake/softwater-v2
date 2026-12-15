// node --test tools/test/task-dag.test.js  (PI3-00: graph gates of spec 11 §0, findings PT-R1-1 and PT-R1-2)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SPECS = path.resolve(__dirname, '..', '..', 'specs');

// a copy of specs/ (and jira/epic-keys.csv, a hash input) in a temporary folder; task-dag.js writes only next to itself
function fixture(mutate) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'dag-'));
  const root = path.join(top, 'specs');
  fs.mkdirSync(root);
  fs.mkdirSync(path.join(top, 'jira'));
  fs.copyFileSync(path.join(SPECS, '..', 'jira', 'epic-keys.csv'), path.join(top, 'jira', 'epic-keys.csv'));
  for (const f of fs.readdirSync(SPECS)) {
    const p = path.join(SPECS, f);
    if (fs.statSync(p).isFile()) fs.copyFileSync(p, path.join(root, f));
  }
  if (mutate) mutate(root);
  return root;
}
function run(root) { return spawnSync(process.execPath, [path.join(root, 'task-dag.js')], { encoding: 'utf8' }); }
function edit(root, file, from, to) {
  const p = path.join(root, file), s = fs.readFileSync(p, 'utf8');
  assert.ok(s.includes(from), `${file} contains ${from}`);
  fs.writeFileSync(p, s.replace(from, to));
}

test('the committed inputs give a valid graph', () => {
  const r = run(fixture());
  assert.strictEqual(r.status, 0, r.stderr);
});

test('a re-adopted baseline card missing from its owner §7 table fails (PT-R1-1)', () => {
  const root = fixture(r => edit(r, 'sw3-task-disposition.csv', 'BILL-01,04,WITHDRAWN,', 'BILL-01,04,KEEP,'));
  const r = run(root);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /re-adopted BILL-01 is not in the §7 table/);
});

test('a baseline owner that is not a slice key fails (PT-R1-2)', () => {
  const root = fixture(r => edit(r, 'sw3-held-baseline.csv', 'BILL-01,direct,meter and billing slice', 'BILL-01,direct,no such slice'));
  const r = run(root);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /owning slice 'no such slice' is not a slice/);
});

test('a HELD row fails', () => {
  const root = fixture(r => edit(r, 'sw3-task-disposition.csv', 'PI-06,01,KEEP,', 'PI-06,01,HELD,'));
  const r = run(root);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /PI-06 is still HELD/);
});
