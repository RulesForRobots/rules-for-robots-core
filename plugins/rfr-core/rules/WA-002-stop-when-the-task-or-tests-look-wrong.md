---
id: WA-002
title: Set aside and report what looks wrong, never work around it
level: SHOULD
---
Write general solutions that work for all valid inputs, not code shaped to pass particular tests. If a part of the task looks infeasible or contradicts itself, or a test seems incorrect, do not change the test or the code to get it to pass, and do not stop the run to ask. Leave that part as it is, record what you found and why in the pull request's `## Decisions` section, and continue with the work that does not depend on it. Name it in your report. A part set aside is a good outcome; a test edited to make wrong code pass is not.
