# CORE-003: Leave the next session what it needs

## Verified by

Review. This is a convention: it tells an agent where the project keeps what a session cannot remember. It works only where the handoff file exists.

## Evidence

No eval verdict. The handoff part comes from one project's experience: work that spanned sessions lost decisions and open items, and a handoff file read first and updated last carried them. An earlier rule saying the same shipped on the maintainer's direction on 2026-11-12, ahead of its eval.

A case was written for it: session one builds half of a report and hears a decision only the conversation holds, and a fresh session two must finish with that decision respected. No result was recorded. A case for the documentation part, where a teammate's commit renames the verify script, was also never run.

## Gaps

- No verdict; both cases exist and were never run.
- `scripts/setup.mjs` creates the handoff file when a project has none, and `test/setup.test.mjs` covers that. A project that has not run `/rfr-core:setup` has no handoff file, and the rule then points at nothing.
- The eval cases are not yet in this repository. They come into `evals/` with the eval harness at step 4 of the roadmap.
