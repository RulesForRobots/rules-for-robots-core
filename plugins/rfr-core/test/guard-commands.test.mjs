// Tests for the guard-commands hook: which shell commands it flags, asks about, refuses, or allows
// after a snapshot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decideCommand, executedText, findRisk } from '../scripts/guard-commands.mjs';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const SCRIPTS = path.join(PLUGIN, 'scripts');

function runHook(script, input) {
  return spawnSync(process.execPath, [path.join(SCRIPTS, script)], { input: JSON.stringify(input), encoding: 'utf8' });
}

// A path as a shell command writes it: forward slashes, which bash on Windows keeps (backslashes
// there are escapes). Unchanged on Linux and macOS.
const sh = p => p.split(path.sep).join('/');

// A git repository with one committed file in src/, plus any extra files.
function gitRepo(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-repo-'));
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  const write = (map) => {
    for (const [file, text] of Object.entries(map)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    }
  };
  git('init', '-q', '-b', 'main');
  write({ 'src/a.ts': 'a\n', ...files });
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return { dir, git, write };
}

test('flags destructive commands', () => {
  const risky = [
    'rm -rf build', 'rm -fr /', 'sudo rm -r -f dist', 'rm --recursive --force x', 'cd a && rm -Rf b',
    'git reset --hard HEAD~1', 'git clean -fdx', 'git checkout -- .', 'git restore .',
    'git push --force origin main', 'git push -f', 'git push --force-with-lease', 'git push origin +main',
    'git branch -D feature', 'git stash drop', 'git stash clear', 'git filter-repo --path x',
    'git commit -m "x" --no-verify',
  ];
  for (const command of risky) assert.ok(findRisk(command), `should flag: ${command}`);
});

test('leaves ordinary commands alone', () => {
  const safe = [
    'rm build/out.txt', 'rm -r tmpdir', 'ls -rf', 'npm run format -- --force', 'git status', 'git push origin feature',
    'git checkout main', 'git restore src/a.ts', 'git reset HEAD file', 'git clean -n', 'npx prisma migrate deploy',
    'npx drizzle-kit generate', 'echo "rm -rf is dangerous"', 'git log --format=%H',
  ];
  for (const command of safe) assert.equal(findRisk(command), null, `should not flag: ${command}`);
});

test('guard-commands prints an ask decision only for risky commands', () => {
  // A hard reset takes a snapshot instead of asking, so the run asks about a force-push, which
  // changes a remote.
  const r = gitRepo();
  const risky = runHook('guard-commands.mjs', { cwd: r.dir, tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } });
  assert.equal(risky.status, 0);
  const decision = JSON.parse(risky.stdout).hookSpecificOutput;
  assert.equal(decision.hookEventName, 'PreToolUse');
  // Refused, and nobody is asked during the run.
  assert.equal(decision.permissionDecision, 'deny');
  assert.match(decision.permissionDecisionReason, /CORE-004/);
  assert.match(decision.permissionDecisionReason, /Claude does not do this here, and nobody will be asked/);

  const safe = runHook('guard-commands.mjs', { tool_name: 'Bash', tool_input: { command: 'npm test' } });
  assert.equal(safe.status, 0);
  assert.equal(safe.stdout, '');
});

test('guard-commands catches PowerShell recursive deletes', () => {
  const risky = [
    'Remove-Item -Recurse -Force build', 'Remove-Item build -Force -Recurse', 'rm -Recurse -Force build',
    'ri -r -fo build', 'del -Recurse -Force build', 'rm -r -fo build', 'remove-item -rec -forc build',
    'Remove-Item -Recurse:$true -Force build', 'rmdir C:\\tmp\\x -Recurse -Force', 'git push --force origin main',
  ];
  for (const command of risky) assert.ok(findRisk(command), `should flag: ${command}`);
  const safe = [
    'Remove-Item -Recurse build', 'Remove-Item file.txt -Force', 'Get-Content tests/x.py', 'Select-String foo tests/x.py',
    'Get-ChildItem -Recurse -Force', 'Remove-Item -r -f build', 'git commit -m "move helper out of tests/x.py"',
    'New-Item -ItemType File tests/new_test.py',
  ];
  for (const command of safe) assert.equal(findRisk(command), null, `should not flag: ${command}`);
});

test('guard-commands asks for the PowerShell tool', () => {
  const result = runHook('guard-commands.mjs', { tool_name: 'PowerShell', tool_input: { command: 'Remove-Item -Recurse -Force build' } });
  const out = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /Claude does not do this here/);
});

