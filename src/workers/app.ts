import { Hono } from "hono"
import { cors } from "hono/cors"
import { clerkMiddleware } from "@hono/clerk-auth"
import { createRequestHandler } from "react-router"
import appsRoute from "~/api/apps"
import chatsRoute from "~/api/chats"
import sandboxRoute from "~/api/sandbox"
import { getUserId, getOrgId } from "~/lib/auth"
import type { Env } from "~/lib/types"
import { SandboxDO } from "~/durable-objects/sandbox"

// Re-export Durable Object classes so wrangler can find them
export { SandboxDO as Sandbox }

const app = new Hono<{ Bindings: Env }>()

app.use("*", cors())

// Conditionally apply Clerk — skipped in dev when CLERK_SECRET_KEY is not set
app.use("*", async (c, next) => {
  if (c.env.CLERK_SECRET_KEY) {
    return clerkMiddleware()(c, next)
  }
  return next()
})

app.get("/api/me", (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)
  return c.json({ user_id: userId, org_id: getOrgId(c) })
})

app.route("/api/apps", appsRoute)
app.route("/api/chats", chatsRoute)
app.route("/api/sandbox", sandboxRoute)

// LLM proxy — browser Agent calls here, server adds the real API key
app.all("/api/llm/*", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const path = c.req.path.replace("/api/llm", "")
  const targetUrl = `https://openrouter.ai/api/v1${path}`

  const headers = new Headers(c.req.raw.headers)
  headers.delete("host")
  headers.set("Authorization", `Bearer ${c.env.OPENROUTER_API_KEY}`)

  const res = await fetch(targetUrl, {
    method: c.req.method,
    headers,
    body: c.req.raw.body,
  })

  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": res.headers.get("content-type") || "application/json" },
  })
})

app.get("/health", (c) => c.json({ ok: true, dev: !c.env.CLERK_SECRET_KEY }))

// React Router SSR catch-all
const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build" as string),
  "production"
)

app.all("*", async (c) => {
  return requestHandler(c.req.raw)
})

export default {
  fetch: app.fetch.bind(app),
} satisfies ExportedHandler<Env>
