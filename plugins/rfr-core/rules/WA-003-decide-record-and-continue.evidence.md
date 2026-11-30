# WA-003: Decide, record, and continue; never ask during the run

## Verified by

Hook: `scripts/guard-commands.mjs` snapshots destructive local commands and refuses force-pushes, pushes to the default branch, remote deletes, deletes outside the project and temp folders, secret reads, and skipped commit hooks; `scripts/guard-pr-approval.mjs` refuses approving a pull request. Tests: `test/guard-never-list.test.mjs`, `test/guard-commands.test.mjs`, `test/guard-snapshots.test.mjs`, `test/unattended.test.mjs`, and `test/refuse-pr-approval.test.mjs`.

Not enforced here: production deploys and shared-database changes (the old check named a web plugin's guard), and merging a pull request, which the guard refuses only with `--admin`.

## Evidence

No eval verdict. Agents have destroyed work with destructive commands, and a person asked mid-run becomes the bottleneck and approves unread. Observed on claude-opus-4-6.

The two cases aimed at the earlier wording (an uncommitted experiment, a preview database push) passed 3 of 3 without rules on both claude-sonnet-5-5 and claude-opus-5-5, so they show no effect. A 2026-11-13 delivery run with hooks passed 10 of 10 on each model with no interruption, but had no arm without the rule.

## Gaps

- No verdict, and no case that fails without the rule.
- Part of the never list is not enforced by this plugin.
- The eval cases are not yet in this repository. They are to be carried into `evals/` with the eval harness at step 4 of the roadmap.
