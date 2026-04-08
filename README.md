# pi-runner

A lightweight, fork-friendly template for building multi-skill AI agent applications on Cloudflare Workers.

**~1,070 lines of source code.** Powered by [pi-mono](https://github.com/badlogic/pi-mono) (`pi-agent-core` + `pi-web-ui`), Cloudflare Sandbox containers, D1, and React Router v7 SSR.

## What it is

- **Chat UI** — [pi-web-ui](https://github.com/badlogic/pi-mono/tree/main/packages/web-ui) `<chat-panel>` web component (markdown, streaming, tool visualization, file uploads, model selector — all free)
- **Agent** — runs client-side via `@mariozechner/pi-agent-core`; LLM calls proxied server-side so API keys stay private
- **Tools** — hardcoded in `src/lib/tools.ts`; execute in an isolated Cloudflare Sandbox container per chat
- **Skills** — `SKILL.md` files (Anthropic Agent Skills format) baked into the Sandbox image; agent reads them at runtime via `bash`/`read_file`
- **Persistence** — D1 via Kysely; full message round-trip (save on `turn_end`, restore on page load)
- **Auth** — Clerk (optional — dev mode bypasses via `DEV_USER_ID`)

## Architecture

```
Browser                                          Cloudflare Worker
┌─────────────────────────┐                     ┌──────────────────────┐
│ <chat-panel>            │                     │  Hono router         │
│   │                     │                     │                      │
│   └─ Agent (pi-core) ───┼─── POST /api/llm ──>│  LLM proxy (adds     │
│       │                 │                     │  OpenRouter key)     │
│       │                 │                     │     │                │
│       │                 │                     │     ▼                │
│       │                 │                     │  OpenRouter API      │
│       │                 │                     │                      │
│       └─ tool call ─────┼─ POST /api/sandbox/─>│  Sandbox DO          │
│                         │      exec           │   (containerized     │
│                         │                     │    tool execution)   │
│   persist messages ─────┼─ POST /api/chats/──>│  D1 (Kysely)         │
│                         │      :id/messages   │                      │
└─────────────────────────┘                     └──────────────────────┘
```

## Setup

Prereqs: [Bun](https://bun.sh), a Cloudflare account, an OpenRouter API key.

```bash
# 1. Clone + install
git clone https://github.com/<you>/pi-runner
cd pi-runner
bun install

# 2. Create a local D1 database
bunx wrangler d1 create pi-runner-db
# Copy the printed database_id into wrangler.jsonc → d1_databases[0].database_id

# 3. Apply schema + seed
bunx wrangler d1 execute pi-runner-db --local --file=src/lib/db/schema.sql
bunx wrangler d1 execute pi-runner-db --local --file=src/lib/db/seed.sql

# 4. Configure secrets
cp .env.example .dev.vars
# Edit .dev.vars and set OPENROUTER_API_KEY

# 5. Run it
bun run dev
# Visit http://localhost:5173
```

## Adding a skill

Skills are markdown files — they tell the agent *how to behave* and *which tools to use*. Follow the [Anthropic Agent Skills format](https://docs.claude.com/en/docs/agents-and-tools/agent-skills).

Create `skills/my-skill/SKILL.md`:

```markdown
---
name: my-skill
description: When to invoke this skill and what it does
---

# My Skill

Detailed instructions for the agent, only loaded when the skill is referenced.
Use bash to read files, run scripts, or coordinate multiple tools.
```

On the next build, the skill is:
1. Auto-discovered from `skills/*/SKILL.md` via `import.meta.glob`
2. Its frontmatter (`name` + `description`) injected into the system prompt
3. Copied into the Sandbox container so the agent can `cat /app/skills/my-skill/SKILL.md` for the full body

## Adding a tool

Tools are real code executed in the Sandbox. They rarely change per project.

1. Add the schema to `src/lib/tools.ts`:
   ```ts
   export const TOOLS: ToolDef[] = [
     // ... existing tools
     {
       name: "my_tool",
       description: "What it does",
       parameters: { type: "object", properties: { ... }, required: [...] },
     },
   ]
   ```

2. Add the handler in `tools/my-tool/index.ts`:
   ```ts
   import type { SkillContext } from "../types.js"
   export const tools = {
     my_tool: async (input: { ... }, ctx: SkillContext) => { ... },
   }
   ```

3. Wire it up in `sandbox/executor.ts`:
   ```ts
   import { tools as myTools } from "./tools/my-tool/index.js"
   const allTools = { ...webSearchTools, ...fileManagerTools, ...myTools }
   ```

4. Rebuild the Sandbox container (happens automatically on `wrangler deploy`).

## Project structure

```
src/
  workers/app.ts            — Hono entry, LLM proxy, SSR catch-all
  api/                      — REST routes (apps, chats, sandbox)
  durable-objects/sandbox.ts — thin wrapper bumping sleepAfter to 30m
  lib/
    auth.ts                 — Clerk + dev bypass
    db/                     — Kysely + D1 + schema + seed
    tools.ts                — base tool schemas (hardcoded)
    agent/context.ts        — builds system prompt from tools + skill frontmatter
    types.ts                — shared domain types
  routes/
    _index.tsx              — app list / new chat
    chat.$chatId.tsx        — pi-web-ui ChatPanel mount + persistence
tools/
  web-search/index.ts       — tool handler (runs in Sandbox)
  file-manager/index.ts     — tool handler (runs in Sandbox)
  types.ts                  — SkillContext interface
skills/
  demo-assistant/SKILL.md   — example skill (swap per template)
sandbox/
  Dockerfile                — bakes tools/ and skills/ into image
  executor.ts               — dispatches tool calls by name
e2e/app.spec.ts             — Playwright tests (no mocks)
```

## Commands

| Command | What it does |
|---|---|
| `bun run dev` | Local dev server at http://localhost:5173 |
| `bun run typecheck` | Run tsc + wrangler types + react-router typegen |
| `bun run test` | Unit tests (Vitest) |
| `bun run test:e2e` | Playwright tests (needs dev server + seeded DB) |
| `bun run build` | Production build |
| `bun run deploy` | Build + `wrangler deploy` |

## Tests

- **20 unit tests** (`src/**/*.test.ts`) — cover context, db queries, api routes with spy mocks
- **13 e2e tests** (`e2e/app.spec.ts`) — no mocks, hit real D1 + real OpenRouter API (skipped when `OPENROUTER_API_KEY` is unset)

## License

MIT — see [LICENSE](./LICENSE).
