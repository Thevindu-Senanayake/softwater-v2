// node --test tools/test/lint-ownership.test.js  (file-ownership lint: one fixture repository per case)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const LINT = path.resolve(__dirname, '..', 'lint-ownership.js');

// cards: { ID: { deps: [..], rows: ['`a/b.java` | create'], done } }; mainFiles: tracked paths; shared: registry lines
function repo(cards, { mainFiles = [], shared = [], trees = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'own-'));
  fs.mkdirSync(path.join(root, 'jira', 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(root, 'specs'));
  const dag = ['id,spec,est,deps,start'];
  for (const [id, c] of Object.entries(cards)) {
    dag.push(`${id},1,1,${(c.deps || []).join(' ')},0`);
    const rows = c.rows.map(r => { const [p, a] = r.split(' | '); return `| \`${p}\` | ${a} | x |`; }).join('\n');
    fs.writeFileSync(path.join(root, 'jira', 'tasks', id + '.md'),
      `---\nid: ${id}\nmodule: x\ndue: ${c.done ? 'DONE' : '2027-01-01'}\n---\n## Files to create or modify\n| Path | Action | Purpose |\n|---|---|---|\n${rows}\n\n## Next\n`);
  }
  fs.writeFileSync(path.join(root, 'specs', 'task-dag.csv'), dag.join('\n') + '\n');
  fs.writeFileSync(path.join(root, 'specs', 'shared-files.csv'), 'path,policy\n' + shared.join('\n') + '\n');
  fs.writeFileSync(path.join(root, 'specs', 'owned-trees.csv'), 'path,owners,note\n' + trees.join('\n') + '\n');
  for (const f of mainFiles) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), 'x'); }
  const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x', '--no-gpg-sign');
  return root;
}
const run = root => { const r = spawnSync('node', [LINT, '--root', root], { encoding: 'utf8' }); return { code: r.status, out: r.stderr }; };

test('R1 two cards create the same file', () => {
  const r = run(repo({ A: { rows: ['f/X.java | create'] }, B: { rows: ['f/X.java | create'] } }));
  assert.strictEqual(r.code, 1); assert.match(r.out, /\[R1\] f\/X\.java/);
});
test('create/modify shares a file without R1', () => {
  assert.strictEqual(run(repo({ A: { rows: ['f/X.java | create/modify'] }, B: { deps: ['A'], rows: ['f/X.java | create/modify'] } })).code, 0);
});
test('R2 modify with no creator, and ok when an ancestor creates it or it is on main', () => {
  assert.match(run(repo({ A: { rows: ['f/X.java | modify'] } })).out, /\[R2\]/);
  assert.strictEqual(run(repo({ A: { rows: ['f/X.java | create'] }, B: { deps: ['A'], rows: ['f/X.java | modify'] } })).code, 0);
  assert.strictEqual(run(repo({ A: { rows: ['f/X.java | modify'] } }, { mainFiles: ['f/X.java'] })).code, 0);
});
test('R2 a creator that is not an ancestor does not count', () => {
  assert.match(run(repo({ A: { rows: ['f/X.java | create'] }, B: { rows: ['f/X.java | modify'] } })).out, /\[R2\] f\/X\.java/);
});
test('R3 create of a file on main, but not for a DONE card', () => {
  assert.match(run(repo({ A: { rows: ['f/X.java | create'] } }, { mainFiles: ['f/X.java'] })).out, /\[R3\]/);
  assert.strictEqual(run(repo({ A: { done: true, rows: ['f/X.java | create'] } }, { mainFiles: ['f/X.java'] })).code, 0);
});
test('R4 directory and wildcard rows', () => {
  assert.match(run(repo({ A: { rows: ['f/dir/ | create'] } })).out, /\[R4\]/);
  assert.match(run(repo({ A: { rows: ['f/**/X.java | create'] } })).out, /\[R4\]/);
});
test('R5 unordered writers need the registry; ordered writers do not', () => {
  const cards = { A: { rows: ['f/S.txt | modify'] }, B: { rows: ['f/S.txt | modify'] } };
  assert.match(run(repo(cards, { mainFiles: ['f/S.txt'] })).out, /\[R5\] f\/S\.txt/);
  assert.strictEqual(run(repo(cards, { mainFiles: ['f/S.txt'], shared: ['f/S.txt,append-only'] })).code, 0);
  assert.strictEqual(run(repo({ A: cards.A, B: { deps: ['A'], rows: cards.B.rows } }, { mainFiles: ['f/S.txt'] })).code, 0);
});
test('R6 a registry entry nobody writes is reported', () => {
  assert.match(run(repo({ A: { rows: ['f/X.java | create'] } }, { shared: ['f/Gone.txt,append-only'] })).out, /\[R6\]/);
});
test('brace lists and bare names expand', () => {
  const r = run(repo({ A: { rows: ['f/Fake{One,Two}.java | create'] }, B: { rows: ['f/FakeTwo.java | create'] } }));
  assert.match(r.out, /\[R1\] f\/FakeTwo\.java/);
});
test('R4 is lifted by a registered owned tree, R7 needs its owners ordered, R8 flags an unused entry', () => {
  const cards = { A: { rows: ['f/dir/ | create'] }, B: { rows: ['f/dir/ | modify'] } };
  const reg = (owners, p = 'f/dir/') => ({ trees: [`${p},${owners},x`] });
  assert.strictEqual(run(repo({ A: cards.A }, reg('A'))).code, 0);
  assert.match(run(repo(cards, reg('A B'))).out, /\[R7\]/);
  assert.strictEqual(run(repo({ A: cards.A, B: { deps: ['A'], rows: cards.B.rows } }, reg('A B'))).code, 0);
  assert.match(run(repo({ A: cards.A }, reg('A', 'f/other/'))).out, /\[R8\]|\[R4\]/);
});
test('path macros expand (Paths: `C/` = `...`)', () => {
  const root = repo({ A: { rows: ['C/X.java | create'] }, B: { rows: ['C/X.java | create'] } });
  for (const id of ['A', 'B']) { const f = path.join(root, 'jira', 'tasks', id + '.md'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('| Path |', 'Paths: `C/` = `app/main/`\n\n| Path |')); }
  assert.match(run(root).out, /\[R1\] app\/main\/X\.java/);
});
test('a task branch that creates its own file is not an R3 against the base branch', () => {
  const root = repo({ A: { rows: ['f/X.java | create'] } });
  const g = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  const base = g('rev-parse', 'HEAD').stdout.trim();
  fs.mkdirSync(path.join(root, 'f')); fs.writeFileSync(path.join(root, 'f', 'X.java'), 'x');
  g('add', '-A'); g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'y', '--no-gpg-sign');
  assert.match(spawnSync('node', [LINT, '--root', root], { encoding: 'utf8' }).stderr, /\[R3\]/);
  const r = spawnSync('node', [LINT, '--root', root, '--base', base], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});
test('the committed briefs pass with the committed baseline', () => {
  const r = spawnSync('node', [LINT], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});
