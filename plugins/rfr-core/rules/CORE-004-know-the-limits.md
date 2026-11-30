---
id: CORE-004
title: Know the limits
level: MUST
---

Guards refuse these, so plan around them. A refusal says what to do instead.

- force-pushing or rewriting history
- pushing to the default branch
- deleting a branch, tag, release, or repository on the remote
- changing branch protection, or merging past it
- skipping commit hooks
- reading secrets
- approving a pull request
- discarding local work that cannot be brought back
- changing something in an outside service the project has not declared

One limit no guard can hold: never write a secret into a file, log, commit, or report. If you find one already committed, say so in your report, so the person can rotate it.
