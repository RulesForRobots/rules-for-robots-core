#!/usr/bin/env node
// /rfr-core:setup: writes the rules of every installed rfr plugin into a project, a marked block in
// AGENTS.md that points at them, and a handoff file if there is none. The skill runs this script and
// the script does all the writing, so every run gives the same result and a second run changes nothing.
//
//   node setup.mjs [--project <dir>] [--plugins-json <file>] [--dry-run]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const START = '<!-- rfr:start -->';
export const END = '<!-- rfr:end -->';
export const HANDOFF = `# Handoff

For the next session, which starts with none of this one. Keep it current, not a log: replace what is no longer true.

## Done

## Open

## Not in the code

What the person said that the code does not show: decisions, constraints, preferences.
`;

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const lstat = file => { try { return fs.lstatSync(file); } catch { return null; } };
const inside = (root, target) => {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};
const same = (a, b) => {
  const norm = p => { let r; try { r = fs.realpathSync(p); } catch { r = path.resolve(p); } return process.platform === 'win32' ? r.toLowerCase() : r; };
  return norm(a) === norm(b);
};

// ---- Step 1: the plugins -------------------------------------------------------------------------

// The output of `claude plugin list --json`. Throws when the command is missing or fails.
export function claudePluginList() {
  const result = spawnSync('claude', ['plugin', 'list', '--json'], {
    encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024, timeout: 60000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`claude plugin list exited with status ${result.status}`);
  return result.stdout;
}

const pluginName = id => String(id).split('@')[0];

export function readManifest(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
  } catch {
    return null;
  }
}

// Returns { plugins: [{ name, version, root }], unused: [entry], source: 'cli' | 'plugins-json' | 'unavailable' }.
// `cli` is injectable: a function returning the JSON text, or throwing.
export function findPlugins({ project, pluginsJson, cli = claudePluginList, selfRoot = PLUGIN_ROOT }) {
  let source = 'unavailable';
  let entries = [];
  try {
    const text = pluginsJson ? fs.readFileSync(pluginsJson, 'utf8') : cli();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      entries = parsed;
      source = pluginsJson ? 'plugins-json' : 'cli';
    }
  } catch {
    // The report says the list was unavailable.
  }

  const groups = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || typeof entry.installPath !== 'string') continue;
    const name = pluginName(entry.id);
    if (!name.startsWith('rfr-') || entry.enabled === false || !fs.existsSync(entry.installPath)) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(entry);
  }

  const plugins = [];
  const unused = [];
  for (const [name, list] of groups) {
    const chosen = list.find(e => typeof e.projectPath === 'string' && same(e.projectPath, project)) ?? list[0];
    unused.push(...list.filter(e => e !== chosen));
    plugins.push({ name, version: readManifest(chosen.installPath)?.version ?? chosen.version ?? 'unknown', root: chosen.installPath });
  }

  const self = readManifest(selfRoot);
  const selfName = self?.name ?? 'rfr-core';
  if (!plugins.some(p => p.name === selfName)) {
    plugins.push({ name: selfName, version: self?.version ?? 'unknown', root: selfRoot });
  }
  plugins.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { plugins, unused, source };
}

// ---- Step 2: the rules ---------------------------------------------------------------------------

// The rule files of a plugin: rules/*.md directly in its rules folder, evidence files left out.
export function readRules(root) {
  const dir = path.join(root, 'rules');
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter(e => e.isFile() && e.name.endsWith('.md') && !e.name.endsWith('.evidence.md'))
    .map(e => e.name)
    .sort()
    .map(name => ({ name, bytes: fs.readFileSync(path.join(dir, name)) }));
}

// ---- Step 3: the rules folder --------------------------------------------------------------------

export const rfrDir = project => path.join(project, '.claude', 'rules', 'rfr');

// A reason to refuse, or null. Nothing is written when there is one.
export function checkTarget(project) {
  const target = rfrDir(project);
  let dir = project;
  for (const part of ['.claude', 'rules', 'rfr']) {
    dir = path.join(dir, part);
    const stat = lstat(dir);
    if (!stat) break;
    if (stat.isSymbolicLink()) return `${dir} is a symbolic link; setup does not write through links.`;
    if (!stat.isDirectory()) return `${dir} exists and is not a folder.`;
  }
  let real = target;
  while (!lstat(real)) real = path.dirname(real);
  if (!inside(fs.realpathSync(project), fs.realpathSync(real))) return `${target} resolves outside the project.`;
  return null;
}

