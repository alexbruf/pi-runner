# Agent-in-Durable-Object WebSocket Refactor

Replace the current Worker-side streaming agent with one that runs inside a
Durable Object connected to the browser over a persistent WebSocket.

---

## Why

| Problem (current)                       | Fix (DO + WebSocket)                          |
|-----------------------------------------|-----------------------------------------------|
| Agent loop runs in Worker (30 s limit)  | Runs in DO — no timeout for IO-bound work     |
| Refresh kills in-progress generation    | DO keeps running; client reconnects           |
| Tool call = 3 network hops             | DO-to-DO call (Sandbox is co-tenant)          |
| No background tasks                     | Agent fires and client disconnects safely     |

---

## Architecture

```
Browser
 └─ WebSocket  ws://.../api/chats/:id/ws
      └─ AgentDO  (one per chat, keyed by chatId)
            ├─ agentLoop (pi-agent-core)
            │     └─ LLM calls: fetch() → OpenRouter   (outbound, IO, no CPU cost)
            ├─ tool dispatch → SandboxDO.fetch('/exec') (DO-to-DO call)
            └─ message persistence → env.APP_DB (D1)

Worker (thin)
 ├─ all existing /api/* routes unchanged
 ├─ GET /api/chats/:id/ws  → WebSocket upgrade → AgentDO
 └─ POST /api/chats/:id/messages → save user msg, return { id }  (no more streaming)
```

---

## WebSocket Protocol

### Client → Server

```ts
{ type: "user_message"; content: string }
{ type: "abort" }
```

### Server → Client

```ts
{ type: "history"; messages: Array<{ id: string; role: string; content: string; created_at: number }> }
{ type: "agent_start" }
{ type: "text_delta"; delta: string }
{ type: "tool_start"; toolCallId: string; toolName: string; args: unknown }
{ type: "tool_end";   toolCallId: string; toolName: string; result: unknown; isError: boolean }
{ type: "turn_end" }
{ type: "agent_end" }
{ type: "error"; message: string }
```

On connect the server immediately sends `history` with all persisted messages for the chat,
then streams any in-progress events if the agent is already running.

---

## Files to Create / Modify

### CREATE `src/durable-objects/agent.ts`

A Cloudflare Durable Object that:

1. Extends `DurableObject` from `"cloudflare:workers"`.
2. In `fetch(request)`:
   - If `Upgrade: websocket`, call `this.ctx.acceptWebSocket(server)` (hibernation API),
     return `new Response(null, { status: 101, webSocket: client })`.
3. In `webSocketMessage(ws, raw)`:
   - Parse JSON.
   - `{ type: "user_message", content }` → call `this.runAgent(ws, chatId, content)`.
   - `{ type: "abort" }` → set `this.abortController?.abort()`.
4. `webSocketClose(ws)` → no-op (agent keeps running after disconnect).
5. In `runAgent(ws, chatId, content)`:
   - Load `chatId` from `this.ctx.storage.get("chatId")` (stored on first message).
   - Use `createDb(this.env.APP_DB)` to load app, skills, history.
   - Build `AgentTool[]` — `execute` calls `this.execTool(chatId, toolName, params)`.
   - Build `AgentContext` with history as `AgentMessage[]`.
   - Get `model = getModel("openrouter", "anthropic/claude-sonnet-4.6")`.
   - Create `AbortController`, store as `this.abortController`.
   - `for await (const event of agentLoop([userMsg], context, config, abortController.signal))`:
     - `agent_start` → `send({ type: "agent_start" })`
     - `message_update` + `text_delta` → `send({ type: "text_delta", delta })`
     - `tool_execution_start` → `send({ type: "tool_start", ... })`
     - `tool_execution_end` → log to D1, `send({ type: "tool_end", ... })`
     - `turn_end` → save assistant message to D1, `send({ type: "turn_end" })`
     - `agent_end` → `send({ type: "agent_end" })`
   - Wrap in try/catch; on error `send({ type: "error", message })`.
   - `send` helper: `for (const ws of this.ctx.getWebSockets()) ws.send(JSON.stringify(event))`.
