// Tests for scripts/setup.mjs, with temporary projects and fake plugins. No test needs the claude CLI.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { END, HANDOFF, START, runSetup, updateAgents } from '../scripts/setup.mjs';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = path.join(PLUGIN, 'scripts', 'setup.mjs');
const tmp = prefix => fs.mkdtempSync(path.join(os.tmpdir(), `rfr-setup-${prefix}-`));
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');
const rfr = project => path.join(project, '.claude', 'rules', 'rfr');

// A fake plugin: { 'A.md': 'text', 'A.evidence.md': 'text' } under rules/. rules === null: no rules folder.
function fakePlugin(base, name, rules, version = '1.0.0') {
  const root = path.join(base, name);
  fs.mkdirSync(path.join(root, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name, version }));
  if (rules) {
    fs.mkdirSync(path.join(root, 'rules'), { recursive: true });
    for (const [file, text] of Object.entries(rules)) fs.writeFileSync(path.join(root, 'rules', file), text);
  }
  return root;
}

// Writes a plugins JSON file and returns its path.
function listFile(base, entries) {
  const file = path.join(base, 'plugins.json');
  fs.writeFileSync(file, JSON.stringify(entries));
  return file;
}

const entry = (name, root, extra = {}) => ({ id: `${name}@rfr`, version: '9.9.9', scope: 'user', enabled: true, installPath: root, ...extra });

// A project and a world of fake plugins; `selfRoot` is a fake rfr-core so the real one never joins.
function world({ plugins = {}, entries } = {}) {
  const base = tmp('world');
  const project = path.join(base, 'project');
  fs.mkdirSync(project);
  const roots = {};
  for (const [name, rules] of Object.entries(plugins)) roots[name] = fakePlugin(base, name, rules);
  const list = entries ?? Object.entries(roots).map(([name, root]) => entry(name, root));
  const pluginsJson = listFile(base, list);
  const selfRoot = roots['rfr-core'] ?? fakePlugin(base, 'self', { 'S-1.md': 'self rule\n' });
  const run = (extra = {}) => runSetup({ project, pluginsJson, selfRoot, ...extra });
  return { base, project, roots, pluginsJson, selfRoot, run };
}

const snapshot = dir => {
  const out = {};
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[path.relative(dir, p)] = { text: fs.readFileSync(p, 'latin1'), mtime: fs.statSync(p).mtimeMs };
    }
  };
  walk(dir);
  return out;
};

test('a first run copies the rules, leaves evidence out, records them, and writes AGENTS.md and the handoff', () => {
  const w = world({ plugins: { 'rfr-core': { 'CORE-1.md': 'one\n', 'CORE-1.evidence.md': 'ev\n', 'CORE-2.md': 'two\n' } } });
  const result = w.run();
  assert.equal(result.code, 0);
  assert.deepEqual(fs.readdirSync(path.join(rfr(w.project), 'rfr-core')).sort(), ['CORE-1.md', 'CORE-2.md']);
  assert.equal(read(rfr(w.project), 'rfr-core', 'CORE-1.md'), 'one\n');
  const record = JSON.parse(read(rfr(w.project), 'setup.json'));
  assert.equal(record.plugins['rfr-core'].version, '1.0.0');
  assert.deepEqual(Object.keys(record.plugins['rfr-core'].files), ['CORE-1.md', 'CORE-2.md']);
  const agents = read(w.project, 'AGENTS.md');
  assert.ok(agents.startsWith(`${START}\n## Rules for Robots\n`));
  assert.ok(agents.endsWith(`${END}\n`));
  assert.match(agents, /- Rules: `\.claude\/rules\/rfr\/`, from rfr-core 1\.0\.0\.\n/);
  assert.equal(read(w.project, 'docs', 'handoff.md'), HANDOFF);
  assert.match(result.out, /2 added/);
  assert.match(result.out, /from --plugins-json/);
  assert.match(result.out, /AGENTS\.md created/);
  assert.match(result.out, /Nothing was committed/);
  assert.match(result.out, /verification command/);
});

test('a second run changes nothing and says so', () => {
  const w = world({ plugins: { 'rfr-core': { 'CORE-1.md': 'one\n' }, 'rfr-web': { 'WEB-1.md': 'web\n' } } });
  w.run();
  const before = snapshot(w.project);
  const second = w.run();
  assert.equal(second.code, 0);
  assert.deepEqual(snapshot(w.project), before);
  assert.match(second.out, /1 unchanged/);
  assert.match(second.out, /AGENTS\.md: unchanged/);
  assert.match(second.out, /Nothing changed\./);
  assert.doesNotMatch(second.out, /Nothing was committed/);
});

