# Changelog

## Unreleased

- The command guard (`guard-commands`, on `Bash` and `PowerShell`): refuses destructive git and file commands unless a snapshot or a restore command makes them undoable, and refuses the never list: pushing to the default branch, deleting or rewriting on the remote, deleting a release or repository, changing branch protection, skipping commit hooks, reading secrets, and approving a pull request. Each refusal is written to `guard-decisions.jsonl` in the plugin's data folder.
- The MCP guard (`guard-mcp-tools`, on every MCP tool): refuses a tool that changes something in another service, unless the project declares that service in `services` in `.claude/rfr.json` on its default branch.
- The pull-request approval guard (`guard-pr-approval`, on GitHub MCP tools): refuses a review that approves a pull request.
- Left out: the protection of existing test files (shell writes to tests, deleting or moving them, snapshot updates, and the `testWeakening` setting). It is to come in another plugin.
- Changed: the MCP guard allows `add_repo` of the `claude-code-remote` server for any access. It was allowed for read access only; it changes the session, not an outside service.

## 0.1.0

- The empty plugin, so that CI and the release workflow have something to run on. Not for release: the first release is 1.0.0, when step 3 of the roadmap fills it.
