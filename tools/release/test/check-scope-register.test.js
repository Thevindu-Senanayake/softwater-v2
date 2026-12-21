const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readInputs, check } = require('../check-scope-register');

const inputs = readInputs();
const deferred = {
  ...inputs,
  register: inputs.register.replace('membership,IN,', 'membership,DEFERRED-AGREED,')
    .replace(/(membership,.*,)$/m, '$1D1'),
  log: inputs.log + '\n| D1 | 2026-12-22 | membership | DEFERRED-AGREED | PO letter | refinement | no disruption | 3.1-P1 |',
  milestones: inputs.milestones + '\n' + ['01', '02', '06', '07', '11', '12']
    .map(id => 'C2-' + id + ',3.1-P1,,').join('\n')
};

test('completeRegisterPasses', () => assert.deepEqual(check(inputs), []));

test('missingA3ItemFails', () => {
  const register = inputs.register.replace(/^zones,.*$/m, '');
  assert.match(check({ ...inputs, register }).join('\n'), /missing item zones/);
});

test('missingThreeZeroCardFails', () => {
  const register = inputs.register.replace('PI3-14 ', '');
  assert.match(check({ ...inputs, register }).join('\n'), /missing card PI3-14/);
});

test('deferralWithoutPoReferenceFails', () => {
  const log = deferred.log.replace('PO letter', '');
  assert.match(check({ ...deferred, log }).join('\n'), /invalid decision.*membership/);
});

test('deferredItemBoundToThreeZeroFails', () => {
  const milestones = deferred.milestones.replace('C2-06,3.1-P1', 'C2-06,3.0');
  assert.match(check({ ...deferred, milestones }).join('\n'), /membership.*C2-06.*3\.0/);
});

test('defaultReleaseAlsoBlocksDeferral', () => {
  assert.match(check({ ...deferred, milestones: inputs.milestones }).join('\n'), /membership.*C2-06.*3\.0/);
});

test('jointDecisionPasses', () => assert.deepEqual(check(deferred), []));

test('unmatchedDecisionFails', () => {
  for (const field of ['D1', 'membership', 'refinement', 'no disruption', '3.1-P1']) {
    const log = deferred.log.replace('| ' + field + ' |', '|  |');
    assert.match(check({ ...deferred, log }).join('\n'), /invalid decision.*membership/);
  }
});

test('stableNamesAndOrder', () => {
  const register = inputs.register.replace(/^(zones,.*)\r?\n(addresses,.*)/m, '$2\n$1');
  assert.match(check({ ...inputs, register }).join('\n'), /order/);
  for (const name of ['receipts', 'receipts,cheques', 'receipts and cheques\nreceipts and cheques']) {
    const changed = inputs.register.replace('receipts and cheques', name);
    assert.ok(check({ ...inputs, register: changed }).length);
  }
});
