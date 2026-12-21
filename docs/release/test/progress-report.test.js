const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');

const release = resolve(__dirname, '..');
const read = file => readFileSync(resolve(release, file), 'utf8');
const template = read('progress-template.md');
const progress = resolve(release, 'progress');
const reports = existsSync(progress) ? readdirSync(progress).filter(f => /^\d{4}-\d\d-\d\d\.md$/.test(f)) : [];
const latest = reports.toSorted().at(-1);

function checkFields(markdown) {
  const lines = markdown.split(/\r?\n/);
  for (const field of [
    '## Cards by slice', '| Slice | Completed cards | Outstanding cards |',
    '## Integrated testing progress', '| Flow | Passed / planned | Failed | Blocked |',
    '## Open defects by severity', '| Severity | Open count | Defect IDs |',
    '## Dependencies', '| Client documents |', '| Migration dates |',
    '## Risks', '| Risk ID | Severity | Scope and date impact | Owner and status | Reported to PO |',
    '## PO decisions needed', '| Card or risk | Decision requested | Needed by |',
    '| Open | Overdue | Answered |',
  ]) assert.ok(lines.some(line => line.startsWith(field)), 'Missing ' + field);
}

test('reportContainsEveryRequiredSection', () => {
  checkFields(template);
  for (const file of reports) checkFields(read('progress/' + file));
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
function checkSchedule(files, through) {
  // UTC date arithmetic on calendar labels keeps the host time zone out of the schedule.
  const day = new Date('2026-12-16');
  day.setUTCDate(day.getUTCDate() + 2);
  while (day <= new Date(through)) {
    const file = day.toISOString().slice(0, 10) + '.md';
    assert.ok(files.includes(file), 'Missing ' + file);
    day.setUTCDate(day.getUTCDate() + 3);
  }
}

test('missingThirdDayReportFails', () => {
  assert.match(template, /every third calendar day/);
  assert.ok(template.includes('2026-12-18') && template.includes(goLive));
  // Independent fixture for D-S3-158. Dated reports are prepared separately.
  const dates = ['2026-12-18', '2026-12-21', '2026-12-24', '2026-12-27', '2026-12-30',
    '2027-01-02', '2027-01-05', '2027-01-08', '2027-01-11', '2027-01-14', '2027-01-17',
    '2027-01-20', '2027-01-23', '2027-01-26', '2027-01-29', '2027-02-01', '2027-02-04',
    '2027-02-07', '2027-02-10', '2027-02-13', '2027-02-16', '2027-02-19', '2027-02-22',
    '2027-02-25', '2027-02-28', '2027-03-03', '2027-03-06', '2027-03-09', '2027-03-12',
    '2027-03-15', '2027-03-18', '2027-03-21'].map(date => date + '.md');
  checkSchedule(dates, goLive);
  for (const missing of dates) {
    assert.throws(() => checkSchedule(dates.filter(f => f !== missing), goLive), { message: 'Missing ' + missing });
  }
  if (latest) checkSchedule(reports, [goLive, latest.slice(0, 10)].sort()[0]);
});

function checkLatest(files, markdown) {
  const date = files.toSorted().at(-1).slice(0, 10);
  assert.ok(markdown.split(/\r?\n/)[0].includes(date), 'Expected report for ' + date);
  checkFields(markdown);
}

test('latestReportIsPublishedToReviewEnvironment', () => {
  // Repository side only. PI3-00R owns rendering and authenticated access.
  assert.ok(template.includes('docs/release/progress/YYYY-MM-DD.md'));
  assert.match(template.replace(/\s+/g, ' '),
    /Merge the dated file to main\. PI3-00R displays the latest committed report \(greatest ISO date in docs\/release\/progress\/\) in the review environment\./);
  const files = ['2027-01-02.md', '2026-12-30.md'];
  checkLatest(files, template.replace('YYYY-MM-DD', '2027-01-02'));
  assert.throws(() => checkLatest(files, template.replace('YYYY-MM-DD', '2026-12-30')),
    /Expected report for 2027-01-02/);
  if (latest) checkLatest(reports, read('progress/' + latest));
});
