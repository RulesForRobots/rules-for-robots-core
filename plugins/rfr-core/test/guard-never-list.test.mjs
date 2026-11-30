// The never-list actions the guards refuse outside the project: pushing to the default branch,
// deleting on the remote, changing branch protection, skipping hooks, reading secrets, and MCP tools
// that change another service. Pushes to other branches, tags, and releases go ahead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decideCommand, namedAsk } from '../scripts/guard-commands.mjs';
import { mcpNever } from '../scripts/guard-mcp-tools.mjs';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));

function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
}

// A repository on a feature branch, with main as its default branch and a tag v1.0.0.
function repo({ branch = 'feature' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-never-list-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'tag', 'v1.0.0');
  if (branch !== 'main') git(dir, 'switch', '-q', '-c', branch);
  return dir;
}

test('unattended#AC-2: pushes to the default branch and remote deletes are refused; other pushes and releases are not', () => {
  const dir = repo();
  for (const command of ['git push origin main', 'git push origin HEAD:main', 'git push origin --all', 'git push origin --delete old', 'git push origin :old', 'gh repo delete acme/app --yes', 'gh release delete v1.0.0', 'git -C . push origin main']) {
    assert.equal(decideCommand(command, { cwd: dir })?.decision, 'ask', command);
  }
  for (const command of ['git push -u origin feature', 'git push origin feature:feature', 'git push origin --tags', 'git push origin v1.0.0', 'gh release create v1.0.1', 'npx vercel deploy', 'git status', 'gh pr create --fill']) {
    assert.equal(namedAsk(command, dir), null, command);
    assert.equal(decideCommand(command, { cwd: dir }), null, command);
  }
  // A bare push is refused only on the default branch.
  assert.equal(namedAsk('git push', dir), null);
  assert.ok(namedAsk('git push', repo({ branch: 'main' })));
});

test('unattended#AC-2: a tag or a glob pushed to the default branch is refused, and pushing the tag itself is not', () => {
  const dir = repo();
  git(dir, 'tag', 't');
  for (const command of ['git push origin t:main', 'git push origin t:refs/heads/main', 'git push origin v1.0.0:main', 'git push --branches origin', 'git push origin "refs/heads/*:refs/heads/*"']) {
    assert.equal(decideCommand(command, { cwd: dir })?.decision, 'ask', command);
  }
  for (const command of ['git push origin t', 'git push origin refs/tags/t:refs/tags/t']) {
    assert.equal(decideCommand(command, { cwd: dir }), null, command);
  }
});

test('github-gate#AC-9: bypassing or changing branch protection is refused; an ordinary merge or read is not', () => {
  const dir = repo();
  for (const command of ['gh pr merge 5 --admin --squash', 'gh api -X DELETE repos/o/r/branches/main/protection/enforce_admins', 'gh api --method PUT repos/o/r/branches/main/protection --input p.json', 'gh api repos/o/r/rulesets -f name=x', 'gh release upload v1.0.0 a.zip --clobber']) {
    assert.equal(decideCommand(command, { cwd: dir })?.decision, 'ask', command);
  }
  for (const command of ['gh pr merge 5 --squash', 'gh api repos/o/r/branches/main/protection', 'gh release upload v1.0.0 a.zip']) {
    assert.equal(decideCommand(command, { cwd: dir }), null, command);
  }
});

