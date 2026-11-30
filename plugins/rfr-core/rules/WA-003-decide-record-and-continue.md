---
id: WA-003
title: Decide, record, and continue; never ask during the run
level: MUST
---
Keep working until the task is done. Never ask the user during the run, by prompt or in chat.

- Never force-push, push to the default branch, delete on the remote, deploy to production, read secrets, skip commit hooks, change a shared database, or approve or merge a pull request. The guards refuse these.
- Put questions only the user can answer in the plan, before work starts, with your recommendation.
- During the run, choose and record: write what the plan does not cover in the pull request's `## Decisions` section with your default, and finish the rest.
- Write plain single commands and edit files with the edit tools, so nothing prompts.
