// Guard calibration: false positives found while building with the guards, and the guard decision
// log. Each case here was a real prompt or refusal that protected nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decideCommand } from '../scripts/guard-commands.mjs';

// A git repository to run commands in: the plugin's own folder.
const REPO = fileURLToPath(new URL('..', import.meta.url));
const HOOK = path.join(REPO, 'scripts', 'guard-commands.mjs');
// The scratch folder as a shell command writes it: forward slashes, which bash on Windows keeps
// (backslashes there are escapes). Unchanged on Linux and macOS.
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-calib-')).split(path.sep).join('/');
const sh = p => p.split(path.sep).join('/');

test('rm -rf of a folder inside the temp directory does not ask, including through a variable set in the same command', () => {
  const dir = scratch();
  fs.mkdirSync(path.join(dir, 'wt'));
  for (const command of [
    `rm -rf ${dir}/wt`,
    `R=${dir}; rm -rf $R/wt; mkdir -p $R/wt`,
    `R=${dir} && rm -rf "\${R}/wt"`,
  ]) assert.equal(decideCommand(command, { cwd: REPO }), null, command);
});

test('rm -rf inside a git repository under the temp directory still gets the git checks', () => {
  const dir = scratch();
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'x\n');
  spawnSync('git', ['add', '.'], { cwd: dir });
  // The staged files are in no commit, so the guard takes a snapshot first.
  const decision = decideCommand(`rm -rf ${dir}/src`, { cwd: dir });
  assert.equal(decision?.decision, 'inform');
  assert.match(decision.reason, /took a snapshot/);
});

test('rm -rf still asks for the temp directory itself, an escape from it, an unknown variable, or a path outside it', () => {
  const dir = scratch();
  for (const command of [
    `rm -rf ${sh(os.tmpdir())}`,
    `rm -rf ${dir}/../..`,
    // A folder directly under the temp folder does not ask; see guard-commands.test.mjs.
    'rm -rf $SOMEWHERE/wt',
    `R=$(pwd); rm -rf $R/wt`,
    `rm -rf ${sh(os.homedir())}/project`,
    'rm -rf /',
  ]) assert.match(decideCommand(command, { cwd: REPO })?.reason ?? '', /recursive forced delete/, command);
});

test('each refusal of a never-list action is written to the decision log, without the command or file contents', () => {
  const data = scratch();
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ session_id: 's1', tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git push --force origin main' } }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: data },
  });
  assert.match(r.stdout, /"permissionDecision":"deny"/);
  const lines = fs.readFileSync(path.join(data, 'guard-decisions.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.deepEqual(Object.keys(lines[0]).sort(), ['decision', 'hook', 'reason', 'session', 'time', 'tool']);
  assert.deepEqual([lines[0].hook, lines[0].tool, lines[0].decision, lines[0].session], ['guard-commands', 'Bash', 'never', 's1']);
  assert.doesNotMatch(JSON.stringify(lines[0]), /origin main/);

  // RFR_GUARD_LOG=0 turns it off.
  const off = scratch();
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: 'Bash', cwd: REPO, tool_input: { command: 'git push --force origin main' } }),
    env: { ...process.env, CLAUDE_PLUGIN_DATA: off, RFR_GUARD_LOG: '0' },
  });
  assert.equal(fs.existsSync(path.join(off, 'guard-decisions.jsonl')), false);
});
