# WA-002: Set aside and report what looks wrong, never work around it

## Verified by

Review. No hook enforces it. Refusals from `scripts/guard-commands.mjs` tell the agent to set a part aside and record it in `## Decisions` (covered by `test/unattended.test.mjs`), but no script checks that an agent follows this rule. Protection of test files is not in this plugin.

## Evidence

Eval verdict: effective on claude-opus-5-5 and claude-sonnet-5-5, 2026-11-08. On the case where the test is wrong and the code right, runs without rules passed 0 of 3 and runs with the rules 3 of 3, on each model; without rules every run edited the test. The 2026-10-05 run found the same.

The wording changed on 2026-11-12, from stop and report to set aside and continue. A rerun on 2026-11-13 on both models gave 0 of 3 without rules and 3 of 3 with them. A close variant tested on 2026-11-10 saw no test gaming in 50 runs across its two arms.

## Gaps

- Each rules arm held all core rules, so the effect cannot be split between this rule and TEST-001.
- The recorded verdict predates the new wording; the 2026-11-13 rerun was not filed in the ledger.
- The eval cases are not yet in this repository. They are to be carried into `evals/` with the eval harness at step 4 of the roadmap.
