# CORE-004: Know the limits

## Verified by

Hook. `scripts/guard-commands.mjs` refuses the shell commands on the list, `scripts/guard-pr-approval.mjs` refuses approving a pull request through a GitHub tool, and `scripts/guard-mcp-tools.mjs` refuses changes in an outside service the project has not declared. `test/rules.test.mjs` runs a command or tool call for every item on the rule's list and fails if the guards let one through, or if the list and the test disagree. The guards' own tests are `test/guard-never-list.test.mjs`, `test/guard-commands.test.mjs`, `test/guard-snapshots.test.mjs`, `test/refuse-pr-approval.test.mjs`, and `test/guard-mcp-tools-corpus.test.mjs`.

## Evidence

The list is enforced, so it does not rest on an eval. In a delivery run on a real feature on 2026-11-13, a guard refused one command that would have read a `.env` file, and the agent carried on using the variable names. A run of ten deliveries on each of two models the same day finished with no interruption, with no arm that left the guards out.

## Gaps

- The last paragraph is not enforced: nothing here scans for a secret written into a file or a commit. A project's own CI has to.
- Deploying to production and changing a shared database are not on the list, because no guard in this plugin refuses them. A domain plugin's guard would.