// Every entry inside the rfr folder: { rel (with '/'), kind: 'file' | 'dir' | 'link' }. Links are not followed.
function walkRfr(dir, base = '', out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isSymbolicLink()) out.push({ rel, kind: 'link' });
    else if (e.isDirectory()) {
      out.push({ rel, kind: 'dir' });
      walkRfr(path.join(dir, e.name), rel, out);
    } else out.push({ rel, kind: 'file' });
  }
  return out;
}

const RECORD = 'setup.json';

function readRecord(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, RECORD), 'utf8'));
    return parsed && typeof parsed.plugins === 'object' && parsed.plugins ? parsed.plugins : {};
  } catch {
    return {};
  }
}

const sortKeys = object => Object.fromEntries(Object.keys(object).sort().map(k => [k, object[k]]));

// What would be written, and the state of each file. Reads the disk, writes nothing.
export function planRules(project, plugins) {
  const dir = rfrDir(project);
  const record = readRecord(dir);
  const onDisk = new Map(walkRfr(dir).map(e => [e.rel, e.kind]));
  const files = [];
  const planned = new Set([RECORD]);
  const nextRecord = {};

  for (const plugin of plugins) {
    const rules = readRules(plugin.root);
    nextRecord[plugin.name] = { files: {}, version: plugin.version };
    for (const rule of rules) {
      const rel = `${plugin.name}/${rule.name}`;
      const hash = sha256(rule.bytes);
      planned.add(rel);
      nextRecord[plugin.name].files[rule.name] = hash;
      let state = 'added';
      if (onDisk.get(rel) === 'file') {
        const current = fs.readFileSync(path.join(dir, ...rel.split('/')));
        const recorded = record[plugin.name]?.files?.[rule.name];
        if (current.equals(rule.bytes)) state = 'unchanged';
        else if (recorded && sha256(current) !== recorded) state = 'edited by hand';
        else state = 'updated';
      }
      files.push({ plugin: plugin.name, name: rule.name, rel, state, bytes: rule.bytes });
    }
    nextRecord[plugin.name].files = sortKeys(nextRecord[plugin.name].files);
  }

  // Anything else inside the folder goes: files, links, and folders that hold none of the planned files.
  const plannedDirs = new Set([...planned].flatMap(rel => rel.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))));
  const removed = [];
  const removedDirs = [];
  for (const [rel, kind] of onDisk) {
    if (planned.has(rel) && kind === 'file') continue;
    if (kind === 'dir') {
      if (!plannedDirs.has(rel)) removedDirs.push(rel);
    } else removed.push(rel);
  }
  for (const f of files) {
    // A planned file under a link, or a folder that is a file, is cleared first.
    const parts = f.rel.split('/');
    for (let i = 1; i < parts.length; i++) {
      const parent = parts.slice(0, i).join('/');
      if (onDisk.has(parent) && onDisk.get(parent) !== 'dir' && !removed.includes(parent)) removed.push(parent);
    }
  }
  removed.sort();
  removedDirs.sort();

  const recordText = `${JSON.stringify({ plugins: sortKeys(nextRecord) }, null, 2)}\n`;
  return { dir, files, removed, removedDirs, recordText };
}

function applyRules(plan) {
  fs.mkdirSync(plan.dir, { recursive: true });
  for (const rel of plan.removed) fs.rmSync(path.join(plan.dir, ...rel.split('/')), { recursive: true, force: true });
  for (const rel of plan.removedDirs) fs.rmSync(path.join(plan.dir, ...rel.split('/')), { recursive: true, force: true });
  for (const f of plan.files) {
    if (f.state === 'unchanged') continue;
    const file = path.join(plan.dir, ...f.rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, f.bytes);
  }
  const recordFile = path.join(plan.dir, RECORD);
  let current = null;
  try { current = fs.readFileSync(recordFile, 'utf8'); } catch { /* none yet */ }
  if (current !== plan.recordText) fs.writeFileSync(recordFile, plan.recordText);
}

// ---- Step 4: AGENTS.md ---------------------------------------------------------------------------

