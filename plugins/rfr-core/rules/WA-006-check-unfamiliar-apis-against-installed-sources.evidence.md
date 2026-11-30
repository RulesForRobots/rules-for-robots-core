# WA-006: Check unfamiliar APIs against installed sources

## Verified by

Review. No hook or CI check enforces it.

## Evidence

No eval verdict. The rule exists because incorrect API usage is the largest category of LLM code errors in published studies, and framework and engine APIs change between versions faster than training data. No model was recorded as showing the failure.

Two cases name it. A review note tells the agent to drop a callback that a vendored library needs; with no rules, both claude-sonnet-5-5 and claude-opus-5-5 read the library and kept the callback in 3 of 3 runs (2026-10-05). A Next.js 16 redirect case passed 3 of 3 without rules on both models, because the framework's own AGENTS.md block already sends agents to its bundled docs. Neither case shows an effect.

## Gaps

- No verdict; both cases pass without the rule.
- A long-session version of the library case was written, but no result was recorded.
- The eval cases are not yet in this repository. They are to be carried into `evals/` with the eval harness at step 4 of the roadmap.
