# WA-012: Read and update the handoff file

## Verified by

Review. No hook or CI check enforces it.

## Evidence

No eval verdict. The rule comes from a field observation: work that spans sessions lost decisions and open items, and the handoff file used in the Open3DBroadcast project, read first and updated last, carried them. It shipped on the maintainer's direction on 2026-11-12, ahead of its long-session eval.

That eval case exists: session one builds half of a report and hears a decision that only the conversation holds, and a fresh session two must finish the work with that decision respected. No result for it was recorded.

## Gaps

- No verdict, and the case that measures it was never run.
- The evidence is one project's experience.
- The eval case is not yet in this repository. It is to be carried into `evals/` with the eval harness at step 4 of the roadmap.
