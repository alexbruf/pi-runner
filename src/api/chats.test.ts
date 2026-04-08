import { describe, it, expect, vi } from "vitest"
import { Hono } from "hono"
import type { Env } from "~/lib/types"
import type { Sandbox } from "@cloudflare/sandbox"

// Mock heavy dependencies before importing the route
vi.mock("~/lib/db", () => ({
  createDb: vi.fn(() => ({})),
  createChat: vi.fn().mockResolvedValue(undefined),
  getChat: vi.fn().mockResolvedValue({
    id: "chat-1",
    org_id: "org-1",
    app_id: "app-1",
    created_by: "user-1",
    title: null,
    status: "active",
    sandbox_id: null,
    created_at: 1000,
    updated_at: 1000,
  }),
  getMessages: vi.fn().mockResolvedValue([]),
  saveMessage: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@hono/clerk-auth", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => next(),
  getAuth: () => ({ userId: "user-1" }),
}))

// Default: authenticated. Override in individual tests via mockReturnValueOnce.
const mockGetUserId = vi.fn().mockReturnValue("user-1")
vi.mock("~/lib/auth", () => ({
  getUserId: (...args: unknown[]) => mockGetUserId(...args),
}))

// Minimal mock env
const mockEnv: Env = {
  APP_DB: {} as D1Database,
  Sandbox: {} as DurableObjectNamespace<Sandbox>,
  OPENROUTER_API_KEY: "",
  CLERK_SECRET_KEY: "",
  CLERK_PUBLISHABLE_KEY: "",
}

describe("POST /api/chats", () => {
  it("creates a chat and returns id", async () => {
    const { default: chatsRoute } = await import("./chats")
    const app = new Hono<{ Bindings: Env }>()
    app.route("/api/chats", chatsRoute)

    const res = await app.request(
      "/api/chats",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ app_id: "app-1", org_id: "org-1" }),
      },
      mockEnv
    )

    expect(res.status).toBe(201)
    const body = (await res.json()) as { id: string }
    expect(typeof body.id).toBe("string")
  })
})

describe("POST /api/chats/:id/messages", () => {
  it("saves user message and returns id (agent runs via WebSocket in AgentDO)", async () => {
    const { default: chatsRoute } = await import("./chats")
    const app = new Hono<{ Bindings: Env }>()
    app.route("/api/chats", chatsRoute)

    const res = await app.request(
      "/api/chats/chat-1/messages",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "hi" }),
      },
      mockEnv
    )

    expect(res.status).toBe(201)
    const body = (await res.json()) as { id: string }
    expect(typeof body.id).toBe("string")
  })
})

describe("auth rejection", () => {
  it("POST /api/chats returns 401 when unauthenticated", async () => {
    mockGetUserId.mockReturnValueOnce(null)
    const { default: chatsRoute } = await import("./chats")
    const app = new Hono<{ Bindings: Env }>()
    app.route("/api/chats", chatsRoute)

    const res = await app.request(
      "/api/chats",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ app_id: "app-1", org_id: "org-1" }),
      },
      mockEnv
    )

    expect(res.status).toBe(401)
    const body = (await res.json()) as { error: string }
    expect(body.error).toBe("unauthorized")
  })

  it("POST /api/chats/:id/messages returns 401 when unauthenticated", async () => {
    mockGetUserId.mockReturnValueOnce(null)
    const { default: chatsRoute } = await import("./chats")
    const app = new Hono<{ Bindings: Env }>()
    app.route("/api/chats", chatsRoute)

    const res = await app.request(
      "/api/chats/chat-1/messages",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "hi" }),
      },
      mockEnv
    )

    expect(res.status).toBe(401)
  })
})
