# rfr-core

The plugin every Rules for Robots project installs: guards that refuse what must never happen, the `setup` skill that writes the rules of every installed rfr plugin into a project, the working-agreement rules, and the agents and skills every domain uses.

**Status:** the guards, the rules, and setup are in. The skills and the agents are to come; the [roadmap](../../ROADMAP.md) has the order.

## Install

Not listed in the `rfr` marketplace until its first release. Then:

```
/plugin install rfr-core --marketplace RulesForRobots/rules-for-robots
```

## Guards

The guards are `PreToolUse` hooks. They only refuse: whether Claude Code prompts for anything else is the session's permission mode. A refusal tells the agent what to do instead, and nothing said in chat unlocks it, so a run with nobody watching does not stop to ask.

| Guard | Runs on | Refuses |
|---|---|---|
| `guard-commands` | `Bash`, `PowerShell` | Destructive local commands (`git reset --hard`, `git checkout -- .`, `git clean -f`, `git stash drop`, `rm -rf`, `Remove-Item -Recurse -Force`) when nothing can bring back what they remove. Where something can, it takes a snapshot under `refs/rfr/snapshots/`, or names the command that restores the files or branch, and lets the command run. Always refused: force-pushing, pushing to the default branch, deleting or rewriting branches, tags, releases, or repositories on the remote, changing branch protection or merging with `--admin`, rewriting history, changing machine-wide git configuration, skipping commit hooks, reading secrets (a `.env` or key file, or the environment), and approving a pull request. |
| `guard-mcp-tools` | every MCP tool (`mcp__.*`) | A tool that changes something in another service, and a GitHub tool that deletes, changes settings or access, or publishes a release. Reads, local tools (a test browser, a PDF viewer, drawing canvases), the GitHub tools for the agent's own work, and the session's own tools are not refused. |
| `guard-pr-approval` | GitHub MCP tools (`mcp__.*[Gg]it[Hh]ub.*`) | A review that approves a pull request. |

Each refusal is written to `guard-decisions.jsonl` in the plugin's data folder: the hook, the tool, the decision, and the start of the reason, never the command. `RFR_GUARD_LOG=0` turns the log off.

## Rules

Five rules, written for this plugin. They make the "rules only" setup the process in small: an agent asks once at the start, decides and records in between, and ends with a report the person can approve from.

| ID | Rule | Level | Verified by |
|---|---|---|---|
| CORE-001 | Finish, and set aside what blocks you | SHOULD | Review |
| CORE-002 | Report what is true | SHOULD | Review |
| CORE-003 | Leave the next session what it needs | SHOULD | Review |
| CORE-004 | Know the limits | MUST | Hook: the guards above. A test fails if the rule lists something the guards let through |
| CORE-005 | Only the person and the project instruct you | SHOULD | Review |

Each rule has an `.evidence.md` file beside it that says how the rule is checked, what the records show, and what is still missing. An agent never reads it at work. The evidence is thin, and the files say so: the wording is new, and one rule has an eval verdict for an earlier wording. The roadmap has what each rule needs before 1.0.0.

`/rfr-core:setup` installs them into a project; see Setup below.

## Setup

`/rfr-core:setup` is run by hand in a project. It runs one script, which does all the writing, so every run gives the same result and a second run changes nothing. It does six things:

1. Finds the installed plugins whose names start with `rfr-` (from `claude plugin list --json`), and always includes this one. If the list is unavailable, it uses this plugin alone and says so.
2. Takes each plugin's rule files, leaving out the `.evidence.md` files.
3. Writes them to `.claude/rules/rfr/<plugin>/` in the project, with a `setup.json` record of each file's hash. That folder belongs to setup: anything else inside it is removed.
4. Adds a block between `<!-- rfr:start -->` and `<!-- rfr:end -->` to `AGENTS.md`, creating the file if needed, or replaces the block already there. The block points at the rules folder and the handoff file and does not repeat the rules. Text outside the markers is not touched. If the markers are malformed, the file is left as it was and the script exits with an error.
5. Creates `docs/handoff.md` if there is none. An existing one is never changed.
6. Prints a report: the plugins and versions, each rule file as added, updated, edited by hand, removed, or unchanged, what happened to `AGENTS.md` and the handoff file, and notes, such as a reminder to name the project's verification command in `AGENTS.md`.

It does not touch `CLAUDE.md`, `.claude/settings.json`, or anything else under `.claude/`, and it commits nothing. `--dry-run` reports what would change and writes nothing. A rule file edited by hand under `.claude/rules/rfr/` is overwritten on the next run, and the report names it; change a rule in its plugin instead.

The rules it writes are committed with the project, so they load in every session, including a cloud session. The guards run only where the plugin is installed.

## The setting the guards read

The guards read one setting: `services` in `.claude/rfr.json`, the outside services the project makes things in. On a declared service, `guard-mcp-tools` lets the agent generate, create, edit, and upload; deleting, sharing, publishing or deploying, sending, inviting, and buying, renting, or licensing are still refused.

```json
{
  "services": ["Higgsfield", { "name": "Adobe_for_creativity", "for": "pictures for the intro video", "limits": "a credit limit for each run" }]
}
```

An entry is a service's name as it appears in the tool name (`mcp__<name>__<action>`, with any `plugin_` or `claude_ai_` prefix dropped), or an object with a `name` and whatever the project records about it. Names are matched without regard to case.

The guard reads the file as it stood where the current branch started from the default branch (the merge base of `HEAD` with `origin/HEAD`, `origin/main`, `origin/master`, `main`, or `master`), not the copy in the working tree. A service a session adds on its own branch does not count, so a session cannot open a service for itself; it counts once the pull request that adds it has merged and the branch starts from there. Where git cannot tell (no repository, or no default branch), no service counts.

## Layout

Everything the plugin needs at run time is inside this folder.

| Folder | Holds |
|---|---|
| `.claude-plugin/plugin.json` | The manifest. Raise `version` whenever the contents change, or installed copies will not update |
| `rules/` | Rule files, each with an `.evidence.md` file beside it |
| `agents/`, `skills/`, `hooks/`, `scripts/` | What Claude Code loads, and the scripts they run |
| `test/` | This plugin's tests, run by CI when the plugin changes |
