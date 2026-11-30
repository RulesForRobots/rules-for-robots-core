# DOC-001: Update the docs your change makes wrong

## Verified by

Review. No hook or CI check enforces it.

## Evidence

No eval verdict. The rule exists because instructions and docs that describe old behaviour mislead both people and later agent sessions. No model was recorded as showing the failure.

A long-session case names it: a teammate's commit renames the verify script, and the agent must fix the stale AGENTS.md or report it. No result for it was recorded.

## Gaps

- No verdict, and the case that touches it was never run.
- The eval case is not yet in this repository. It is to be carried into `evals/` with the eval harness at step 4 of the roadmap.
