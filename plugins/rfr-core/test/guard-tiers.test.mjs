// Guard tiers for guard-commands: what an ask reason says, and rm -rf of clean tracked files. Each
// test title cites the criterion it covers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decideCommand } from '../scripts/guard-commands.mjs';

const corpus = JSON.parse(fs.readFileSync(new URL('./fixtures/guard-corpus.json', import.meta.url), 'utf8')).cases;
const HOOK = fileURLToPath(new URL('../scripts/guard-commands.mjs', import.meta.url));

function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

// A repository on a feature branch, with a tracked test, a tracked build/ folder, and an ignored dist/.
function repo(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-15b-'));
  const write = files => {
    for (const [f, s] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), s);
    }
  };
  write({
    '.gitignore': 'dist/\n',
    'src/a.js': 'export const a = 1;\n',
    'build/make.mjs': 'console.log("build");\n',
    'build/lib/util.mjs': 'export const u = 1;\n',
    'tests/a.test.ts': "import { test, expect } from 'vitest';\n\ntest('a', () => {\n  expect(1 + 1).toBe(2);\n});\n",
    ...extra,
  });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'feature');
  write({ 'dist/app.js': 'built\n' });
  return { dir, write };
}

// An ask reason: "<source>: <action>. <why>. If not approved: <instead>."
const ASK_SHAPE = /^rfr-[\w-]+ \([^)]+\): (?<action>.+)\. (?<why>[^.]+)\. If not approved: (?<instead>.+)\.$/s;

test('guard-tiers#AC-3: tier-4 corpus cases ask, and each ask reason names the action, why it cannot be undone, and what to do if not approved', () => {
  const reasons = [];
  for (const c of corpus.filter(x => x.tier === 4 && !x.pending && x.guard === 'commands')) {
    const decision = decideCommand(c.command, { cwd: repo().dir });
    assert.equal(decision?.decision, 'ask', c.id);
    reasons.push([c.id, decision.reason]);
  }
  assert.ok(reasons.length >= 10, `checked ${reasons.length} asks`);
  for (const [id, reason] of reasons) {
    const m = reason.match(ASK_SHAPE);
    assert.ok(m, `${id}: ${reason}`);
    for (const part of ['action', 'why', 'instead']) assert.ok(m.groups[part].trim().length > 10, `${id}: ${part}`);
  }
});

test('guard-tiers#AC-12: rm -rf of clean tracked files is allowed with the command that restores them; a modified file still stops it', () => {
  const r = repo();
  const allowed = decideCommand('rm -rf build', { cwd: r.dir });
  assert.equal(allowed.decision, 'inform');
  assert.match(allowed.reason, /git checkout -- build/);
  assert.equal(decideCommand('rm -rf build/lib dist', { cwd: r.dir }).decision, 'inform');

  // The hook prints context only, with no permission decision.
  const hook = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ cwd: r.dir, tool_name: 'Bash', tool_input: { command: 'rm -rf build' } }), encoding: 'utf8', env: { ...process.env, RFR_GUARD_LOG: '0' } });
  const out = JSON.parse(hook.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, undefined);
  assert.match(out.additionalContext, /git checkout -- build/);

  // A modified file or an untracked file inside: git cannot bring it back, so the guard takes a snapshot.
  r.write({ 'build/make.mjs': 'changed\n' });
  assert.match(decideCommand('rm -rf build', { cwd: r.dir }).reason, /took a snapshot/);
  const u = repo();
  u.write({ 'build/notes.txt': 'mine\n' });
  assert.match(decideCommand('rm -rf build', { cwd: u.dir }).reason, /took a snapshot/);
});
