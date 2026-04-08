import { Hono } from "hono"
import { getUserId } from "~/lib/auth"
import type { Env } from "~/lib/types"
import { createDb } from "~/lib/db"

const apps = new Hono<{ Bindings: Env }>()

apps.get("/", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const orgId = c.req.query("org_id")
  if (!orgId) return c.json({ error: "org_id required" }, 400)

  const db = createDb(c.env.APP_DB)
  const rows = await db
    .selectFrom("apps")
    .selectAll()
    .where("org_id", "=", orgId)
    .where("status", "=", "active")
    .orderBy("created_at", "desc")
    .execute()

  return c.json(rows)
})

apps.get("/:id", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const db = createDb(c.env.APP_DB)
  const row = await db
    .selectFrom("apps")
    .selectAll()
    .where("id", "=", c.req.param("id"))
    .executeTakeFirst()

  if (!row) return c.json({ error: "not found" }, 404)
  return c.json(row)
})

apps.get("/:id/skills", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const db = createDb(c.env.APP_DB)
  const rows = await db
    .selectFrom("app_skills")
    .selectAll()
    .where("app_id", "=", c.req.param("id"))
    .where("enabled", "=", 1)
    .orderBy("sort_order")
    .execute()

  return c.json(rows)
})

apps.post("/", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const body = await c.req.json<{
    org_id: string
    slug: string
    name: string
    description?: string
    system_prompt?: string
    model?: string
  }>()

  const id = crypto.randomUUID()
  const now = Date.now()
  const db = createDb(c.env.APP_DB)

  await db
    .insertInto("apps")
    .values({
      id,
      org_id: body.org_id,
      slug: body.slug,
      name: body.name,
      description: body.description ?? null,
      system_prompt: body.system_prompt ?? null,
      model: body.model ?? null,
      status: "active",
      created_at: now,
      updated_at: now,
    })
    .execute()

  return c.json({ id }, 201)
})

apps.patch("/:id", async (c) => {
  const userId = getUserId(c)
  if (!userId) return c.json({ error: "unauthorized" }, 401)

  const db = createDb(c.env.APP_DB)
  const existing = await db.selectFrom("apps").selectAll().where("id", "=", c.req.param("id")).executeTakeFirst()
  if (!existing) return c.json({ error: "not found" }, 404)

  const body = await c.req.json<{
    name?: string
    description?: string
    system_prompt?: string
    model?: string | null
  }>()

  await db
    .updateTable("apps")
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.system_prompt !== undefined && { system_prompt: body.system_prompt }),
      ...(body.model !== undefined && { model: body.model }),
      updated_at: Date.now(),
    })
    .where("id", "=", c.req.param("id"))
    .execute()

  return c.json({ ok: true })
})

export default apps
