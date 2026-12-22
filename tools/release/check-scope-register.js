'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Stable PO2 A3 identifiers in release plan §4.1 order.
const items = [
  'organization',
  'users and access',
  'membership',
  'customers',
  'zones',
  'addresses',
  'tariffs',
  'invoices',
  'instalments and recurring invoices',
  'billing',
  'statements',
  'meters and the Meter Reading App',
  'receipts and cheques',
  'cash and bank',
  'fund transfers',
  'GL and JVs',
  'agency',
  'item master',
  'inventory',
  'MCN',
  'purchasing',
  'suppliers',
  'payment vouchers',
  'employees',
  'service requests and work orders',
  'migration',
  'essential outputs and reports',
  'Trial Balance and basic financial reports',
];
const exemption = '3.1-P2,EXEMPT,specified in the 3.1 Phase 2 specs,,,';

function readInputs() {
  const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');
  return {
    register: read('docs/release/scope-register.csv'),
    log: read('docs/release/change-log.md'),
    dag: read('specs/task-dag.csv'),
    milestones: read('specs/sw3-card-milestones.csv')
  };
}

// Like the DAG, the register uses spaces for lists and no embedded commas.
function rows(csv, header) {
  const [first, ...lines] = csv.trim().split(/\r?\n/);
  if (first !== header) throw new Error('Expected header ' + header);
  return lines.filter(line => line.trim());
}

function check({ register, log, dag, milestones }) {
  const errors = [];
  const releases = new Map();
  for (const row of rows(dag, 'task_id,spec,estimate_days,prerequisites,earliest_finish_day')) {
    releases.set(row.split(',')[0], '3.0');
  }
  for (const row of rows(milestones, 'card,release,needs,deliverable')) {
    const [card, release] = row.split(',');
    if (!releases.has(card) || !['3.0', '3.1-P1', '3.1-P2'].includes(release)) {
      errors.push('invalid release binding for ' + card);
    } else {
      releases.set(card, release);
    }
  }

  const decisions = log.split(/\r?\n/).filter(line => line.startsWith('|'))
    .slice(2).map(line => line.trim().slice(1, -1).split('|').map(value => value.trim()));
  const lines = rows(register, 'item,status,reason,slices,cards,decision_ref');
  if (lines.at(-1) === exemption) lines.pop();
  else errors.push('missing 3.1-P2 exemption');

  const seen = new Set();
  const covered = new Set();
  let previous = -1;
  for (const line of lines) {
    const fields = line.split(',').map(value => value.trim());
    const [item, status, reason, slices, cards, ref] = fields;
    const index = items.indexOf(item);
    if (index < 0 || seen.has(item)) errors.push('unknown or duplicate item ' + item);
    if (index < previous) errors.push('incorrect item order at ' + item);
    previous = index;
    seen.add(item);
    if (fields.length !== 6 || reason || !slices || !cards) {
      errors.push('invalid mapping for ' + item);
      continue;
    }

    const deferred = status === 'DEFERRED-AGREED';
    if (deferred) {
      const matches = decisions.filter(row => row[0] === ref);
      const [, date, target, decision, po, rationale, effect, phase] = matches[0] || [];
      if (!ref || matches.length !== 1 || matches[0].length !== 8 || !date || target !== item ||
          decision !== status || !po || !rationale || !effect || !['3.1-P1', '3.1-P2'].includes(phase)) {
        errors.push('invalid decision for ' + item);
      }
    } else if (status !== 'IN' || ref) {
      errors.push('invalid status or reference for ' + item);
    }

    for (const card of cards.split(/\s+/)) {
      if (!releases.has(card)) errors.push(item + ': unknown card ' + card);
      if (deferred && releases.get(card) === '3.0') errors.push(item + ': ' + card + ' still bound to 3.0');
      covered.add(card);
    }
  }
  for (const item of items) if (!seen.has(item)) errors.push('missing item ' + item);
  for (const [card, release] of releases) {
    if (release === '3.0' && !covered.has(card)) errors.push('missing card ' + card);
  }
  return errors;
}

module.exports = { readInputs, check };
if (require.main === module) {
  const errors = check(readInputs());
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Scope register: PASS');
  }
}