6. In `execTool(chatId, toolName, params)`:
   - `const id = this.env.Sandbox.idFromName(chatId)`
   - `const stub = this.env.Sandbox.get(id)`
   - `const res = await stub.fetch("http://do/exec", { method: "POST", body: JSON.stringify({ tool: toolName, args: params }) })`
   - Return `await res.json()`.
7. On `fetch()` for non-WebSocket (e.g. `GET /history`):
   - Load messages from D1 and return JSON.
8. On WebSocket connect, immediately send `history` with all messages from D1.
   Also store `chatId` in DO storage from the URL path.

Extract `chatId` from the incoming request URL path (e.g. `/api/chats/CHATID/ws`).

**Important TypeScript details:**
- Import: `import { DurableObject } from "cloudflare:workers"`
- `this.ctx` is `DurableObjectState` (from base class)
- `this.env` is `Env` (from base class)
- `webSocketMessage` and `webSocketClose` are methods on the class (DO hibernation API)
- The `send` helper must iterate `this.ctx.getWebSockets()` so hibernated sessions also receive events

---

### MODIFY `src/workers/app.ts`

Export `AgentDO` from `src/durable-objects/agent.ts`:
```ts
export { Sandbox } from "@cloudflare/sandbox"
export { AgentDO } from "~/durable-objects/agent"
```

Add the WebSocket upgrade route (before the React Router catch-all):
```ts
app.get("/api/chats/:id/ws", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const chatId = c.req.param("id")
  const id = c.env.AgentDO.idFromName(chatId)
  const stub = c.env.AgentDO.get(id)
  return stub.fetch(c.req.raw)
})
```

---

### MODIFY `src/api/chats.ts`

Change `POST /api/chats/:id/messages` from a streaming agent call to a simple
message-save endpoint that just persists the user message and returns `{ id }`.
Remove all `streamText`, `runAgentTurn`, and `bootSandbox` calls from this handler.
The agent is now triggered by the WebSocket `user_message` event in the DO.

Keep everything else (GET /, GET /:id, POST /) unchanged.

---

### MODIFY `src/api/sandbox.ts`

Add `POST /exec` inside the DO itself (handled in `AgentDO.fetch`).
Also add a Worker-level `POST /api/sandbox/exec` endpoint for any future
direct tool dispatch needs:

```ts
sandbox.post("/exec", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const { chat_id, tool, args } = await c.req.json<{
    chat_id: string
    tool: string
    args: unknown
  }>()

  const id = c.env.Sandbox.idFromName(chat_id)
  const stub = c.env.Sandbox.get(id)
  const res = await stub.fetch("http://do/exec", {
    method: "POST",
    body: JSON.stringify({ tool, args }),
  })
  return c.json(await res.json())
})
```

---

### MODIFY `wrangler.jsonc`

Add `AgentDO` binding and migration:

```jsonc
"durable_objects": {
  "bindings": [
    { "name": "Sandbox",  "class_name": "Sandbox"  },
    { "name": "AgentDO", "class_name": "AgentDO"  }
  ]
},
"migrations": [
  { "tag": "v1", "new_sqlite_classes": ["Sandbox"] },
  { "tag": "v2", "new_classes": ["AgentDO"] }
]
```

Also add `AgentDO` to `worker-configuration.d.ts` regeneration by running
`bun run cf-typegen` after the wrangler change.

---

### MODIFY `src/lib/types.ts`

Add `AgentDO` to the `Env` interface:
```ts
AgentDO: DurableObjectNamespace
```

---

### MODIFY `src/routes/chat.$chatId.tsx`

Replace the `fetch`-based streaming with a WebSocket connection.