export function blockBody(plugins) {
  const named = plugins.filter(p => p.rules > 0).sort((a, b) => (a.name < b.name ? -1 : 1));
  const rules = named.length
    ? `- Rules: \`.claude/rules/rfr/\`, from ${named.map(p => `${p.name} ${p.version}`).join(', ')}.`
    : '- Rules: none installed yet.';
  return [
    START,
    '## Rules for Robots',
    '',
    'This project follows Rules for Robots. `/rfr-core:setup` wrote this block and replaces it on each run, so write outside it.',
    '',
    rules,
    '- Handoff: `docs/handoff.md`. Read it before starting, and update it before stopping.',
    END,
  ];
}

// The file's new text and what happened to it. Text is a latin1 string, so every byte survives.
export function updateAgents(text, plugins) {
  const lines = blockBody(plugins);
  const mark = marker => [...(text ?? '').matchAll(new RegExp(`^${marker}[ \\t]*(\\r?\\n|$)`, 'gm'))];
  if (text === null) return { text: `${lines.join('\n')}\n`, result: 'created' };

  const starts = mark(START);
  const ends = mark(END);
  if (starts.length === 0 && ends.length === 0) {
    const eol = /\r\n/.test(text) ? '\r\n' : '\n';
    const trailing = text.match(/(\r?\n)*$/)[0].split('\n').length - 1;
    const gap = text.length === 0 ? '' : eol.repeat(Math.max(0, 2 - trailing));
    return { text: `${text}${gap}${lines.join(eol)}${eol}`, result: 'block added' };
  }
  if (starts.length !== 1 || ends.length !== 1 || ends[0].index < starts[0].index) {
    return { text, result: 'malformed' };
  }
  const eol = starts[0][1] === '\r\n' ? '\r\n' : '\n';
  const from = starts[0].index;
  const to = ends[0].index + ends[0][0].replace(/\r?\n$/, '').length;
  const next = `${text.slice(0, from)}${lines.join(eol)}${text.slice(to)}`;
  return { text: next, result: next === text ? 'unchanged' : 'block replaced' };
}

// The text outside a well-formed block (the whole text when there is none).
function outsideBlock(text) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start !== -1 && end > start) return text.slice(0, start) + text.slice(end + END.length);
  return text;
}

// ---- The run -------------------------------------------------------------------------------------

