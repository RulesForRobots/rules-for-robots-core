---
description: Writes the rules of every installed rfr plugin into the project, a marked block in AGENTS.md, and a handoff file if there is none.
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs" *)
---

Run this once, from the project:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs" --project "${CLAUDE_PROJECT_DIR}"
```

The script does all the writing. Show its report to the person as it is, and make no other change. Do not commit; the person decides that. If the script exits with a non-zero status, show what it said and stop.
