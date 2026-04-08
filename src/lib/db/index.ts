import { Kysely } from "kysely"
import { D1Dialect } from "kysely-d1"
import type { Database } from "./types"
import type { App, AppSkill, Chat, Message } from "~/lib/types"

export function createDb(d1: D1Database) {
  return new Kysely<Database>({ dialect: new D1Dialect({ database: d1 }) })
}

export type Db = Kysely<Database>

export async function getApp(db: Db, id: string): Promise<App | null> {
  const row = await db.selectFrom("apps").selectAll().where("id", "=", id).executeTakeFirst()
  return (row as App) ?? null
}

export async function getAppSkills(db: Db, appId: string): Promise<AppSkill[]> {
  const rows = await db
    .selectFrom("app_skills")
    .selectAll()
    .where("app_id", "=", appId)
    .where("enabled", "=", 1)
    .orderBy("sort_order")
    .execute()
  return rows as AppSkill[]
}

export async function getChat(db: Db, id: string): Promise<Chat | null> {
  const row = await db.selectFrom("chats").selectAll().where("id", "=", id).executeTakeFirst()
  return (row as Chat) ?? null
}

export async function createChat(
  db: Db,
  chat: Omit<Chat, "title" | "sandbox_id"> & { title?: string | null }
): Promise<void> {
  await db
    .insertInto("chats")
    .values({
      id: chat.id,
      org_id: chat.org_id,
      app_id: chat.app_id,
      created_by: chat.created_by,
      title: chat.title ?? null,
      status: chat.status,
      sandbox_id: null,
      created_at: chat.created_at,
      updated_at: chat.updated_at,
    })
    .execute()
}

export async function getMessages(db: Db, chatId: string): Promise<Message[]> {
  const rows = await db
    .selectFrom("messages")
    .selectAll()
    .where("chat_id", "=", chatId)
    .orderBy("created_at", "asc")
    .execute()
  return rows as Message[]
}

export async function saveMessage(db: Db, msg: Message): Promise<void> {
  await db.insertInto("messages").values(msg).execute()
}
