#!/bin/bash
set -e
pnpm install --frozen-lockfile
pnpm --filter db push
PORT=24874 BASE_PATH=/architect/ pnpm --filter @workspace/scopify-architect run build
