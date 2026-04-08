import { Hono } from "hono"
import { getUserId } from "~/lib/auth"
import type { Env } from "~/lib/types"

const sandbox = new Hono<{ Bindings: Env }>()

sandbox.post("/exec", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const { chat_id, tool, args } = await c.req.json<{
    chat_id: string
    tool: string
    args: unknown
  }>()

  try {
    const id = c.env.Sandbox.idFromName(chat_id)
    const stub = c.env.Sandbox.get(id)
    const res = await stub.fetch("http://do/exec", {
      method: "POST",
      body: JSON.stringify({ tool, args }),
      headers: { "content-type": "application/json" },
    })
    return c.json(await res.json())
  } catch {
    return c.json({ error: "sandbox exec failed" }, 500)
  }
})

export default sandbox
