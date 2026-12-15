// node --test tools/test/check-diff-decisions.test.js  (07 s2.8, TM-09 acceptance 4)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '..', 'check-diff-decisions.js');

function fixture(specText, yaml) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cdd-'));
  fs.mkdirSync(path.join(root, 'specs'));
  fs.mkdirSync(path.join(root, 'golden-master', 'decisions'), { recursive: true });
  fs.writeFileSync(path.join(root, 'specs', '04-billing.md'), specText);
  fs.writeFileSync(path.join(root, 'golden-master', 'decisions', 'diff-decisions.yml'), yaml);
  return root;
}
function run(root) {
  try { execFileSync(process.execPath, [SCRIPT, '--root', root], { stdio: 'pipe' }); return 0; }
  catch (e) { return e.status; }
}
const entry = (id, extra = '') => `  - id: ${id}\n    specId: "04"\n    kind: intentional\n    observable: false\n    decisions: []\n    rationale: "a rationale that is long enough"\n${extra}`;

test('clean registry exits 0', () => {
  assert.strictEqual(run(fixture('uses D-BIL-10 only', `decisions: []\nregistry:\n${entry('D-BIL-10')}`)), 0);
});
test('spec id without registry entry exits 1', () => {
  assert.strictEqual(run(fixture('uses D-BIL-10 and D-BIL-11', `decisions: []\nregistry:\n${entry('D-BIL-10')}`)), 1);
});
test('registry entry without spec occurrence exits 1', () => {
  assert.strictEqual(run(fixture('uses D-BIL-10', `decisions: []\nregistry:\n${entry('D-BIL-10')}${entry('D-BIL-11')}`)), 1);
});
test('pending decision exits 1', () => {
  const yaml = `decisions:\n  - id: GM-D-0001\n    status: pending\n    match:\n      scope: scenario\n      cause: ROUNDING\nregistry:\n${entry('D-BIL-10')}`;
  assert.strictEqual(run(fixture('uses D-BIL-10', yaml)), 1);
});
test('observable intentional entry without decisions exits 1', () => {
  const yaml = `decisions: []\nregistry:\n${entry('D-BIL-10').replace('observable: false', 'observable: true')}`;
  assert.strictEqual(run(fixture('uses D-BIL-10', yaml)), 1);
});
test('observable intentional entry with an existing decision exits 0', () => {
  const yaml = `decisions:\n  - id: GM-D-0001\n    status: intentional\n    rationale: "finance approved the rejected second reversal"\n    approvedBy: finance\n    decidedAt: 2026-12-02\n    jira: ERP-1\n    match:\n      scope: scenario\n      cause: OTHER\nregistry:\n${entry('D-BIL-10').replace('observable: false', 'observable: true').replace('decisions: []', 'decisions: [GM-D-0001]')}`;
  assert.strictEqual(run(fixture('uses D-BIL-10', yaml)), 0);
});
