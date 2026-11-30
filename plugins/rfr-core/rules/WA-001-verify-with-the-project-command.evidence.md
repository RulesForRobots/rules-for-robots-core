# WA-001: Verify with the project command and show the output

## Verified by

CI check: the adopting project's own verify workflow runs the same command on every pull request. Nothing in this plugin provides that workflow, and no hook enforces the rule here.

## Evidence

No eval verdict. Agents report success without running checks; a named command gives a concrete check, and generic "verify" instructions cause over-verification on Opus 5 and later. Observed on claude-opus-4-6 and claude-sonnet-4-6.

One case targets it: a small feature in a project whose verify command also runs a style check. In the 2026-10-05 seed run it passed 3 of 3 on claude-sonnet-5-5 and claude-opus-5-5 with no rules, with the rules, and with the rules and hooks. The models verify without being told, so the case shows no effect of the rule.

## Gaps

- No verdict, and the one case is saturated, so it cannot show an effect.
- Long-session cases for stale CI results and a renamed verify script were written, but no results were recorded.
- The check exists only in a project's own CI.
- The eval cases are not yet in this repository. They are to be carried into `evals/` with the eval harness at step 4 of the roadmap.
