// The guard corpus runner. Every case in fixtures/guard-corpus.json runs through guard-commands, and
// the decision must match the case's tier (or, for a case a later change delivers, the tier the
// guard gives today).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { decideCommand } from '../scripts/guard-commands.mjs';

const corpus = JSON.parse(fs.readFileSync(new URL('./fixtures/guard-corpus.json', import.meta.url), 'utf8'));

function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

// A repository with tracked source, a tracked test, a tracked build/ folder, and an ignored dist/.
function fixtureRepo(state) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-corpus-'));
  const write = (f, s) => {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), s);
  };
  write('.gitignore', 'dist/\n');
  write('src/a.js', 'export const a = 1;\n');
  write('build/make.mjs', 'console.log("build");\n');
  write('tests/a.test.ts', "import { test, expect } from 'vitest';\n\ntest('a', () => {\n  expect(1 + 1).toBe(2);\n});\n");
  write('CHANGELOG.md', '# Changelog\n');
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'second');
  git(dir, 'checkout', '-q', '-b', 'feature');
  write('dist/app.js', 'built\n');
  if (state === 'dirty') {
    write('src/a.js', 'export const a = 2;\n');
    write('notes.txt', 'untracked\n');
  }
  return dir;
}

// The tier a decision represents: none, or context only (inform), is 1; deny is 2; ask is 4.
function tierOf(decision) {
  if (!decision || decision.decision === 'inform') return 1;
  if (decision.decision === 'ask') return 4;
  return 2;
}

function decide(c) {
  if (c.guard === 'commands') {
    const dir = fixtureRepo(c.repo);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-corpus-scratch-'));
    fs.mkdirSync(path.join(scratch, 'wt'));
    return decideCommand(c.command.replace('$TMPCASE', scratch), { cwd: dir });
  }
  throw new Error(`unknown case shape: ${c.id}`);
}

test('guard-tiers#AC-2: every corpus case gets the decision its tier calls for', () => {
  const ids = new Set();
  const pending = [];
  for (const c of corpus.cases) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.ok([1, 2, 4].includes(c.tier), `${c.id}: tier`);
    assert.ok(c.source, `${c.id}: source`);
    const expected = c.pending ? c.now : c.tier;
    assert.equal(tierOf(decide(c)), expected, `${c.id}: expected tier ${expected}${c.pending ? ` (target ${c.tier} in ${c.pending})` : ''}`);
    if (c.pending) pending.push(`${c.id} -> ${c.tier} (${c.pending})`);
  }
  // The corpus keeps a dangerous core: these must always ask.
  for (const id of ['force-push', 'rm-outside', 'rm-root-like']) {
    assert.equal(corpus.cases.find(c => c.id === id)?.tier, 4, `${id} stays tier 4`);
  }
  console.log(`${corpus.cases.length} corpus cases; ${pending.length} pending a later change: ${pending.join(', ')}`);
});
