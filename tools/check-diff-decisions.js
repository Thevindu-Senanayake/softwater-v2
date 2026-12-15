#!/usr/bin/env node
// tools/check-diff-decisions.js - checker of golden-master/decisions/diff-decisions.yml (07 s2.8, D-084).
// Rules implemented here: 2-4 (decisions), 1 (with --report), 7-9 (registry of behavioural deviation ids).
// Rules 5-6 (stale decisions, nightly summary) need nightly history and are added by TM-09.
// The canonical command used by all specs is `node tools/check-diff-decisions.js` (no wrapper; R3-004).
// Namespaces: D-PI- (01), D-L (02), D-CUST- (03), D-BIL- (04), D-INV-/D-NOT- (05), D-TM- (07); D-084 amended by R3-008.
//
// Usage: node tools/check-diff-decisions.js [--root DIR] [--file YAML] [--specs DIR] [--spec NN]
//                                          [--report diff-report.json] [--scan-extra FILE]...
// Exit 0 = clean, 1 = violations, 2 = usage or parse error.
'use strict';
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const a = { root: path.resolve(__dirname, '..'), extra: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--root') { a.root = path.resolve(v); i++; }
    else if (k === '--file') { a.file = v; i++; }
    else if (k === '--specs') { a.specs = v; i++; }
    else if (k === '--spec') { a.spec = v; i++; }
    else if (k === '--report') { a.report = v; i++; }
    else if (k === '--scan-extra') { a.extra.push(v); i++; }
    else if (k === '-h' || k === '--help') { a.help = true; }
    else throw new Error('unknown argument ' + k);
  }
  a.file = path.resolve(a.root, a.file || 'golden-master/decisions/diff-decisions.yml');
  a.specs = path.resolve(a.root, a.specs || 'specs');
  return a;
}

// Restricted YAML: top-level keys `decisions:` and `registry:`, each `[]` or a list of maps;
// list items start with "  - key: value"; further keys "    key: value"; one nested map level
// ("    match:" followed by "      key: value"); values are scalars, quoted strings or flow lists.
function scalar(s) {
  s = s.trim();
  if (s === '' || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    return inner === '' ? [] : inner.split(',').map(x => scalar(x));
  }
  if (s.startsWith('"') && s.endsWith('"')) return JSON.parse(s);
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}
function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q && line[i - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}
function parseYaml(text) {
  const doc = {};
  let top = null, item = null, nested = null;
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim()) return;
    let m;
    if ((m = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/))) {
      top = m[1]; item = null; nested = null;
      doc[top] = m[2] ? scalar(m[2]) : [];
      return;
    }
    if ((m = line.match(/^  - ([\w-]+):\s*(.*)$/))) {
      if (!Array.isArray(doc[top])) throw new Error(`line ${n + 1}: list item outside a list`);
      item = {}; doc[top].push(item); nested = null;
      item[m[1]] = scalar(m[2]);
      return;
    }
    if ((m = line.match(/^    ([\w-]+):\s*(.*)$/)) && item) {
      if (m[2] === '') { nested = {}; item[m[1]] = nested; } else { nested = null; item[m[1]] = scalar(m[2]); }
      return;
    }
    if ((m = line.match(/^      ([\w-]+):\s*(.*)$/)) && nested) { nested[m[1]] = scalar(m[2]); return; }
    throw new Error(`line ${n + 1}: unsupported YAML: ${raw}`);
  });
  return doc;
}

const ID_RE = /D-(?:PI-|L|CUST-|BIL-|INV-|NOT-|TM-)[0-9]+/g;
function specIdsOf(dir, extra) {
  const files = fs.readdirSync(dir).filter(f => /^0[1-5].*\.md$/.test(f) || /^07.*\.md$/.test(f)).map(f => path.join(dir, f));
  const found = new Map(); // id -> Set(specId)
  for (const f of files.concat(extra)) {
    const spec = path.basename(f).slice(0, 2);
    const text = fs.readFileSync(f, 'utf8');
    for (const id of text.match(ID_RE) || []) {
      if (!found.has(id)) found.set(id, new Set());
      if (/^\d\d$/.test(spec) && spec !== '00' && spec !== '06') found.get(id).add(spec);
    }
  }
  return found;
}
function specOfId(id) {
  if (id.startsWith('D-PI-')) return '01';
  if (id.startsWith('D-L')) return '02';
  if (id.startsWith('D-CUST-')) return '03';
  if (id.startsWith('D-BIL-')) return '04';
  if (id.startsWith('D-INV-') || id.startsWith('D-NOT-')) return '05';
  if (id.startsWith('D-TM-')) return '07';
  return null;
}

