#!/usr/bin/env bash
# First-time setup for pi-runner.
# Creates the local D1 database, applies the schema and seed, and copies env vars.
set -euo pipefail

cd "$(dirname "$0")/.."

echo "→ Applying schema to local D1…"
bunx wrangler d1 execute pi-runner-db --local --file=src/lib/db/schema.sql

echo "→ Seeding local D1…"
bunx wrangler d1 execute pi-runner-db --local --file=src/lib/db/seed.sql

if [ ! -f .dev.vars ]; then
  echo "→ Creating .dev.vars from .env.example…"
  cp .env.example .dev.vars
  echo ""
  echo "⚠️  Edit .dev.vars and set OPENROUTER_API_KEY before running 'bun run dev'"
fi

echo ""
echo "✓ Setup complete. Next steps:"
echo "  1. Edit .dev.vars and set OPENROUTER_API_KEY"
echo "  2. bun run dev"
