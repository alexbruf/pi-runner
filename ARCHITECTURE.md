# Architecture Spec: Multi-Skill Agent Platform

---

## Mental Model

The platform has five first-class concepts:

| Concept | What it is |
|---|---|
| **App** | A branded agent product — has a name, system prompt, and a bundle of skills |
| **Skill** | An internal capability the agent can invoke — a tool, workflow, or integration |
| **Chat** | A conversation session tied to an app |
| **Sandbox** | An isolated execution environment spawned per chat |
| **Drive** | Persistent file workspace scoped to a chat |

The user talks to an **App**. The App runs an **Agent**. The Agent has access to a **Skill Bundle**. Per chat, a **Sandbox** is booted and a **Drive** is mounted. The agent decides which skills to use.

The user never selects a skill. The agent does.

---

## Data Model

### `orgs`
```sql
create table orgs (
  id         text primary key,
  slug       text not null unique,
  name       text not null,
  created_at integer not null
);
```

### `apps`
```sql
create table apps (
  id            text primary key,
  org_id        text not null references orgs(id),
  slug          text not null,
  name          text not null,
  description   text,
  system_prompt text,
  status        text not null default 'active',
  created_at    integer not null,
  updated_at    integer not null,
  unique(org_id, slug)
);
```

### `app_skills`

Skills bundled into an app. The agent can see all enabled skills for its app.

```sql
create table app_skills (
  id          text primary key,
  app_id      text not null references apps(id),
  slug        text not null,
  label       text not null,
  description text,
  enabled     integer not null default 1,
  sort_order  integer not null default 0,
  created_at  integer not null,
  unique(app_id, slug)
);
```

### `chats`

No `skill_slug`. Chats belong to an app.

```sql
create table chats (
  id          text primary key,
  org_id      text not null references orgs(id),
  app_id      text not null references apps(id),
  created_by  text not null,
  title       text,
  status      text not null default 'active',
  sandbox_id  text,
  created_at  integer not null,
  updated_at  integer not null
);
```

### `messages`
```sql
create table messages (
  id         text primary key,
  chat_id    text not null references chats(id),
  role       text not null,
  content    text not null,
  created_at integer not null
);
```

### `chat_skill_calls` (observability)
```sql
create table chat_skill_calls (
  id          text primary key,
  chat_id     text not null references chats(id),
  message_id  text references messages(id),
  skill_slug  text not null,
  input       text,
  output      text,
  duration_ms integer,
  created_at  integer not null
);
```

### `users`
```sql
create table users (
  id         text primary key,
  org_id     text not null references orgs(id),
  email      text not null unique,
  name       text,
  role       text not null default 'member',
  created_at integer not null
);
```

---

## Repo Structure

```text
.
├── app/                    # Frontend — React/Vite UI
│   ├── routes/
│   │   ├── chat.$chatId/
│   │   ├── apps/
│   │   └── settings/
│   └── components/
│
├── worker/                 # Cloudflare Worker — API + agent loop
│   ├── routes/
│   │   ├── chats.ts
│   │   ├── messages.ts
│   │   ├── apps.ts
│   │   └── sandbox.ts
│   ├── agent/
│   │   ├── runtime.ts      # builds tool list, runs agent loop, streams
│   │   ├── dispatch.ts     # routes tool calls → sandbox.exec()
│   │   └── context.ts      # injects system prompt + skill manifests
│   └── db/
│
├── sandbox/                # Container image — bakes in skill bundle
│   ├── Dockerfile
│   └── executor.ts         # stdin → tool dispatch, runs inside container
│
├── skills/                 # All skills — available to any app
│   ├── skill-a/
│   │   ├── manifest.json
│   │   ├── index.ts
│   │   └── tools/
│   ├── skill-b/
│   │   ├── manifest.json
│   │   └── index.ts
│   └── skill-c/
│       ├── manifest.json
│       └── index.ts
│
└── wrangler.jsonc
```

All skills live in the same repo. The Docker image bakes them in at `wrangler deploy`. The agent's tool list is filtered at runtime from `app_skills`.

---

## Skill Contract

