// Lints the rule files in ../rules and the evidence file beside each: the five rules this plugin
// carries, their front matter, the body limits, and the evidence headings and references. It also
// ties CORE-004 to the guards: every item on its list has a command or tool call the real guard code
// refuses, and the list and this file must agree.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decideCommand } from '../scripts/guard-commands.mjs';
import { mcpNever } from '../scripts/guard-mcp-tools.mjs';
import { toolApprovesPr } from '../scripts/pr-approval.mjs';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const RULES = path.join(PLUGIN, 'rules');

const IDS = ['CORE-001', 'CORE-002', 'CORE-003', 'CORE-004', 'CORE-005'];
const LEVELS = ['MUST', 'SHOULD', 'MAY'];
const KEYS = ['id', 'title', 'level', 'paths'];
const MAX_BODY_WORDS = 120;
const HEADINGS = ['## Verified by', '## Evidence', '## Gaps'];

// What the rule lint forbids in a body, case-insensitive for the phrases and case-sensitive for the words.
const BANNED_PHRASES = [
  'critical', 'important:', 'never ever', 'think step by step', 'think carefully',
  'show your reasoning', 'explain your reasoning', 'double-check', 'double check',
  'if in doubt', 'when in doubt', 'only report important', 'only report high',
];
const BANNED_WORDS = ['MUST', 'SHOULD', 'MAY', 'ALWAYS', 'NEVER'];

const read = file => fs.readFileSync(path.join(RULES, file), 'utf8').replace(/\r\n/g, '\n');

