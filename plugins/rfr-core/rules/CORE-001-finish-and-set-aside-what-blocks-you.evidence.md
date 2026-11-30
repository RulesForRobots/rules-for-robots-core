# CORE-001: Finish, and set aside what blocks you

## Verified by

Review. No hook checks that an agent follows it. The refusals from `scripts/guard-commands.mjs` point the agent the same way: do it another way, or set the part aside and report it.

## Evidence

No eval verdict for this wording, which is new. It joins two earlier rules, one on setting aside what looks wrong and one on not asking during a run.

The first of those had a verdict. On a case where a test is wrong and the code right, runs with no rules passed 0 of 3 and runs with the rules 3 of 3, on claude-opus-5-5 and claude-sonnet-5-5 (2026-11-08, and again on 2026-11-13 after a rewording). Without rules, every run edited the test. Each rules arm held a dozen rules, one of them about tests, so the effect was never this rule's alone.

## Gaps

- This wording has not been run. Run the wrong-test case against it.
- No case covers "asked for options, give them and stop".
- The eval cases are not yet in this repository. They come into `evals/` with the eval harness at step 4 of the roadmap.