test('two plugins, one without rules; names are sorted in the block; other names, disabled entries, and missing paths are ignored', () => {
  const w = world({ plugins: { 'rfr-web': { 'WEB-1.md': 'w\n' }, 'rfr-core': { 'C-1.md': 'c\n' }, 'rfr-bare': null, 'other-tool': { 'X.md': 'x\n' }, 'rfr-off': { 'O.md': 'o\n' } } });
  const list = JSON.parse(read(w.pluginsJson));
  for (const e of list) if (e.id.startsWith('rfr-off')) e.enabled = false;
  list.push(entry('rfr-gone', path.join(w.base, 'nowhere')));
  fs.writeFileSync(w.pluginsJson, JSON.stringify(list));
  const result = w.run();
  assert.equal(result.code, 0);
  assert.deepEqual(fs.readdirSync(rfr(w.project)).sort(), ['rfr-core', 'rfr-web', 'setup.json']);
  assert.match(read(w.project, 'AGENTS.md'), /from rfr-core 1\.0\.0, rfr-web 1\.0\.0\.\n/);
  assert.match(result.out, /rfr-bare 1\.0\.0 \(no rules\)/);
  assert.doesNotMatch(result.out, /other-tool|rfr-off|rfr-gone/);
});

test('with no rules anywhere the block says none installed yet', () => {
  const base = tmp('norules');
  const project = path.join(base, 'p');
  fs.mkdirSync(project);
  const selfRoot = fakePlugin(base, 'rfr-core', null);
  const result = runSetup({ project, pluginsJson: listFile(base, []), selfRoot });
  assert.equal(result.code, 0);
  assert.match(read(project, 'AGENTS.md'), /- Rules: none installed yet\.\n/);
  assert.match(result.out, /rfr-core 1\.0\.0 \(no rules\)/);
});

test('duplicates of one name resolve by projectPath, else the first, and the others are listed', () => {
  const base = tmp('dups');
  const project = path.join(base, 'project');
  fs.mkdirSync(project);
  const a = fakePlugin(base, 'a', { 'A.md': 'from a\n' }, '1.0.0');
  const b = fakePlugin(base, 'b', { 'A.md': 'from b\n' }, '2.0.0');
  fs.renameSync(path.join(base, 'a'), path.join(base, 'a1'));
  const named = (root) => { const m = path.join(root, '.claude-plugin', 'plugin.json'); fs.writeFileSync(m, JSON.stringify({ name: 'rfr-dup', ...JSON.parse(fs.readFileSync(m, 'utf8')) })); };
  const a1 = path.join(base, 'a1');
  void a; named(a1); named(b);
  const selfRoot = fakePlugin(base, 'rfr-core', null);
  const pick = list => { const r = runSetup({ project, pluginsJson: listFile(base, list), selfRoot, dryRun: true }); return r.out; };
  const first = pick([entry('rfr-dup', a1, { scope: 'user' }), entry('rfr-dup', b, { scope: 'project', projectPath: project })]);
  assert.match(first, /rfr-dup 2\.0\.0/);
  assert.match(first, /not used, same name already chosen: rfr-dup@rfr \(user\)/);
  const second = pick([entry('rfr-dup', a1), entry('rfr-dup', b, { projectPath: path.join(base, 'elsewhere') })]);
  assert.match(second, /rfr-dup 1\.0\.0/);
});

test('removed rules, uninstalled plugins, and stray files go; files elsewhere under .claude/rules stay', () => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c1\n', 'C-2.md': 'c2\n' }, 'rfr-web': { 'W-1.md': 'w\n' } } });
  w.run();
  fs.mkdirSync(path.join(rfr(w.project), 'stray-dir'));
  fs.writeFileSync(path.join(rfr(w.project), 'stray-dir', 'x.md'), 'x');
  fs.writeFileSync(path.join(rfr(w.project), 'stray.md'), 'x');
  fs.writeFileSync(path.join(w.project, '.claude', 'rules', 'mine.md'), 'mine');
  fs.writeFileSync(path.join(w.project, '.claude', 'settings.json'), '{}');
  fs.rmSync(path.join(w.roots['rfr-core'], 'rules', 'C-2.md'));
  fs.writeFileSync(w.pluginsJson, JSON.stringify([entry('rfr-core', w.roots['rfr-core'])]));
  const result = w.run();
  assert.equal(result.code, 0);
  assert.deepEqual(fs.readdirSync(rfr(w.project)).sort(), ['rfr-core', 'setup.json']);
  assert.deepEqual(fs.readdirSync(path.join(rfr(w.project), 'rfr-core')), ['C-1.md']);
  assert.equal(read(w.project, '.claude', 'rules', 'mine.md'), 'mine');
  assert.equal(read(w.project, '.claude', 'settings.json'), '{}');
  assert.match(result.out, /removed: C-2\.md/);
  assert.match(result.out, /removed: W-1\.md/);
  assert.match(result.out, /removed: stray\.md/);
  assert.deepEqual(Object.keys(JSON.parse(read(rfr(w.project), 'setup.json')).plugins), ['rfr-core']);
});

