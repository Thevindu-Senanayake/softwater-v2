// task-dag.hash (spec 11 §0 step 4): SHA-256 over every input of the executable graph and of the planner, in a fixed
// order, line endings normalised. Written by specs/task-dag.js; tools/agents/ready.js recomputes it and refuses to run
// on a mismatch. Node only, no dependencies.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = __dirname;
const FIXED = ['task-dag.js', 'task-dag.base.csv', 'sw3-task-disposition.csv', 'sw3-held-baseline.csv', 'sw3-slices.csv',
  'sw3-milestones.csv', 'sw3-card-milestones.csv', 'sw3-actuals.csv', 'sw3-fakes.csv', 'plan.js',
  '../jira/epic-keys.csv'];
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r/g, '');

function inputs() {
  const slices = read('sw3-slices.csv').trim().split('\n').slice(1).map(l => l.split(',')[1]).filter(Boolean);
  return [...FIXED, ...slices];
}
function dagHash() {
  const h = crypto.createHash('sha256');
  for (const f of inputs()) { h.update(f + '\n'); h.update(read(f)); }
  return h.digest('hex');
}
module.exports = { dagHash, inputs };
