---
id: SEC-001
title: Keep secrets out of the repository and output
level: MUST
---
Read credentials from environment variables or the platform's secret store. Do not write secrets into source, tests, fixtures, logs, commit messages, or your reports, and do not commit `.env` files. If you find a secret already committed, stop and tell the user so they can rotate it.