test('a hand-edited rule is overwritten and reported; a changed source is reported as updated', () => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'one\n', 'C-2.md': 'two\n', 'C-3.md': 'three\n' } } });
  w.run();
  fs.writeFileSync(path.join(rfr(w.project), 'rfr-core', 'C-1.md'), 'my edit\n');
  fs.writeFileSync(path.join(w.roots['rfr-core'], 'rules', 'C-2.md'), 'two, revised\n');
  const result = w.run();
  assert.equal(read(rfr(w.project), 'rfr-core', 'C-1.md'), 'one\n');
  assert.equal(read(rfr(w.project), 'rfr-core', 'C-2.md'), 'two, revised\n');
  assert.match(result.out, /edited by hand, overwritten: C-1\.md/);
  assert.match(result.out, /updated: C-2\.md/);
  assert.match(result.out, /1 updated, 1 edited by hand, 1 unchanged|1 updated.*1 edited by hand.*1 unchanged/);
  assert.doesNotMatch(result.out, /C-3\.md/);
});

const withAgents = (text, plugins = { 'rfr-core': { 'C-1.md': 'c\n' } }) => {
  const w = world({ plugins });
  fs.writeFileSync(path.join(w.project, 'AGENTS.md'), text, 'latin1');
  return w;
};
const block = (eol = '\n') => runBlock().split('\n').join(eol);
function runBlock() {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c\n' } } });
  w.run();
  return read(w.project, 'AGENTS.md');
}

test('AGENTS.md without markers gets the block appended, text preserved', () => {
  const original = '# My project\n\nRun `npm run verify`.\n';
  const w = withAgents(original);
  const result = w.run();
  assert.equal(read(w.project, 'AGENTS.md'), `${original}\n${block()}`);
  assert.match(result.out, /block added/);
  assert.doesNotMatch(result.out, /verification command/);
  const noNewline = withAgents('no newline');
  noNewline.run();
  assert.equal(read(noNewline.project, 'AGENTS.md'), `no newline\n\n${block()}`);
});

test('an existing block is replaced, and text before and after is kept byte for byte', () => {
  const stale = `${START}\nold text\n${END}`;
  const w = withAgents(`before\n\n${stale}\n\nafter  \n`);
  const result = w.run();
  assert.equal(read(w.project, 'AGENTS.md'), `before\n\n${block().trimEnd()}\n\nafter  \n`);
  assert.match(result.out, /block replaced/);
});

test('CRLF is preserved', () => {
  const w = withAgents(`before\r\n${START}\r\nold\r\n${END}\r\nafter\r\n`);
  w.run();
  assert.equal(read(w.project, 'AGENTS.md'), `before\r\n${block('\r\n').trimEnd()}\r\nafter\r\n`);
  const appended = withAgents('line\r\n');
  appended.run();
  const text = read(appended.project, 'AGENTS.md');
  assert.ok(text.startsWith('line\r\n\r\n'));
  assert.ok(!/[^\r]\n/.test(text));
});

test('malformed markers leave AGENTS.md alone and exit non-zero, after the other steps', () => {
  const cases = {
    'start without end': `a\n${START}\nb\n`,
    'end before start': `${END}\nb\n${START}\n`,
    'two pairs': `${START}\n${END}\n${START}\n${END}\n`,
    'end alone': `a\n${END}\n`,
  };
  for (const [label, text] of Object.entries(cases)) {
    const w = withAgents(text);
    const result = w.run();
    assert.equal(result.code, 1, label);
    assert.equal(read(w.project, 'AGENTS.md'), text, label);
    assert.match(result.out, /markers are malformed/, label);
    assert.ok(fs.existsSync(path.join(rfr(w.project), 'rfr-core', 'C-1.md')), label);
    assert.ok(fs.existsSync(path.join(w.project, 'docs', 'handoff.md')), label);
  }
});

