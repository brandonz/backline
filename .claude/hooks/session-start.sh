#!/bin/bash
# Installs workspace dependencies and builds the shared packages so lint,
# type-checks, and tests work at the start of a Claude Code cloud session.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"

corepack enable >/dev/null 2>&1 || true
# Hook stdout is added to Claude's context, so send build logs to stderr.
{
  pnpm install --frozen-lockfile
  pnpm --filter @backline/protocol build
  pnpm --filter @backline/server-sdk build
  pnpm --filter @backline/client-sdk build
} >&2