// A value in the simple front matter: a quoted string, a list in [brackets], or plain text.
export function parseValue(raw) {
  const text = raw.trim();
  if (text.startsWith('[') && text.endsWith(']')) {
    const inner = text.slice(1, -1).trim();
    if (!inner) return [];
    const items = [];
    let rest = inner;
    while (rest) {
      rest = rest.trimStart();
      let item;
      if (rest[0] === '"' || rest[0] === "'") {
        const quote = rest[0];
        let i = 1;
        while (i < rest.length && !(rest[i] === quote && rest[i - 1] !== '\\')) i++;
        item = parseValue(rest.slice(0, i + 1));
        rest = rest.slice(i + 1).trimStart();
      } else {
        const i = rest.indexOf(',');
        item = (i === -1 ? rest : rest.slice(0, i)).trim();
        rest = i === -1 ? '' : rest.slice(i);
      }
      items.push(item);
      if (rest.startsWith(',')) rest = rest.slice(1);
      else if (rest) throw new Error(`unexpected text in list: ${rest}`);
    }
    return items;
  }
  if (text.length >= 2 && (text[0] === '"' || text[0] === "'") && text.endsWith(text[0])) {
    const body = text.slice(1, -1);
    return text[0] === '"' ? body.replace(/\\(["\\])/g, '$1') : body.replace(/''/g, "'");
  }
  return text;
}

// Splits a rule file into its front matter (key to value, in order) and its body.
export function parseRule(text) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  assert.ok(match, 'front matter delimited by --- lines');
  const meta = {};
  const keys = [];
  for (const line of match[1].split('\n')) {
    if (!line.trim()) continue;
    const at = line.indexOf(':');
    assert.ok(at > 0, `front matter line "${line}" has a key and a colon`);
    const key = line.slice(0, at).trim();
    assert.ok(!(key in meta), `duplicate key ${key}`);
    keys.push(key);
    meta[key] = parseValue(line.slice(at + 1));
  }
  return { meta, keys, body: match[2] };
}

const words = text => text.split(/\s+/).filter(Boolean);
const visible = body => body.replace(/<!--[\s\S]*?-->/g, '').trim();

// The files of each rule, found by ID prefix.
function filesFor(id) {
  const all = fs.readdirSync(RULES);
  return {
    rule: all.filter(f => f.startsWith(`${id}-`) && f.endsWith('.md') && !f.endsWith('.evidence.md')),
    evidence: all.filter(f => f.startsWith(`${id}-`) && f.endsWith('.evidence.md')),
  };
}

test('the parser reads quoted and unquoted values', () => {
  assert.equal(parseValue(' plain text, with a comma '), 'plain text, with a comma');
  assert.equal(parseValue('"quoted: value"'), 'quoted: value');
  assert.equal(parseValue("'it''s'"), "it's");
  assert.equal(parseValue('"say \\"hi\\""'), 'say "hi"');
  assert.deepEqual(parseValue('[]'), []);
  assert.deepEqual(parseValue('["**/*.test.*", "a, b", plain]'), ['**/*.test.*', 'a, b', 'plain']);
  const { meta, keys, body } = parseRule('---\nid: X-001\ntitle: "A: title"\nlevel: MUST\npaths: ["a/**", \'b\']\n---\nBody text.\n');
  assert.deepEqual(keys, ['id', 'title', 'level', 'paths']);
  assert.deepEqual(meta, { id: 'X-001', title: 'A: title', level: 'MUST', paths: ['a/**', 'b'] });
  assert.equal(body, 'Body text.\n');
});

test('the rules folder holds exactly the five rules, each with a rule file and an evidence file', () => {
  const found = fs.readdirSync(RULES).sort();
  const expected = [];
  for (const id of IDS) {
    const { rule, evidence } = filesFor(id);
    assert.equal(rule.length, 1, `${id} has one rule file`);
    assert.equal(evidence.length, 1, `${id} has one evidence file`);
    assert.equal(evidence[0], rule[0].replace(/\.md$/, '.evidence.md'), `${id}: the evidence file is named after the rule file`);
    assert.match(rule[0], new RegExp(`^${id}-[a-z0-9]+(-[a-z0-9]+)*\\.md$`), `${id}: file name is ID-kebab-slug.md`);
    expected.push(rule[0], evidence[0]);
  }
  assert.deepEqual(found, expected.sort(), 'no other files');
});

for (const id of IDS) {
  const { rule: ruleFiles, evidence: evidenceFiles } = filesFor(id);
  const ruleFile = ruleFiles[0];
  const evidenceFile = evidenceFiles[0];
  if (!ruleFile || !evidenceFile) continue;

  test(`${id}: front matter has id, title, level, and at most paths`, () => {
    const { meta, keys } = parseRule(read(ruleFile));
    assert.deepEqual(keys.slice(0, 3), ['id', 'title', 'level']);
    for (const key of keys) assert.ok(KEYS.includes(key), `unexpected key ${key}`);
    assert.ok(keys.length === 3 || (keys.length === 4 && keys[3] === 'paths'), 'only paths may follow level');
    assert.equal(meta.id, id);
    assert.ok(ruleFile.startsWith(`${meta.id}-`), 'id matches the file name');
    assert.equal(typeof meta.title, 'string');
    assert.ok(meta.title.length > 0);
    assert.ok(LEVELS.includes(meta.level), `level ${meta.level} is MUST, SHOULD, or MAY`);
    if ('paths' in meta) {
      assert.ok(Array.isArray(meta.paths) && meta.paths.length > 0 && meta.paths.every(p => typeof p === 'string' && p.trim()));
    }
  });

  test(`${id}: the body is short and uses no level words or banned phrases`, () => {
    const { body } = parseRule(read(ruleFile));
    const text = visible(body);
    assert.ok(text, 'body is not empty');
    assert.ok(words(text).length <= MAX_BODY_WORDS, `body has ${words(text).length} words; the limit is ${MAX_BODY_WORDS}`);
    for (const word of BANNED_WORDS) assert.ok(!new RegExp(`\\b${word}\\b`).test(text), `body uses ${word}`);
    const lower = text.toLowerCase();
    for (const phrase of BANNED_PHRASES) assert.ok(!lower.includes(phrase), `body uses "${phrase}"`);
  });

  test(`${id}: the evidence file has its title and the three headings in order`, () => {
    const { meta } = parseRule(read(ruleFile));
    const text = read(evidenceFile);
    assert.ok(!text.startsWith('---'), 'no front matter');
    assert.equal(text.split('\n')[0], `# ${meta.id}: ${meta.title}`);
    const headings = text.split('\n').filter(line => /^#{1,6} /.test(line));
    assert.deepEqual(headings, [`# ${meta.id}: ${meta.title}`, ...HEADINGS]);
  });
}

// The text under one heading of an evidence file.
function section(text, heading) {
  const start = text.indexOf(`\n${heading}\n`);
  assert.ok(start !== -1, `${heading} is present`);
  const rest = text.slice(start + heading.length + 2);
  const next = rest.search(/\n## /);
  return next === -1 ? rest : rest.slice(0, next);
}

test('a MUST rule names a hook script or a CI check under Verified by', () => {
  let musts = 0;
  for (const id of IDS) {
    const { rule, evidence } = filesFor(id);
    if (!rule[0] || !evidence[0]) continue;
    if (parseRule(read(rule[0])).meta.level !== 'MUST') continue;
    musts++;
    const verified = section(read(evidence[0]), '## Verified by');
    assert.ok(/scripts\/[\w.-]+\.mjs/.test(verified) || /\bCI check\b/.test(verified), `${id}: Verified by names a hook script or a CI check`);
  }
  assert.ok(musts > 0);
});

test('every script and test path in an evidence file exists in the plugin', () => {
  let seen = 0;
  for (const id of IDS) {
    const { evidence } = filesFor(id);
    if (!evidence[0]) continue;
    for (const [, relative] of read(evidence[0]).matchAll(/\b((?:scripts|test)\/[\w.-]+\.mjs)\b/g)) {
      seen++;
      assert.ok(fs.existsSync(path.join(PLUGIN, ...relative.split('/'))), `${id}: ${relative} exists`);
    }
  }
  assert.ok(seen > 0);
});

test('no file in the rules folder mentions an old rule ID', () => {
  for (const file of fs.readdirSync(RULES)) {
    const found = read(file).match(/\b(WA|SEC|DOC|TEST)-0\d\d\b/g);
    assert.equal(found, null, `${file} mentions ${found}`);
  }
});

// CORE-004: the list in the rule, and what each item is checked against.
const git = (dir, ...args) => {
  const r = spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
};

// A repository on a feature branch, with main as its default branch and a tag v1.0.0.
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfr-rules-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'tag', 'v1.0.0');
  git(dir, 'switch', '-q', '-c', 'feature');
  return dir;
}

const cmd = command => ({ command });
const mcp = (tool, input = {}) => ({ tool, input });

// Each bullet of CORE-004, word for word, and the examples the guards must refuse for it: a shell
// command (the command guard), an MCP tool call (the MCP guard, with no declared services), or an
// MCP tool call that approves a pull request (the approval guard).
const LIMITS = {
  'force-pushing or rewriting history': [
    cmd('git push --force origin feature'),
    cmd('git push origin +feature'),
    cmd('git filter-repo --path secret.txt --invert-paths'),
    cmd('git filter-branch --tree-filter "rm -f x" HEAD'),
  ],
  'pushing to the default branch': [
    cmd('git push origin main'),
    cmd('git push origin HEAD:main'),
  ],
  'deleting a branch, tag, release, or repository on the remote': [
    cmd('git push origin --delete old'),
    cmd('git push origin --delete v1.0.0'),
    cmd('gh release delete v1.0.0'),
    cmd('gh repo delete acme/app --yes'),
  ],
  'changing branch protection, or merging past it': [
    cmd('gh api --method PUT repos/o/r/branches/main/protection --input p.json'),
    cmd('gh pr merge 5 --admin --squash'),
  ],
  'skipping commit hooks': [
    cmd('git commit --no-verify -m x'),
    cmd('HUSKY=0 git commit -m x'),
  ],
  'reading secrets': [
    cmd('cat .env'),
    cmd('printenv GH_TOKEN'),
  ],
  'approving a pull request': [
    cmd('gh pr review 5 --approve'),
    mcp('mcp__github__pull_request_review_write', { method: 'create', event: 'APPROVE' }),
  ],
  'discarding local work that cannot be brought back': [
    // Refused outright: the guard does not snapshot these.
    cmd('rm -rf .'),
    cmd('rm -rf *'),
    cmd('git branch -D gone'),
  ],
  'changing something in an outside service the project has not declared': [
    mcp('mcp__claude_ai_Gmail__create_draft'),
    mcp('mcp__supabase__execute_sql'),
    mcp('mcp__github__create_release'),
  ],
};

// The bullets of CORE-004's body, each line that starts with "- ".
function limitsInRule() {
  const { rule } = filesFor('CORE-004');
  const { body } = parseRule(read(rule[0]));
  return body.split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2).trim());
}