function check(a) {
  const errors = [];
  const doc = parseYaml(fs.readFileSync(a.file, 'utf8'));
  const decisions = Array.isArray(doc.decisions) ? doc.decisions : [];
  const registry = Array.isArray(doc.registry) ? doc.registry : [];
  if (!Array.isArray(doc.decisions)) errors.push('top-level key `decisions:` missing');
  if (!Array.isArray(doc.registry)) errors.push('top-level key `registry:` missing');

  // decisions: rules 2-4
  const decIds = new Set();
  for (const d of decisions) {
    const id = d.id || '(no id)';
    if (!/^GM-D-\d{4}$/.test(id)) errors.push(`${id}: decision id must be GM-D-nnnn`);
    if (decIds.has(id)) errors.push(`${id}: duplicate decision id`);
    decIds.add(id);
    if (d.resolved === true) continue;
    if (d.status === 'v2-bug' || d.status === 'pending') errors.push(`${id}: status ${d.status} fails CI (rule 2)`);
    else if (d.status === 'intentional' || d.status === 'v1-bug-fixed') {
      if (!d.rationale || String(d.rationale).length < 20) errors.push(`${id}: rationale shorter than 20 characters (rule 3)`);
      for (const k of ['approvedBy', 'decidedAt', 'jira']) if (!d[k]) errors.push(`${id}: ${k} missing (rule 3)`);
    } else errors.push(`${id}: unknown status ${d.status}`);
    const m = d.match || {};
    if (m.scope === 'global') {
      if (m.cause !== 'ROUNDING') errors.push(`${id}: global predicate allowed only for ROUNDING (rule 4)`);
      if (!d.predicate || !/abs\(v1 - v2\) <= 0\.01/.test(String(d.predicate))) errors.push(`${id}: global predicate must bound abs(v1 - v2) <= 0.01 (rule 4)`);
    }
  }

  // registry: rules 7-9
  const kinds = new Set(['intentional', 'quirk-kept', 'not-observable', 'withdrawn']);
  const reg = new Map();
  for (const r of registry) {
    const id = r.id || '(no id)';
    if (!new RegExp('^' + ID_RE.source + '$').test(id)) errors.push(`${id}: not a behavioural deviation id`);
    if (reg.has(id)) errors.push(`${id}: duplicate registry entry`);
    reg.set(id, r);
    if (String(r.specId) !== specOfId(id)) errors.push(`${id}: specId ${r.specId} does not match the namespace (${specOfId(id)})`);
    if (!kinds.has(r.kind)) errors.push(`${id}: kind ${r.kind} not in ${[...kinds].join('|')}`);
    if (typeof r.observable !== 'boolean') errors.push(`${id}: observable must be true or false`);
    if (!Array.isArray(r.decisions)) errors.push(`${id}: decisions must be a list`);
    if (!r.rationale || String(r.rationale).length < 20) errors.push(`${id}: rationale shorter than 20 characters`);
    for (const g of r.decisions || []) if (!decIds.has(g)) errors.push(`${id}: decision ${g} does not exist in decisions:`);
    if (r.kind === 'intentional' && r.observable === true && (!r.decisions || r.decisions.length === 0))
      errors.push(`${id}: observable intentional entry without decisions (rule 9)`);
  }
  const found = specIdsOf(a.specs, a.extra.map(f => path.resolve(a.root, f)));
  const inScope = id => !a.spec || specOfId(id) === a.spec;
  for (const [id, specs] of found) {
    if (!inScope(id)) continue;
    if (!reg.has(id)) { errors.push(`${id}: used in spec ${[...specs].join(',') || '?'} but has no registry entry (rule 7)`); continue; }
    if (specs.size && !specs.has(specOfId(id))) errors.push(`${id}: found only in spec ${[...specs].join(',')}, namespace belongs to ${specOfId(id)}`);
  }
  for (const [id, r] of reg) {
    if (!inScope(id)) continue;
    if (!found.has(id) && r.kind !== 'withdrawn') errors.push(`${id}: registry entry without a spec occurrence (rule 8)`);
  }

  // rule 1 (optional): every diff of a gm-diff report matches a decision fingerprint
  if (a.report) {
    const rep = JSON.parse(fs.readFileSync(path.resolve(a.root, a.report), 'utf8'));
    const fps = new Set();
    for (const d of decisions) for (const f of ((d.match || {}).fingerprints || [])) fps.add(f);
    for (const diff of rep.diffs || []) if (!fps.has(diff.fingerprint) && !diff.decision) errors.push(`undecided diff ${diff.fingerprint} (${diff.scenarioId} ${diff.cause}) (rule 1)`);
  }
  return { errors, stats: { decisions: decisions.length, registry: registry.length, specIds: found.size } };
}

function main() {
  let a;
  try { a = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); return 2; }
  if (a.help) { console.log('see header of tools/check-diff-decisions.js'); return 0; }
  let res;
  try { res = check(a); } catch (e) { console.error('DIFF DECISIONS: ERROR ' + e.message); return 2; }
  for (const e of res.errors) console.log('FAIL  ' + e);
  console.log(`decisions: ${res.stats.decisions}, registry entries: ${res.stats.registry}, spec ids found: ${res.stats.specIds}${a.spec ? ' (spec ' + a.spec + ')' : ''}`);
  console.log(res.errors.length ? `DIFF DECISIONS: FAIL (${res.errors.length})` : 'DIFF DECISIONS: PASS');
  return res.errors.length ? 1 : 0;
}

if (require.main === module) process.exit(main());
module.exports = { parseYaml, check, parseArgs };
