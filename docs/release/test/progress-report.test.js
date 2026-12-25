const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const release = resolve(__dirname, '..');
const read = file => readFileSync(resolve(release, file), 'utf8');
const template = read('progress-template.md');
test('reportContainsEveryRequiredSection', () => {
  const lines = template.split(/\r?\n/);
  for (const field of [
    '## Cards by slice', '| Slice | Completed cards | Outstanding cards |',
    '## Integrated testing progress', '| Flow | Passed / planned | Failed | Blocked |',
    '## Open defects by severity', '| Severity | Open count | Defect IDs |',
    '## Dependencies', '| Client documents |', '| Migration dates |',
    '## Risks', '| Risk ID | Severity | Scope and date impact | Owner and status | Reported to PO |',
    '## PO decisions needed', '| Card or risk | Decision requested | Needed by |',
  ]) assert.ok(lines.some(line => line.startsWith(field)), 'Missing ' + field);
});

const colombo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' });
function instant(value) {
  assert.match(value, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  const date = new Date(value);
  assert.equal(date.toISOString(), value.replace('Z', '.000Z'));
  return date;
}

function checkRisk(row) {
  // Keep commas and escaped quotes inside quoted descriptions and decisions.
  const cells = [...(row + ',').matchAll(/("(?:[^"]|"")*"|[^",\r\n]*),/g)];
  assert.equal(cells.map(m => m[0]).join(''), row + ',');
  assert.equal(cells.length, 8);
  const [id, raised, severity, , , , , reported] = cells.map(m => m[1].replace(/^"|"$/g, '').trim());
  if (severity.toLowerCase() !== 'critical') return;
  const start = instant(raised);
  const end = instant(reported);
  assert.ok(end >= start, id + ' reported before being raised');
  assert.equal(colombo.format(end), colombo.format(start), id + ' reported late');
}

test('criticalRiskReportedOnRaisedDate', () => {
  const [header, ...rows] = read('risks.csv').trimEnd().split(/\r?\n/);
  assert.equal(header, 'id,raised_at,severity,description,decision_needed,owner,status,reported_at');
  rows.forEach(checkRisk);
  const risk = 'R1,2027-01-01T18:29:00Z,CRITICAL,"Input missed, migration blocked",Replan,Lead,Open,';
  checkRisk(risk + '2027-01-01T18:29:59Z');
  assert.throws(() => checkRisk(risk + '2027-01-01T18:30:00Z'), /reported late/);
  assert.throws(() => checkRisk(risk + '2027-01-01T18:28:00Z'), /before being raised/);
  assert.throws(() => checkRisk(risk));
});

const goLive = read('../../specs/sw3-milestones.csv').match(/^3\.0,([\d-]+),/m)[1];
function checkSchedule(dates, through) {
  // Count the development start as day one, independent of the host time zone.
  const day = new Date('2026-12-16');
  const end = new Date(through);
  day.setUTCDate(day.getUTCDate() + 2);
  while (day <= end) {
    const date = day.toISOString().slice(0, 10);
    assert.ok(dates.includes(date), 'Missing ' + date);
    day.setUTCDate(day.getUTCDate() + 3);
  }
}

test('missingThirdDayReportFails', () => {
  assert.match(template, /every third calendar day/);
  assert.ok(template.includes('2026-12-18') && template.includes(goLive));
  // A supplied list spanning weekends, holidays and the year boundary.
  const dates = ['2026-12-18', '2026-12-21', '2026-12-24', '2026-12-27', '2026-12-30', '2027-01-02'];
  const through = '2027-01-02';
  checkSchedule(dates, through);
  for (const missing of dates) {
    const incomplete = dates.filter(date => date !== missing);
    assert.throws(() => checkSchedule(incomplete, through), { message: 'Missing ' + missing });
  }
});
