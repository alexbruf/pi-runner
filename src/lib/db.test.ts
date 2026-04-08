import { describe, it, expect, vi } from "vitest"
import { getApp, getAppSkills, getMessages, saveMessage, createChat, getChat } from "./db"
import type { Kysely } from "kysely"
import type { Database } from "./db/types"

/**
 * Build a mock Kysely instance that records the full query chain
 * (table, where clauses, orderBy, method called) so we can assert
 * the correct query is built — not just that "something returned []".
 */
function createSpyDb() {
  const calls: {
    table: string
    method: "selectAll" | "insert"
    wheres: [string, string, unknown][]
    orderBy: [string, string?][]
    terminal: string
    values?: unknown
  }[] = []

  let currentCall = {
    table: "",
    method: "" as "selectAll" | "insert",
    wheres: [] as [string, string, unknown][],
    orderBy: [] as [string, string?][],
    terminal: "",
    values: undefined as unknown,
  }

  const returnRows: unknown[] = []

  const terminalMethods = {
    execute: vi.fn(async () => {
      currentCall.terminal = "execute"
      calls.push({ ...currentCall, wheres: [...currentCall.wheres], orderBy: [...currentCall.orderBy] })
      return returnRows
    }),
    executeTakeFirst: vi.fn(async () => {
      currentCall.terminal = "executeTakeFirst"
      calls.push({ ...currentCall, wheres: [...currentCall.wheres], orderBy: [...currentCall.orderBy] })
      return returnRows[0] ?? undefined
    }),
  }

  const orderByChain = {
    ...terminalMethods,
    orderBy: vi.fn((col: string, dir?: string) => {
      currentCall.orderBy.push([col, dir])
      return orderByChain
    }),
  }

  const whereChain: Record<string, unknown> = {
    ...terminalMethods,
    ...orderByChain,
    where: vi.fn((col: string, op: string, val: unknown) => {
      currentCall.wheres.push([col, op, val])
      return whereChain
    }),
  }

  const selectAllChain = {
    ...whereChain,
    selectAll: vi.fn(() => {
      currentCall.method = "selectAll"
      return whereChain
    }),
  }

  const db = {
    selectFrom: vi.fn((table: string) => {
      currentCall = { table, method: "selectAll", wheres: [], orderBy: [], terminal: "", values: undefined }
      return selectAllChain
    }),
    insertInto: vi.fn((table: string) => {
      currentCall = { table, method: "insert", wheres: [], orderBy: [], terminal: "", values: undefined }
      return {
        values: vi.fn((v: unknown) => {
          currentCall.values = v
          return terminalMethods
        }),
      }
    }),
    _calls: calls,
    _setReturnRows: (rows: unknown[]) => {
      returnRows.length = 0
      returnRows.push(...rows)
    },
  } as unknown as Kysely<Database> & { _calls: typeof calls; _setReturnRows: (rows: unknown[]) => void }

  return db
}

// ── getApp ────────────────────────────────────────────────

describe("getApp", () => {
  it("queries apps table with correct id", async () => {
    const db = createSpyDb()
    await getApp(db, "app-42")
    expect(db._calls).toHaveLength(1)
    expect(db._calls[0].table).toBe("apps")
    expect(db._calls[0].wheres).toEqual([["id", "=", "app-42"]])
    expect(db._calls[0].terminal).toBe("executeTakeFirst")
  })

  it("returns null when not found", async () => {
    const db = createSpyDb()
    expect(await getApp(db, "missing")).toBeNull()
  })

  it("returns app when found", async () => {
    const db = createSpyDb()
    const app = { id: "app-1", name: "Test" }
    db._setReturnRows([app])
    expect(await getApp(db, "app-1")).toEqual(app)
  })
})

// ── getAppSkills ──────────────────────────────────────────

describe("getAppSkills", () => {
  it("filters by app_id and enabled, orders by sort_order", async () => {
    const db = createSpyDb()
    await getAppSkills(db, "app-1")
    expect(db._calls).toHaveLength(1)
    const call = db._calls[0]
    expect(call.table).toBe("app_skills")
    expect(call.wheres).toEqual([
      ["app_id", "=", "app-1"],
      ["enabled", "=", 1],
    ])
    expect(call.orderBy[0][0]).toBe("sort_order")
  })
})

// ── getChat ───────────────────────────────────────────────

describe("getChat", () => {
  it("queries chats table with correct id", async () => {
    const db = createSpyDb()
    await getChat(db, "chat-99")
    expect(db._calls[0].table).toBe("chats")
    expect(db._calls[0].wheres).toEqual([["id", "=", "chat-99"]])
  })
})

// ── getMessages ───────────────────────────────────────────

describe("getMessages", () => {
  it("filters by chat_id and orders by created_at asc", async () => {
    const db = createSpyDb()
    await getMessages(db, "chat-1")
    expect(db._calls).toHaveLength(1)
    const call = db._calls[0]
    expect(call.table).toBe("messages")
    expect(call.wheres).toEqual([["chat_id", "=", "chat-1"]])
    expect(call.orderBy).toEqual([["created_at", "asc"]])
    expect(call.terminal).toBe("execute")
  })

  it("returns empty array when no messages", async () => {
    const db = createSpyDb()
    expect(await getMessages(db, "chat-1")).toEqual([])
  })
})

// ── saveMessage ───────────────────────────────────────────

describe("saveMessage", () => {
  it("inserts into messages table with all fields", async () => {
    const db = createSpyDb()
    const msg = { id: "msg-1", chat_id: "chat-1", role: "user", content: "hi", created_at: 1000 }
    await saveMessage(db, msg)
    expect(db._calls).toHaveLength(1)
    expect(db._calls[0].table).toBe("messages")
    expect(db._calls[0].values).toEqual(msg)
  })
})

// ── createChat ────────────────────────────────────────────

describe("createChat", () => {
  it("inserts into chats table", async () => {
    const db = createSpyDb()
    await createChat(db, {
      id: "chat-1",
      org_id: "org-1",
      app_id: "app-1",
      created_by: "user-1",
      status: "active",
      created_at: 1000,
      updated_at: 1000,
    })
    expect(db._calls).toHaveLength(1)
    expect(db._calls[0].table).toBe("chats")
    expect(db._calls[0].values).toMatchObject({ id: "chat-1", app_id: "app-1" })
  })
})