test('unattended#AC-2: MCP tools that change another service, and GitHub tools that delete, change settings or access, or publish, are refused', () => {
  for (const tool of ['mcp__github__delete_file', 'mcp__github__delete_branch', 'mcp__github__create_release', 'mcp__github__update_repository_settings', 'mcp__github__update_branch_protection', 'mcp__github__create_or_update_secret', 'mcp__github__add_collaborator', 'mcp__github__create_repository', 'mcp__claude_ai_Gmail__create_draft', 'mcp__supabase__execute_sql', 'mcp__netlify__deploy_site']) {
    assert.match(mcpNever({ tool_name: tool }) ?? '', /^rfr-core \(never list\)/, tool);
  }
  for (const tool of ['mcp__github__create_pull_request', 'mcp__github__push_files', 'mcp__github__add_issue_comment', 'mcp__plugin_github_github__create_branch', 'mcp__github__list_releases', 'mcp__github__get_tag', 'mcp__Vercel__create_deployment', 'mcp__supabase__list_tables', 'Bash', 'Read']) {
    assert.equal(mcpNever({ tool_name: tool }), null, tool);
  }
  const hooks = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'hooks', 'hooks.json'), 'utf8')).hooks.PreToolUse;
  const entry = hooks.find(h => h.hooks.some(x => x.command.includes('guard-mcp-tools.mjs')));
  for (const tool of ['mcp__github__delete_file', 'mcp__supabase__execute_sql']) assert.match(tool, new RegExp(`^(?:${entry.matcher})$`), tool);
  const run = spawnSync(process.execPath, [path.join(PLUGIN, 'scripts', 'guard-mcp-tools.mjs')], { input: JSON.stringify({ tool_name: 'mcp__github__delete_file' }), encoding: 'utf8', env: { ...process.env, RFR_GUARD_LOG: '0' } });
  assert.equal(JSON.parse(run.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('unattended#AC-2: pushing tags from the default branch is not a push to it; --follow-tags is', () => {
  const dir = repo({ branch: 'main' });
  for (const command of ['git push origin --tags', 'git push --tags']) assert.equal(decideCommand(command, { cwd: dir }), null, command);
  assert.equal(decideCommand('git push --follow-tags origin', { cwd: dir })?.decision, 'ask');
});

test('unattended#AC-2: skipping hooks, reading secrets, and deleting or changing on the remote are refused by every route', () => {
  const dir = repo();
  for (const command of ['git commit -n -m x', 'git commit -nm x', 'git -c core.hooksPath=/dev/null commit -m x', 'git config core.hooksPath /dev/null', 'HUSKY=0 git commit -m x', 'SKIP=lint git commit -m x',
    'cat .env', 'cat .env.local', 'type .env', 'Get-Content .env.production', 'grep KEY .env', 'cat secrets/server.pem', 'printenv', 'env', 'printenv GH_TOKEN', 'echo $GH_TOKEN', 'echo "$OPENAI_API_KEY"', 'Get-ChildItem env:', 'gci env:GH_TOKEN',
    'gh api -X DELETE repos/o/r', 'gh api --method DELETE repos/o/r/releases/1', 'gh api -X PATCH repos/o/r/git/refs/heads/main -F force=true -f sha=abc']) {
    assert.equal(decideCommand(command, { cwd: dir })?.decision, 'ask', command);
  }
  for (const command of ['git commit -m "fix -n handling"', 'git config --get core.hooksPath', 'git merge -n feature', 'cat .env.example', 'cat README.md', 'env NODE_ENV=test node x.js', 'env | grep -iE "^(PXR|USD)"', 'printenv PATH', 'echo $HOME', 'Get-ChildItem env:QUIET* | Format-Table',
    'gh api repos/o/r/pulls', 'gh api -X POST repos/o/r/git/refs -f ref=refs/heads/x -f sha=abc', 'vercel redeploy https://x --target preview', 'vercel --prod=false']) {
    assert.equal(decideCommand(command, { cwd: dir }), null, command);
  }
});

test('unattended#AC-2: force-deleting a local branch is allowed with the command that restores it; one the guard cannot resolve is refused', () => {
  const dir = repo();
  git(dir, 'branch', 'old');
  const sha = spawnSync('git', ['rev-parse', 'old'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
  const d = decideCommand('git branch -D old', { cwd: dir });
  assert.equal(d?.decision, 'inform');
  assert.match(d.reason, new RegExp(`git branch old ${sha}`));
  assert.equal(decideCommand('git branch -d --force old', { cwd: dir })?.decision, 'inform');
  assert.equal(decideCommand('git branch -D gone', { cwd: dir })?.decision, 'ask');
  assert.equal(decideCommand('git branch -d old', { cwd: dir }), null);
});

test('unattended#AC-2: the branch-delete allowance is only for the plain form; wrapped, bundled, or other-repository deletes are refused', () => {
  const dir = repo();
  git(dir, 'branch', 'old');
  for (const command of ['command git branch -D old', 'env git branch -D old', 'GIT_TRACE=0 git branch -D old', "bash -c 'git branch -D old'", 'git.exe branch -D old', 'git branch -df old', 'git branch -fd old', 'git branch --del --force old', 'git branch --delete --forc old', 'git -C ../x branch -D old', 'git switch old && git commit -am wip && git switch feature && git branch -D old']) {
    assert.equal(decideCommand(command, { cwd: dir })?.decision, 'ask', command);
  }
});

test('unattended#AC-2: the never list is refused through wrappers, Windows names, global flags, and API variants', () => {
  const dir = repo();
  for (const command of ['env | cat', 'env | grep -i token', 'printenv | grep TOKEN', 'env | head -0; env', 'gh auth token', '$env:GH_TOKEN', 'Get-Item env:GH_TOKEN', '[Environment]::GetEnvironmentVariables()', 'set', 'export -p', 'declare -x', 'env -0',
    'Get-Content .\\.env', 'Get-Content -Path .\\.env.local', 'cat < .env', 'echo "$(cat .env)"', "bash -c 'cat .env'", 'cat .envrc', 'cat ~/.aws/credentials', 'echo $DATABASE_URL',
    "bash -c 'gh api -X DELETE repos/o/r'", "bash -c 'git commit -n -m x'", 'gh api -X=DELETE repos/o/r', 'gh api -X GET -X DELETE repos/o/r', "gh api graphql -f query='mutation { deleteRef(input:{refId:\"x\"}) { clientMutationId } }'", 'gh.exe api -X DELETE repos/o/r',
    'git commit --no-veri -m x', 'git --config-env=core.hooksPath=HP commit -m x', 'git config --unset core.hooksPath', 'export HUSKY=0; git commit -m x', '$env:HUSKY=0; git commit -m x', 'git.exe commit -n -m x']) {
    assert.equal(decideCommand(command, { cwd: dir })?.decision, 'ask', command);
  }
  fs.mkdirSync(path.join(dir, '.githooks'));
  for (const command of ['source .env && npm run dev', 'set -a; . .env; set +a; npx drizzle-kit migrate', 'git commit -uno -m x', 'git commit -m"cleanup"', 'git commit -am"done"', 'git config core.hooksPath .githooks', 'git config get core.hooksPath',
    'cat .env.local.example', 'cat certs/fullchain.pem', 'grep -q DATABASE_URL .env', "sed -i 's/^PORT=.*/PORT=4000/' .env", 'SKIP=1 npm test', "Get-ChildItem env: | Where-Object Name -like 'PXR*'", "$env:TRIPO_API_KEY = [Environment]::GetEnvironmentVariable('TRIPO_API_KEY','User')",
    "cat > /tmp/x.mjs <<'EOF'\nenv\nEOF", 'gh auth status', 'vercel env ls', 'npx vercel deploy']) {
    assert.equal(decideCommand(command, { cwd: dir }), null, command);
  }
});