On mount:
```ts
const ws = new WebSocket(`ws://${location.host}/api/chats/${chatId}/ws`)
```

Handle incoming messages:
- `history` → `setMessages(event.messages)`
- `agent_start` → `setStreaming(true)`, append empty assistant bubble
- `text_delta` → append delta to current assistant bubble
- `turn_end` → nothing (message already appended)
- `agent_end` → `setStreaming(false)`
- `error` → append error text to assistant bubble, `setStreaming(false)`
- `tool_start` → optional: show tool-in-progress indicator
- `tool_end` → optional: update tool indicator

Send message:
```ts
ws.send(JSON.stringify({ type: "user_message", content }))
```

On unmount / navigation away:
```ts
ws.close()
```

Keep the existing sidebar (Files / Drive, Capabilities) unchanged.

Remove the old `fetch("/api/chats/:id/messages")` POST call.

---

### MODIFY `src/lib/agent/runtime.ts`

This file is **no longer used by the Worker or the chat route**.
Keep it but it will only be used by the AgentDO internally.
Move `runAgentTurn` to a helper that `AgentDO` calls directly — or inline
the agent logic in `AgentDO` and delete `runtime.ts` to avoid confusion.
Prefer deleting `runtime.ts` and inlining the logic in `AgentDO` to keep things clear.

---

### MODIFY `e2e/app.spec.ts`

Update the "sending a message gets a real agent response" test to use WebSocket:

```ts
test("sends a message via WebSocket and receives agent response", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New Chat" }).first().click()
  await expect(page).toHaveURL(/\/chat\//)

  await page.getByPlaceholder("Message...").fill("Reply with exactly the word: PONG")
  await page.getByRole("button", { name: "Send" }).click()

  // Wait for streaming to finish
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled({ timeout: 30_000 })

  const assistantMessages = page.locator(".bg-muted")
  await expect(assistantMessages.first()).toBeVisible()
  const text = await assistantMessages.first().innerText()
  expect(text.trim().length).toBeGreaterThan(0)
  expect(text).not.toContain("[Error:")
  expect(text.toUpperCase()).toContain("PONG")
})
```

Also update the API test for `POST /api/chats/:id/messages` — it now just saves
the user message and returns `{ id }` rather than streaming a response.

---

## Milestones (in order)

### MILESTONE 1 — Wrangler + types
- Add `AgentDO` to `wrangler.jsonc` (bindings + migrations)
- Run `bun run cf-typegen` to regenerate `worker-configuration.d.ts`
- Add `AgentDO: DurableObjectNamespace` to `src/lib/types.ts`

### MILESTONE 2 — AgentDO
- Create `src/durable-objects/agent.ts`
- Implement WebSocket accept with hibernation
- On connect: send `history` from D1
- On `user_message`: run `agentLoop`, stream events to all connected sockets
- On `abort`: cancel the AbortController
- Tool execution via DO-to-DO Sandbox call
- Export from `src/workers/app.ts`

### MILESTONE 3 — Worker WebSocket route
- Add `GET /api/chats/:id/ws` to `src/workers/app.ts` (upgrades to AgentDO)
- Simplify `POST /api/chats/:id/messages` to just save user message + return `{ id }`
- Delete `src/lib/agent/runtime.ts`

### MILESTONE 4 — Client WebSocket
- Rewrite `src/routes/chat.$chatId.tsx` to use WebSocket
- Handle all protocol events
- Reconnect on mount (history replayed automatically by server)

### MILESTONE 5 — Tests
- Update `e2e/app.spec.ts` for WebSocket flow
- Update `src/api/chats.test.ts` for simplified messages endpoint
- Run `bun run test` (unit) and `bun run test:e2e` (e2e against live dev server)

### MILESTONE 6 — Verify
- `bun run typecheck` exits 0
- `bun run test` exits 0
- `bun run build` exits 0
- `bun run test:e2e` exits 0 (requires dev server + OPENROUTER_API_KEY)

Output `<promise>SHIP IT</promise>` only when all four commands exit 0.

---

## Key Invariants

- **One AgentDO per chat** — keyed by `chatId` via `idFromName(chatId)`
- **D1 is the source of truth for messages** — not DO storage
- **WebSocket hibernation** — always use `this.ctx.acceptWebSocket()`, never `state.acceptWebSocket()`
- **All DO-to-DO calls use internal URLs** — `stub.fetch("http://do/exec", ...)` (any hostname works)
- **API key never sent to browser** — OpenRouter key stays in DO env, LLM calls are outbound from DO
- **Worker stays thin** — no agent logic in Worker, just auth + routing to AgentDO