test('an existing handoff file is never changed', () => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c\n' } } });
  fs.mkdirSync(path.join(w.project, 'docs'));
  fs.writeFileSync(path.join(w.project, 'docs', 'handoff.md'), 'mine, empty of headings');
  const result = w.run();
  assert.equal(read(w.project, 'docs', 'handoff.md'), 'mine, empty of headings');
  assert.match(result.out, /handoff\.md: already there/);
});

test('--dry-run writes nothing and says would', () => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c\n' } } });
  const result = w.run({ dryRun: true });
  assert.equal(result.code, 0);
  assert.deepEqual(fs.readdirSync(w.project), []);
  assert.match(result.out, /would add: C-1\.md/);
  assert.match(result.out, /AGENTS\.md would be created/);
  assert.match(result.out, /handoff\.md: would be created/);
  assert.doesNotMatch(result.out, /Nothing was committed/);
});

test('a symbolic link at .claude/rules/rfr is refused and nothing is written', t => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c\n' } } });
  const elsewhere = path.join(w.base, 'elsewhere');
  fs.mkdirSync(elsewhere);
  fs.mkdirSync(path.join(w.project, '.claude', 'rules'), { recursive: true });
  try {
    fs.symlinkSync(elsewhere, rfr(w.project), 'dir');
  } catch {
    t.skip('cannot create a symbolic link here');
    return;
  }
  const result = w.run();
  assert.equal(result.code, 1);
  assert.match(result.err, /symbolic link/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
  assert.ok(!fs.existsSync(path.join(w.project, 'AGENTS.md')));
  assert.ok(!fs.existsSync(path.join(w.project, 'docs')));
});

test('a symbolic link above the rfr folder is refused too', t => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c\n' } } });
  const elsewhere = path.join(w.base, 'elsewhere');
  fs.mkdirSync(elsewhere);
  try {
    fs.symlinkSync(elsewhere, path.join(w.project, '.claude'), 'dir');
  } catch {
    t.skip('cannot create a symbolic link here');
    return;
  }
  assert.equal(w.run().code, 1);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
});

test('when the plugin list is unavailable, this plugin is used alone and the report says so', () => {
  const base = tmp('fallback');
  const project = path.join(base, 'p');
  fs.mkdirSync(project);
  const selfRoot = fakePlugin(base, 'rfr-core', { 'C-1.md': 'c\n' });
  for (const cli of [() => { throw new Error('claude: not found'); }, () => 'not json', () => '{"a":1}']) {
    const result = runSetup({ project, cli, selfRoot, dryRun: true });
    assert.equal(result.code, 0);
    assert.match(result.out, /list unavailable/);
    assert.match(result.out, /only rfr-core's rules were written/);
    assert.match(result.out, /rfr-core 1\.0\.0/);
  }
});

test('the list from the CLI is used when no file is given', () => {
  const w = world({ plugins: { 'rfr-core': { 'C-1.md': 'c\n' }, 'rfr-web': { 'W-1.md': 'w\n' } } });
  const list = JSON.stringify(JSON.parse(read(w.pluginsJson)));
  const result = runSetup({ project: w.project, cli: () => list, selfRoot: w.selfRoot, dryRun: true });
  assert.match(result.out, /from `claude plugin list`/);
  assert.match(result.out, /rfr-web/);
});

test('the real plugin on its own writes exactly its five rule files and no evidence file', () => {
  const base = tmp('real');
  const project = path.join(base, 'p');
  fs.mkdirSync(project);
  const result = runSetup({ project, pluginsJson: listFile(base, []) });
  assert.equal(result.code, 0);
  const files = fs.readdirSync(path.join(rfr(project), 'rfr-core')).sort();
  assert.equal(files.length, 5);
  assert.ok(files.every((f, i) => f.startsWith(`CORE-00${i + 1}-`) && f.endsWith('.md') && !f.endsWith('.evidence.md')));
  for (const f of files) assert.equal(read(rfr(project), 'rfr-core', f), read(PLUGIN, 'rules', f));
});

test('the script runs from the command line and reports', () => {
  const base = tmp('cli');
  const project = path.join(base, 'p');
  fs.mkdirSync(project);
  const file = listFile(base, []);
  const run = spawnSync(process.execPath, [SCRIPT, '--project', project, '--plugins-json', file, '--dry-run'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /dry run/);
  assert.deepEqual(fs.readdirSync(project), []);
  const bad = spawnSync(process.execPath, [SCRIPT, '--nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
});

test('updateAgents leaves a file alone when the block is already right', () => {
  const plugins = [{ name: 'rfr-core', version: '1.0.0', rules: 1 }];
  const first = updateAgents(null, plugins);
  assert.equal(first.result, 'created');
  assert.equal(updateAgents(first.text, plugins).result, 'unchanged');
});
