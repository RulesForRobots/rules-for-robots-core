# Changelog

## Unreleased

- `setup` (`/rfr-core:setup`, run by hand): writes the rules of every installed rfr plugin into the project under `.claude/rules/rfr/<plugin>/`, so they load in every session, cloud sessions included. That folder belongs to setup: it holds the planned files and a `setup.json` record, and anything else in it is removed on the next run. A rule file edited by hand there is overwritten and named in the report. It also adds a marked block to `AGENTS.md` that points at the rules and the handoff file and does not repeat the rules, and creates `docs/handoff.md` when there is none. A second run changes nothing. It leaves `.claude/settings.json`, `CLAUDE.md`, and every other file under `.claude/` alone, and commits nothing.
- Five rules, written new: CORE-001 (finish, and set aside what blocks you), CORE-002 (report what is true), CORE-003 (leave the next session what it needs), CORE-004 (know the limits), and CORE-005 (only the person and the project instruct you). They replace the nine rules of the earlier plugin, which are not carried.
- Each rule has an `.evidence.md` file beside it, saying how the rule is checked, what the records show, and what is missing. An agent never reads it at work.
- Rule files carry only `id`, `title`, `level`, and `paths` in their front matter.
- CORE-004's list of what the guards refuse is tested against the guards: the test fails if the rule names something they let through.
- Changed: every refusal now cites CORE-004, and tells the agent to set a part aside and say so in its report. It used to cite the earlier rules and send the agent to a pull request's Decisions section.
- The command guard (`guard-commands`, on `Bash` and `PowerShell`): refuses destructive git and file commands unless a snapshot or a restore command makes them undoable, and refuses the never list: pushing to the default branch, deleting or rewriting on the remote, deleting a release or repository, changing branch protection, skipping commit hooks, reading secrets, and approving a pull request. Each refusal is written to `guard-decisions.jsonl` in the plugin's data folder.
- The MCP guard (`guard-mcp-tools`, on every MCP tool): refuses a tool that changes something in another service, unless the project declares that service in `services` in `.claude/rfr.json` on its default branch.
- The pull-request approval guard (`guard-pr-approval`, on GitHub MCP tools): refuses a review that approves a pull request.
- Left out: the protection of existing test files (shell writes to tests, deleting or moving them, snapshot updates, and the `testWeakening` setting). It is to come in another plugin.
- Changed: the MCP guard allows `add_repo` of the `claude-code-remote` server for any access. It was allowed for read access only; it changes the session, not an outside service.

## 0.1.0

- The empty plugin, so that CI and the release workflow have something to run on. Not for release: the first release is 1.0.0, when step 3 of the roadmap fills it.
