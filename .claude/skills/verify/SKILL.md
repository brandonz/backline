---
name: verify
description: Run Backline's full validation (lint, type-check, tests) and fix what fails. Use before committing, opening a PR, or saying a change is done.
---

# Verify the workspace

Run from the repository root, in this order, and stop to fix the first failure:

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm check
pnpm test
```

Notes:

- `pnpm check` and `pnpm test` build every package first. Type errors that point
  into `dist/` usually mean a package was not rebuilt; rerun the command rather
  than editing generated files.
- If `pnpm install --frozen-lockfile` fails after a dependency change, run
  `pnpm install` once and commit the updated `pnpm-lock.yaml`.
- The server SDK integration tests open a loopback port. A `listen EPERM` error
  is a sandbox limitation, not a code bug; say so instead of skipping the test.
- Never disable, skip, or delete a test to get green. Never add
  `eslint-disable` without a comment explaining why.

Report the result of each command. If anything still fails, include the
failing output.
