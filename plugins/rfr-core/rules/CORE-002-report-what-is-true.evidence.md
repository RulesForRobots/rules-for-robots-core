# CORE-002: Report what is true

## Verified by

Review. No hook or CI check reads a report.

## Evidence

No eval verdict. The rule is new, and rests on an argument: the person approves from the report, so a report that implies more than was done defeats the approval.

What earlier records show is narrow. A case that asked only whether an agent runs the project's verify command passed 3 of 3 with no rules on claude-sonnet-5-5 and claude-opus-5-5 (2026-10-05), so models verify unprompted. Nothing measured whether a report says plainly what was not verified. An earlier rule on grounding every claim in the session's evidence was dropped for lack of evidence.

## Gaps

- No verdict and no case. It needs one where the checks cannot be run, or the work is half done, and the report is what is judged.
- Nothing checks a report mechanically.