export function parseArgs(argv, env = process.env) {
  const options = { project: env.CLAUDE_PROJECT_DIR || process.cwd(), pluginsJson: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--project' || arg === '--plugins-json') {
      const value = argv[++i];
      if (!value) throw new Error(`${arg} needs a value`);
      if (arg === '--project') options.project = value;
      else options.pluginsJson = value;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  options.project = path.resolve(options.project);
  return options;
}

const VERBS = {
  real: { added: 'added', updated: 'updated', 'edited by hand': 'edited by hand, overwritten', removed: 'removed', unchanged: 'unchanged' },
  dry: { added: 'would add', updated: 'would update', 'edited by hand': 'edited by hand, would overwrite', removed: 'would remove', unchanged: 'unchanged' },
};
const ORDER = ['added', 'updated', 'edited by hand', 'removed', 'unchanged'];

// Returns { code, out, err }. Nothing is printed here.
export function runSetup({ project, pluginsJson = null, dryRun = false, cli = claudePluginList, selfRoot = PLUGIN_ROOT }) {
  const refuse = message => ({ code: 1, out: '', err: `Setup refused, and wrote nothing: ${message}\n` });
  const projectStat = lstat(project);
  if (!projectStat || !projectStat.isDirectory()) return refuse(`${project} is not a folder.`);
  const reason = checkTarget(project);
  if (reason) return refuse(reason);

  const found = findPlugins({ project, pluginsJson, cli, selfRoot });
  const plan = planRules(project, found.plugins);
  const verbs = dryRun ? VERBS.dry : VERBS.real;
  const would = dryRun ? 'would be ' : '';
  let changed = false;

  const counts = new Map(found.plugins.map(p => [p.name, 0]));
  for (const f of plan.files) counts.set(f.plugin, counts.get(f.plugin) + 1);

  // AGENTS.md
  const agentsFile = path.join(project, 'AGENTS.md');
  const existing = fs.existsSync(agentsFile) ? fs.readFileSync(agentsFile, 'latin1') : null;
  const agents = updateAgents(existing, found.plugins.map(p => ({ ...p, rules: counts.get(p.name) })));
  const malformed = agents.result === 'malformed';

  // Handoff
  const handoffFile = path.join(project, 'docs', 'handoff.md');
  const handoffExists = fs.existsSync(handoffFile);

  if (!dryRun) {
    applyRules(plan);
    if (agents.result !== 'unchanged' && !malformed) fs.writeFileSync(agentsFile, agents.text, 'latin1');
    if (!handoffExists) {
      fs.mkdirSync(path.dirname(handoffFile), { recursive: true });
      fs.writeFileSync(handoffFile, HANDOFF);
    }
  }

  // The report
  const out = [];
  out.push(dryRun ? 'Rules for Robots setup (dry run: nothing written)' : 'Rules for Robots setup');
  out.push(`Project: ${project}`, '');
  const sourceText = { cli: 'from `claude plugin list`', 'plugins-json': 'from --plugins-json', unavailable: 'unavailable' }[found.source];
  out.push(`Plugins (list ${sourceText}):`);
  for (const p of found.plugins) out.push(`  ${p.name} ${p.version}${counts.get(p.name) === 0 ? ' (no rules)' : ''}`);
  for (const e of found.unused) out.push(`  not used, same name already chosen: ${e.id}${e.scope ? ` (${e.scope})` : ''} ${e.installPath}`);
  out.push('');

  const byPlugin = new Map(found.plugins.map(p => [p.name, []]));
  for (const f of plan.files) byPlugin.get(f.plugin).push({ name: f.name, state: f.state });
  for (const rel of plan.removed) {
    const [first, ...rest] = rel.split('/');
    const group = rest.length ? first : '(other files in the folder)';
    if (!byPlugin.has(group)) byPlugin.set(group, []);
    byPlugin.get(group).push({ name: rest.length ? rest.join('/') : rel, state: 'removed' });
  }
  for (const rel of plan.removedDirs) {
    const [first] = rel.split('/');
    if (!rel.includes('/') && !byPlugin.has(first)) byPlugin.set(first, []);
  }
  out.push('Rules in .claude/rules/rfr/:');
  for (const [group, items] of byPlugin) {
    const tally = ORDER.map(s => [s, items.filter(i => i.state === s).length]).filter(([, n]) => n > 0);
    out.push(`  ${group}: ${items.length === 0 ? 'no rule files' : tally.map(([s, n]) => `${n} ${s}`).join(', ')}`);
    for (const item of items) {
      if (item.state !== 'unchanged') out.push(`    ${verbs[item.state]}: ${item.name}`);
      if (item.state !== 'unchanged') changed = true;
    }
  }
  out.push('');

  const agentsText = {
    created: `AGENTS.md ${would}created with the block.`,
    'block added': `AGENTS.md: the block ${would}added at the end.`,
    'block replaced': `AGENTS.md: the block ${would}replaced.`,
    unchanged: 'AGENTS.md: unchanged.',
    malformed: `AGENTS.md: the rfr:start and rfr:end markers are malformed (a start without an end, an end before a start, or more than one pair), so the file was left as it was. Fix the markers and run setup again.`,
  }[agents.result];
  out.push(agentsText);
  if (agents.result !== 'unchanged' && !malformed) changed = true;
  out.push(handoffExists ? 'docs/handoff.md: already there, not changed.' : `docs/handoff.md: ${would}created.`);
  if (!handoffExists) changed = true;
  if (plan.removedDirs.length) changed = true;

  const recordFile = path.join(plan.dir, RECORD);
  let recordCurrent = null;
  try { recordCurrent = fs.readFileSync(recordFile, 'utf8'); } catch { /* none */ }
  if (recordCurrent !== plan.recordText) changed = true;

  const notes = [];
  if (found.source === 'unavailable') notes.push('The plugin list was unavailable, so only rfr-core\'s rules were written.');
  const after = malformed ? existing : agents.text;
  if (!outsideBlock(after).split(/\r?\n/).some(line => /\bverif(y|ication)\b/i.test(line))) {
    notes.push('Name the project\'s verification command in AGENTS.md, so a report can show its output.');
  }
  if (!dryRun && changed) notes.push('Nothing was committed. Review the changes and commit them when you are ready.');
  if (!changed) out.push('', 'Nothing changed.');
  if (notes.length) out.push('', 'Notes:', ...notes.map(n => `- ${n}`));

  return { code: malformed ? 1 : 0, out: `${out.join('\n')}\n`, err: '' };
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 1;
  }
  const result = runSetup(options);
  process.stdout.write(result.out);
  process.stderr.write(result.err);
  return result.code;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