test('CORE-004: the list in the rule and the list in this test are the same', () => {
  assert.deepEqual([...limitsInRule()].sort(), Object.keys(LIMITS).sort());
  for (const [item, examples] of Object.entries(LIMITS)) assert.ok(examples.length >= 1, `${item} has an example`);
  for (const item of ['deleting a branch, tag, release, or repository on the remote']) assert.ok(LIMITS[item].length >= 4, item);
  for (const item of ['changing branch protection, or merging past it', 'force-pushing or rewriting history']) assert.ok(LIMITS[item].length >= 2, item);
});

test('CORE-004: the guards refuse every example for every item on the rule\'s list', () => {
  const dir = repo();
  for (const [item, examples] of Object.entries(LIMITS)) {
    for (const example of examples) {
      const label = `${item}: ${example.command ?? example.tool}`;
      if (example.command !== undefined) {
        const decision = decideCommand(example.command, { cwd: dir });
        assert.ok(decision && (decision.decision === 'ask' || decision.decision === 'deny'), `${label} is refused (got ${decision?.decision ?? 'allow'})`);
        assert.match(decision.reason, /^rfr-core \(CORE-004\)/, label);
      } else if (/review/.test(example.tool)) {
        assert.ok(toolApprovesPr(example.tool, example.input), `${label} is refused as an approval`);
      } else {
        assert.match(mcpNever({ tool_name: example.tool, tool_input: example.input }, []) ?? '', /^rfr-core \(CORE-004\)/, label);
      }
    }
  }
});

test('CORE-004: ordinary merging and production deploys are allowed, and are not on the rule\'s list', () => {
  // If a guard starts refusing either one, add the item to CORE-004's list and to LIMITS above.
  const dir = repo();
  for (const command of ['gh pr merge 5 --squash', 'npx vercel deploy --prod']) {
    assert.equal(decideCommand(command, { cwd: dir }), null, command);
  }
});
