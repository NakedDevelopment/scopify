#!/bin/bash
set -e
pnpm install --frozen-lockfile
# drizzle-kit push throws when DATABASE_URL is empty. A fresh Repl has no
# database, and the mirror stays off, so skip the push instead of failing import.
if [ -n "${DATABASE_URL:-}" ]; then
  pnpm --filter db push
else
  echo "DATABASE_URL is empty; skipping pnpm --filter db push"
fi
PORT=24874 BASE_PATH=/architect/ pnpm --filter @workspace/scopify-architect run build
