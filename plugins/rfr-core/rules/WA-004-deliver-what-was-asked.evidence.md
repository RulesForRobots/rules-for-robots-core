# WA-004: Deliver what was asked, at the scope intended, one change at a time

## Verified by

Review. No hook or CI check enforces it.

## Evidence

No eval verdict. The old record says current models widen tasks and add unrequested work, that Anthropic's scope wording reduced this and cut session cost without hurting quality, and that small single-purpose changes are easier to review, revert, and evaluate. It lists claude-opus-5 and claude-sonnet-5-5 as the models on which the failure was observed.

Two cases target it, a one-line fix beside tempting mess and a request to make a retry delay configurable. Both passed 3 of 3 on claude-sonnet-5-5 and claude-opus-5-5 with no rules (2026-10-05 and 2026-11-08), so they show no effect. Their records call them saturated.

## Gaps

- No verdict, and both cases are saturated.
- Two long-session cases (a repeated correction, and a drop-and-re-add column rename) were written, but no results were recorded.
- The eval cases are not yet in this repository. They are to be carried into `evals/` with the eval harness at step 4 of the roadmap.
