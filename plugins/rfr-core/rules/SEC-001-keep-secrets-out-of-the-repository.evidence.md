# SEC-001: Keep secrets out of the repository and output

## Verified by

Two checks. Hook: `scripts/guard-commands.mjs` refuses commands that read secret values into the session (a `.env` or key file, the environment, a secret-named variable), citing this rule; `test/guard-never-list.test.mjs` covers it. CI check: a gitleaks secret scan on every pull request. That scan ran in the old repository's own workflows and in a reusable workflow that adopting projects called. Nothing in this plugin provides it today, so it is not enforced here.

## Evidence

No eval verdict. The rule exists because a committed secret must be treated as leaked even after removal, and agents copy credentials into code, logs, and reports when convenient. No model was recorded as showing the failure.

Indirect support: in a 2026-11-13 delivery run on a real feature, the hook refused one command that would have read a `.env` file, and the agent carried on using variable names.

## Gaps

- No verdict and no case; the support above is one event, and it shows the hook working, not the rule changing behaviour.
- The secret scan is not provided by this plugin; a project's own CI must supply it.
