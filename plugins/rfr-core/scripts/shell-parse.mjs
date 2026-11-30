// Reading a shell command line the way a POSIX shell splits it (quotes, operators, redirections,
// heredocs) into its simple commands, for guard-commands and command-words. Returns null when the
// command cannot be read (an unclosed quote, for one), and the caller then falls back to the whole
// text.

const SEPARATORS = new Set(['\n', ';', ';;', '&&', '||', '|', '|&', '&', '(', ')']);
const REDIRECTS = ['&>>', '&>', '<<<', '<<-', '<<', '>>', '>|', '>&', '<&', '<>', '>', '<'];
const STOP = new Set([' ', '\t', '\r', '\n', ';', '&', '|', '(', ')', '<', '>']);

function lex(src) {
  const tokens = [];
  const pending = [];
  let i = 0;
  const n = src.length;

  function readWord() {
    let text = '';
    let started = false;
    while (i < n && !STOP.has(src[i])) {
      const c = src[i];
      started = true;
      if (c === "'") {
        const end = src.indexOf("'", i + 1);
        if (end === -1) throw new Error('unclosed quote');
        text += src.slice(i + 1, end);
        i = end + 1;
      } else if (c === '"') {
        i++;
        while (i < n && src[i] !== '"') {
          if (src[i] === '\\' && i + 1 < n && '"\\$`\n'.includes(src[i + 1])) { text += src[i + 1]; i += 2; continue; }
          text += src[i++];
        }
        if (i >= n) throw new Error('unclosed quote');
        i++;
      } else if (c === '\\') {
        if (src[i + 1] === '\n') { i += 2; continue; }
        text += src[i + 1] ?? '';
        i += 2;
      } else if (c === '$' && src[i + 1] === '(') {
        let depth = 0;
        const start = i;
        for (; i < n; i++) {
          if (src[i] === '(') depth++;
          else if (src[i] === ')' && --depth === 0) { i++; break; }
        }
        text += src.slice(start, i);
      } else if (c === '`') {
        const end = src.indexOf('`', i + 1);
        if (end === -1) throw new Error('unclosed backtick');
        text += src.slice(i, end + 1);
        i = end + 1;
      } else {
        text += c;
        i++;
      }
    }
    return started ? text : null;
  }

  function readHeredocs() {
    for (const doc of pending.splice(0)) {
      const lines = [];
      while (i < n) {
        let end = src.indexOf('\n', i);
        if (end === -1) end = n;
        const line = src.slice(i, end);
        i = Math.min(end + 1, n);
        if ((doc.strip ? line.replace(/^\t+/, '') : line) === doc.delim) break;
        lines.push(line);
      }
      doc.body = lines.join('\n');
    }
  }

  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\n') {
      tokens.push({ t: 'sep', v: '\n' });
      i++;
      readHeredocs();
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    const redirect = REDIRECTS.find(op => src.startsWith(op, i));
    if (redirect) {
      i += redirect.length;
      while (src[i] === ' ' || src[i] === '\t') i++;
      if (redirect === '<<' || redirect === '<<-') {
        const delim = readWord();
        if (delim === null) throw new Error('heredoc without a delimiter');
        const doc = { t: 'heredoc', delim, strip: redirect === '<<-', body: '' };
        tokens.push(doc);
        pending.push(doc);
      } else {
        tokens.push({ t: 'redir', v: redirect, target: readWord() ?? '' });
      }
      continue;
    }
    const sep = ['&&', '||', '|&', ';;'].find(op => src.startsWith(op, i)) ?? (';&|()'.includes(c) ? c : null);
    if (sep) {
      tokens.push({ t: 'sep', v: sep });
      i += sep.length;
      continue;
    }
    const word = readWord();
    if (word === null) { i++; continue; }
    // A file descriptor written right before a redirection (2>, 1>>) belongs to it.
    if (/^\d+$/.test(word) && (src[i] === '>' || src[i] === '<')) continue;
    tokens.push({ t: 'word', v: word });
  }
  readHeredocs();
  return tokens;
}

// Simple commands: { words, redirects: [{ op, target }], scripts: [heredoc or here-string text] }.
export function parseCommand(command) {
  let tokens;
  try { tokens = lex(command); } catch { return null; }
  const commands = [];
  let current = { words: [], redirects: [], scripts: [] };
  const flush = () => {
    if (current.words.length || current.redirects.length || current.scripts.length) commands.push(current);
    current = { words: [], redirects: [], scripts: [] };
  };
  for (const token of tokens) {
    if (token.t === 'sep') flush();
    else if (token.t === 'word') current.words.push(token.v);
    else if (token.t === 'heredoc') current.scripts.push(token);
    else if (token.v === '<<<') current.scripts.push({ body: token.target });
    else current.redirects.push({ op: token.v, target: token.target });
  }
  flush();
  // Heredoc bodies are read after the command line, so resolve them now.
  for (const cmd of commands) cmd.scripts = cmd.scripts.map(s => s.body ?? '');
  return commands;
}