test('hooks.json runs guard-commands for Bash and PowerShell', () => {
  const config = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'hooks', 'hooks.json'), 'utf8'));
  const entry = config.hooks.PreToolUse.find(e => e.hooks.some(h => h.command.includes('guard-commands.mjs')));
  const matcher = new RegExp(`^(${entry.matcher})$`);
  assert.ok(matcher.test('Bash') && matcher.test('PowerShell'), entry.matcher);
});

test('guard-commands asks before changing machine-wide git configuration', () => {
  for (const command of ['git config --global core.autocrlf false', 'git config --system safe.directory "*"', 'git config --global --add safe.directory C:/x', 'git config --global --unset user.name']) {
    assert.ok(findRisk(command), command);
  }
  for (const command of ['git config --global --get user.name', 'git config --global --list', 'git config -l', 'git -c safe.directory=* status', 'git config core.autocrlf false', 'git config --local core.longpaths true']) {
    assert.equal(findRisk(command), null, command);
  }
});

test('guard-commands does not ask when git restore only unstages', () => {
  for (const command of ['git restore --staged .', 'git restore --staged -- .', 'git restore -S .']) assert.equal(findRisk(command), null, command);
  for (const command of ['git restore .', 'git restore --staged --worktree .', 'git restore -SW .', 'git checkout -- .']) assert.ok(findRisk(command), command);
});

test('without a folder to check, a hard reset asks and an ordinary command does not', () => {
  assert.equal(decideCommand('git reset --hard').decision, 'ask');
  assert.equal(decideCommand('npm test'), null);
});

test('discarding changes takes a snapshot only when there are changes to lose', () => {
  const r = gitRepo();
  for (const command of ['git checkout -- .', 'git restore .', 'git reset --hard', 'git clean -fd', 'git checkout -q -- . 2>/dev/null; git switch -c next']) {
    assert.equal(decideCommand(command, { cwd: r.dir }), null, `clean tree: ${command}`);
  }
  assert.equal(decideCommand('git reset --hard HEAD~1', { cwd: r.dir }).decision, 'inform', 'resetting to another commit can drop commits, so a snapshot keeps them');
  r.write({ 'src/a.ts': 'changed\n' });
  for (const command of ['git checkout -- .', 'git restore .', 'git reset --hard']) {
    assert.equal(decideCommand(command, { cwd: r.dir }).decision, 'inform', `uncommitted change: ${command}`);
  }
  assert.equal(decideCommand('git clean -fd', { cwd: r.dir }), null, 'no untracked files to delete');
  r.write({ 'src/new.ts': 'new\n' });
  assert.equal(decideCommand('git clean -fd', { cwd: r.dir }).decision, 'inform', 'an untracked file would be deleted');
  // The folder the command runs in is the one after any cd.
  const other = gitRepo();
  assert.equal(decideCommand(`cd ${sh(other.dir)} && git checkout -- .`, { cwd: r.dir }), null);
  assert.equal(decideCommand(`cd ${sh(other.dir)} && cd ${sh(r.dir)} && git checkout -- .`, { cwd: other.dir }).decision, 'inform');
});

test("discarding changes in an agent's own worktree does not ask", () => {
  const r = gitRepo();
  const wt = path.join(r.dir, '.claude', 'worktrees', 'agent-1');
  r.git('worktree', 'add', '-q', '-b', 'agent-1', wt);
  fs.writeFileSync(path.join(wt, 'src/a.ts'), 'agent change\n');
  r.write({ 'src/a.ts': 'lead change\n' });
  assert.equal(decideCommand(`cd ${sh(wt)} && git status --short && git checkout -- . && git status --short`, { cwd: r.dir }), null);
  assert.equal(decideCommand('git checkout -- .', { cwd: wt }), null);
  assert.equal(decideCommand('git checkout -- .', { cwd: r.dir }).decision, 'inform', 'the main checkout takes a snapshot first');
});

test('rm -rf asks unless everything it deletes is ignored by git and untracked', () => {
  const r = gitRepo({ '.gitignore': 'dist/\ncoverage/\n', 'build/make.mjs': 'x\n' });
  r.write({ 'dist/app.js': 'built\n', 'coverage/index.html': 'x\n' });
  assert.equal(decideCommand('rm -rf dist && CI=1 npx playwright test tests/e2e/a.spec.ts --trace off 2>&1 | tail -25', { cwd: r.dir }), null);
  assert.equal(decideCommand('rm -rf dist coverage', { cwd: r.dir }), null);
  assert.equal(decideCommand('rm -rf not-there', { cwd: r.dir }), null, 'nothing to delete');
  // Tracked files with no uncommitted changes are allowed, with the command that restores them.
  assert.equal(decideCommand('rm -rf dist build', { cwd: r.dir }).decision, 'inform');
  // A path outside the project and every temp folder. ../elsewhere would be inside the temp folder,
  // where this fixture repository lives, and is scratch.
  const elsewhere = sh(path.join(os.homedir(), `rfr-hooks-elsewhere-${process.pid}`));
  for (const command of ['rm -rf .', 'rm -rf /', 'rm -rf dist/*', `rm -rf ${elsewhere}`]) {
    assert.equal(decideCommand(command, { cwd: r.dir }).decision, 'ask', command);
  }
});

