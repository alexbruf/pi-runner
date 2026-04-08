import { Hono } from "hono"
import { getUserId } from "~/lib/auth"
import { createDb, createChat, getChat, getMessages, saveMessage } from "~/lib/db"
import type { Env } from "~/lib/types"

const chats = new Hono<{ Bindings: Env }>()

chats.get("/", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const appId = c.req.query("app_id")
  if (!appId) return c.json({ error: "app_id required" }, 400)

  const db = createDb(c.env.APP_DB)
  const rows = await db
    .selectFrom("chats")
    .selectAll()
    .where("app_id", "=", appId)
    .where("status", "=", "active")
    .orderBy("created_at", "desc")
    .execute()

  return c.json(rows)
})

chats.get("/:id", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const db = createDb(c.env.APP_DB)
  const chat = await getChat(db, c.req.param("id"))
  if (!chat) return c.json({ error: "not found" }, 404)
  return c.json(chat)
})

chats.post("/", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const body = await c.req.json<{ app_id: string; org_id: string; title?: string }>()

  const id = crypto.randomUUID()
  const now = Date.now()
  const db = createDb(c.env.APP_DB)

  await createChat(db, {
    id,
    org_id: body.org_id,
    app_id: body.app_id,
    created_by: userId,
    title: body.title ?? null,
    status: "active",
    created_at: now,
    updated_at: now,
  })

  return c.json({ id }, 201)
})

chats.post("/:id/messages", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const chatId = c.req.param("id")
  const { content, role } = await c.req.json<{ content: string; role?: string }>()

  const db = createDb(c.env.APP_DB)
  const chat = await getChat(db, chatId)
  if (!chat) return c.json({ error: "chat not found" }, 404)

  const id = crypto.randomUUID()
  await saveMessage(db, {
    id,
    chat_id: chatId,
    role: role === "assistant" ? "assistant" : "user",
    content,
    created_at: Date.now(),
  })

  return c.json({ id }, 201)
})

chats.get("/:id/messages", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const db = createDb(c.env.APP_DB)
  const messages = await getMessages(db, c.req.param("id"))
  return c.json(messages)
})

chats.delete("/:id", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const db = createDb(c.env.APP_DB)
  const chat = await getChat(db, c.req.param("id"))
  if (!chat) return c.json({ error: "not found" }, 404)

  await db
    .updateTable("chats")
    .set({ status: "deleted", updated_at: Date.now() })
    .where("id", "=", c.req.param("id"))
    .execute()

  return c.json({ ok: true })
})

export default chats