Each skill exports a `manifest.json` and an `index.ts`.

### `manifest.json`
```json
{
  "slug": "web-search",
  "label": "Web Search",
  "description": "Search the web and return structured results",
  "version": "1.0.0",
  "tools": [
    {
      "name": "search_web",
      "description": "Search the web for a query",
      "input_schema": {
        "type": "object",
        "properties": {
          "query": { "type": "string" },
          "max_results": { "type": "number", "default": 5 }
        },
        "required": ["query"]
      }
    }
  ]
}
```

### `index.ts`
```ts
export const tools = {
  search_web: async (input: { query: string; max_results?: number }, ctx: SkillContext) => {
    // implementation
    return { results: [] }
  }
}
```

### `SkillContext`
```ts
interface SkillContext {
  chat_id: string
  app_id: string
  org_id: string
  drive: {
    read: (path: string) => Promise<string>
    write: (path: string, data: string) => Promise<void>
  }
  log: (entry: object) => void
}
```

Skills are pure tool implementations. They don't manage state, route requests, or know about the agent loop.

---

## Agent Runtime

The agent runtime is constructed per-chat. On each turn:

1. Load `app` — get `system_prompt`
2. Load `app_skills` where `app_id = app.id AND enabled = 1`
3. For each enabled skill, load its `manifest.json` and extract `tools`
4. Build the full tool list for the API call
5. Run the agent loop — stream response, handle tool calls, route to sandbox executor
6. Log each tool call to `chat_skill_calls`

```ts
// worker/agent/runtime.ts
import { getSandbox } from '@cloudflare/sandbox'

async function buildToolList(appId: string): Promise<Tool[]> {
  const appSkills = await db.query(
    `select slug from app_skills where app_id = ? and enabled = 1`,
    [appId]
  )
  const tools: Tool[] = []
  for (const { slug } of appSkills) {
    const manifest = await loadSkillManifest(slug)
    tools.push(...manifest.tools)
  }
  return tools
}

async function runAgentTurn(env: Env, chat: Chat, userMessage: string) {
  const app = await db.getApp(chat.app_id)
  const tools = await buildToolList(app.id)
  const messages = await db.getMessages(chat.id)

  const stream = await claude.messages.stream({
    model: 'claude-opus-4-6',
    system: app.system_prompt,
    messages: [...messages, { role: 'user', content: userMessage }],
    tools,
  })

  for await (const event of stream) {
    if (event.type === 'tool_use') {
      const result = await dispatchToolCall(env, chat.id, event.name, event.input)
      // feed result back into loop
    }
    yield event
  }
}
```

---

## Sandbox: Cloudflare Sandbox

### Requirements

- Workers **Paid plan**
- Docker running locally for `wrangler deploy`
- `bun add @cloudflare/sandbox`

### `wrangler.jsonc`

```jsonc
{
  "name": "pi-runner-worker",
  "main": "worker/index.ts",
  "compatibility_date": "2025-01-01",

  "containers": [
    {
      "class_name": "Sandbox",
      "image": "./sandbox",
      "instance_type": "lite",
      "max_instances": 50
    }
  ],

  "durable_objects": {
    "bindings": [
      {
        "name": "Sandbox",
        "class_name": "Sandbox"
      }
    ]
  },

  "migrations": [
    {
      "tag": "v1",
      "new_sqlite_classes": ["Sandbox"]
    }
  ]
}
```

### `sandbox/Dockerfile`

```dockerfile
FROM node:22-slim

WORKDIR /app

RUN npm i -g bun

# Bake skill bundle into image at deploy time
COPY skills/ ./skills/
RUN cd skills && bun install

COPY sandbox/executor.ts ./executor.ts
RUN bun build executor.ts --outfile executor.js

CMD ["bun", "run", "executor.js"]
```

Skills are baked in at `wrangler deploy`. Adding a skill requires a redeploy — same cycle as any code change.

### Boot (Worker side)