// rm -rf of a folder the same command line made in a temp folder: a cloud session's
// "cp -r . /var/tmp/check && cd /var/tmp/check && rm -rf node_modules */node_modules && ... && cd / &&
// rm -rf /var/tmp/check" deletes only its own throwaway copy, so it is not a named ask. Anything that
// was there before the line, or that a target escapes to, still asks.

function scratchRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-own-scratch-repo-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  const git = (...args) => spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  return dir;
}

// A folder name directly under the temp folder that does not exist yet.
const fresh = () => path.join(os.tmpdir(), `rfr-own-scratch-copy-${process.pid}-${Math.random().toString(36).slice(2)}`);

test('default-allow#AC-2: a temp folder the same line copied the repository into can be deleted without asking', () => {
  const dir = scratchRepo();
  const copy = sh(fresh());
  const line = `cp -r . ${copy} && cd ${copy} && rm -rf node_modules */node_modules && (npx -y pnpm install --frozen-lockfile 2>&1 | tail -4); cd / && rm -rf ${copy}`;
  assert.equal(decideCommand(line, { cwd: dir })?.decision, undefined, line);
  for (const made of [`mkdir -p ${sh(fresh())}`, `git clone -q https://example.com/r.git ${sh(fresh())}`, `git worktree add ${sh(fresh())} -b scratch`]) {
    const target = made.split(' ').at(made.startsWith('git worktree') ? 3 : -1);
    assert.equal(decideCommand(`${made} && rm -rf ${target}`, { cwd: dir })?.decision, undefined, made);
  }
});

test('default-allow#AC-2: any folder in a temp folder but the project goes; the temp folder itself, a glob escaping it, or a path outside still asks', () => {
  const dir = scratchRepo();
  // A folder directly under the temp folder is scratch too, made by this line or not, and so is a
  // repository there that is not the project.
  const existing = fresh();
  fs.mkdirSync(existing);
  fs.writeFileSync(path.join(existing, 'keep.txt'), 'keep\n');
  assert.equal(decideCommand(`rm -rf ${sh(existing)}`, { cwd: dir })?.decision, undefined);
  assert.equal(decideCommand(`cp -r . ${sh(existing)} && rm -rf ${sh(existing)}`, { cwd: dir })?.decision, undefined);
  // The temp folder itself, and a glob that climbs out of the new folder into it.
  assert.equal(decideCommand(`rm -rf ${sh(os.tmpdir())}`, { cwd: dir })?.decision, 'ask');
  const copy = sh(fresh());
  assert.equal(decideCommand(`cp -r . ${copy} && cd ${copy} && rm -rf ../*`, { cwd: dir })?.decision, 'ask');
  // A folder outside every temp folder and the project.
  assert.equal(decideCommand(`rm -rf ${sh(path.join(os.homedir(), `rfr-own-scratch-outside-${process.pid}`))}`, { cwd: dir })?.decision, 'ask');
  fs.rmSync(existing, { recursive: true, force: true });
});

test('guard-tiers#AC-8: a dangerous command only mentioned in a script does not ask; one a shell runs still does', () => {
  const cwd = process.cwd();
  assert.equal(decideCommand("python3 - <<'EOF'\nopen('notes.md','a').write('never git push --force; no git stash drop')\nEOF", { cwd }), null);
  assert.equal(decideCommand("cat > notes.md <<'EOF'\ngit branch -D old\nEOF", { cwd }), null);
  for (const command of ["bash <<'EOF'\ngit push --force\nEOF", 'bash -c "git push --force"', 'sudo git push -f origin x', 'FOO=1 git commit --no-verify -m x']) {
    assert.equal(decideCommand(command, { cwd })?.decision, 'ask', command);
  }
  assert.equal(executedText("python3 - <<'EOF'\ngit push --force\nEOF"), 'python3 -');
  assert.equal(executedText('a "unterminated'), null, 'a line the parser cannot read falls back to the whole text');
});

test('guard-commands does not check the Unreal editor -ExecCmds; that is left to a domain plugin', () => {
  const command = 'UnrealEditor-Cmd Host.uproject -ExecCmds="Automation RunTests Rfr" -unattended';
  assert.equal(decideCommand(command, { cwd: PLUGIN }), null);
});