```ts
// worker/agent/dispatch.ts
import { getSandbox } from '@cloudflare/sandbox'

export async function bootSandbox(env: Env, chatId: string) {
  // idempotent — returns existing instance if already running
  const sandbox = getSandbox(env.Sandbox, chatId)

  await sandbox.mkdir('/app/drive/uploads', { recursive: true })
  await sandbox.mkdir('/app/drive/outputs', { recursive: true })
  await sandbox.mkdir('/app/drive/state', { recursive: true })

  return sandbox
}

export async function dispatchToolCall(
  env: Env,
  chatId: string,
  toolName: string,
  toolInput: unknown
) {
  const sandbox = getSandbox(env.Sandbox, chatId)
  const payload = JSON.stringify({ tool: toolName, input: toolInput })
  const result = await sandbox.exec(`bun run /app/executor.js`, { stdin: payload })
  return JSON.parse(result.stdout)
}
```

Instance ID is `chat_id` — one sandbox per chat, isolated via Durable Objects.

### Executor (inside container)

```ts
// sandbox/executor.ts
import { tools as skillATools } from './skills/skill-a/index.js'
import { tools as skillBTools } from './skills/skill-b/index.js'
// add more skills here as the bundle grows

const allTools = { ...skillATools, ...skillBTools }

const payload = JSON.parse(await Bun.stdin.text())
const handler = allTools[payload.tool]

if (!handler) {
  console.log(JSON.stringify({ error: `unknown tool: ${payload.tool}` }))
  process.exit(1)
}

const result = await handler(payload.input, {
  chat_id: process.env.CHAT_ID!,
  app_id: process.env.APP_ID!,
  org_id: process.env.ORG_ID!,
  drive: {
    read: (p: string) => Bun.file(`/app/drive/${p}`).text(),
    write: (p: string, data: string) => Bun.write(`/app/drive/${p}`, data),
  },
  log: (entry: object) =>
    Bun.appendFileSync(
      '/app/drive/logs/skill-calls.jsonl',
      JSON.stringify(entry) + '\n'
    ),
})

console.log(JSON.stringify(result))
```

---

## Storage Layout

```
/orgs/{org_id}/
  apps/{app_slug}/
    chats/{chat_id}/
      drive/
        uploads/
        outputs/
        state/
      logs/
        skill-calls.jsonl
      meta.json
```

Each line in `skill-calls.jsonl`:
```json
{
  "ts": 1711234567890,
  "skill": "web-search",
  "tool": "search_web",
  "input": { "query": "react router v7 loaders" },
  "output": { "results": [] },
  "duration_ms": 320
}
```

---

## UI Design

The UI never shows a skill selector. It shows a conversation interface.

```
┌─────────────────────────────────────────────┐
│  App Name                        [Settings] │
├────────────────────────┬────────────────────┤
│                        │  Files / Drive     │
│   Conversation         │  ─────────────     │
│                        │  uploads/          │
│   [user message]       │  outputs/          │
│   [assistant response] │                    │
│   [tool call trace]    │  Capabilities      │
│                        │  ─────────────     │
│                        │  • Web Search      │
│                        │  • Code Runner     │
│                        │  • File Manager    │
│                        │                    │
├────────────────────────┴────────────────────┤
│  [message input]                    [Send]  │
└─────────────────────────────────────────────┘
```

The **Capabilities** panel lists `app_skills where enabled = 1`. Informational only — no interaction.

Tool calls appear inline in the conversation as collapsible traces.

---

## Template / Deployment Philosophy

The repo is the template. To ship a new app:

1. Fork or duplicate the repo
2. Add/remove folders under `skills/`
3. Set `system_prompt` for the app in DB or config
4. Register skills in `app_skills` for the app
5. `wrangler deploy`

Nothing else changes.

---

## Key Invariants

- No `skill_slug` on `chats` — chats belong to apps, not skills
- No skill-specific storage paths — all paths are `orgs/{org}/apps/{app}/chats/{chat}/`
- No skill selection in the UI — the agent decides; the user does not
- No skill-specific sandbox boot — sandbox mounts the full enabled bundle
- No skill-specific system prompt — the app owns the system prompt; skills are tool implementations only
- Skills are stateless — they receive context, they do not hold it
- The agent is the only caller of skills — no direct user-to-skill routing
