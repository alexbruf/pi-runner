import { test, expect } from "@playwright/test"

/**
 * End-to-end tests against the live dev server (http://localhost:5173).
 * No mocks — hits real D1, real OpenRouter API, real pi-web-ui agent runtime.
 *
 * Prerequisites:
 *   - bun run dev is running
 *   - DB seeded: bunx wrangler d1 execute pi-runner-db --local --file=src/lib/db/schema.sql
 *                bunx wrangler d1 execute pi-runner-db --local --file=src/lib/db/seed.sql
 *   - OPENROUTER_API_KEY set in .dev.vars (required for agent tests)
 */

test.describe("Health", () => {
  test("GET /health returns ok in dev mode", async ({ request }) => {
    const res = await request.get("/health")
    expect(res.ok()).toBe(true)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.dev).toBe(true)
  })
})

test.describe("API: apps", () => {
  test("GET /api/apps returns the seeded app", async ({ request }) => {
    const res = await request.get("/api/apps?org_id=org-dev")
    expect(res.ok()).toBe(true)
    const apps = await res.json()
    expect(Array.isArray(apps)).toBe(true)
    const demo = apps.find((a: { slug: string }) => a.slug === "demo")
    expect(demo).toBeDefined()
    expect(demo.name).toBe("Demo Agent")
  })

  test("GET /api/apps/:id/skills returns enabled skills", async ({ request }) => {
    const res = await request.get("/api/apps/app-demo/skills")
    expect(res.ok()).toBe(true)
    const skills = await res.json()
    const slugs = skills.map((s: { slug: string }) => s.slug)
    expect(slugs).toContain("web-search")
    expect(slugs).toContain("file-manager")
  })
})

test.describe("API: chats and messages", () => {
  test("POST /api/chats creates a chat", async ({ request }) => {
    const res = await request.post("/api/chats", {
      data: { app_id: "app-demo", org_id: "org-dev" },
    })
    expect(res.status()).toBe(201)
    const { id } = await res.json()
    expect(typeof id).toBe("string")
  })

  test("GET /api/chats/:id returns the chat", async ({ request }) => {
    const chatRes = await request.post("/api/chats", {
      data: { app_id: "app-demo", org_id: "org-dev" },
    })
    const { id } = await chatRes.json()

    const res = await request.get(`/api/chats/${id}`)
    expect(res.ok()).toBe(true)
    const chat = await res.json()
    expect(chat.id).toBe(id)
    expect(chat.app_id).toBe("app-demo")
  })

  test("GET /api/chats/:id returns 404 for nonexistent chat", async ({ request }) => {
    const res = await request.get("/api/chats/nonexistent-id")
    expect(res.status()).toBe(404)
  })

  test("POST /api/chats/:id/messages saves user message and returns id", async ({ request }) => {
    const chatRes = await request.post("/api/chats", {
      data: { app_id: "app-demo", org_id: "org-dev" },
    })
    const { id: chatId } = await chatRes.json()

    const msgRes = await request.post(`/api/chats/${chatId}/messages`, {
      data: { content: "hello" },
    })
    expect(msgRes.status()).toBe(201)
    const body = await msgRes.json()
    expect(typeof body.id).toBe("string")
  })

  test("POST /api/chats/:id/messages accepts role parameter", async ({ request }) => {
    const chatRes = await request.post("/api/chats", {
      data: { app_id: "app-demo", org_id: "org-dev" },
    })
    const { id: chatId } = await chatRes.json()

    // Save user message
    await request.post(`/api/chats/${chatId}/messages`, {
      data: { content: "hello", role: "user" },
    })
    // Save assistant message
    await request.post(`/api/chats/${chatId}/messages`, {
      data: { content: "hi there", role: "assistant" },
    })

    const res = await request.get(`/api/chats/${chatId}/messages`)
    const messages = await res.json()
    expect(messages).toHaveLength(2)
    expect(messages[0].role).toBe("user")
    expect(messages[0].content).toBe("hello")
    expect(messages[1].role).toBe("assistant")
    expect(messages[1].content).toBe("hi there")
  })

})

test.describe("API: LLM proxy", () => {
  test("POST /api/llm/chat/completions proxies to OpenRouter", async ({ request }) => {
    test.skip(!process.env.OPENROUTER_API_KEY, "OPENROUTER_API_KEY not set")
    const res = await request.post("/api/llm/chat/completions", {
      data: {
        model: "anthropic/claude-sonnet-4-6",
        messages: [{ role: "user", content: "Say OK" }],
        max_tokens: 10,
      },
    })
    expect(res.ok()).toBe(true)
    const body = await res.json()
    expect(body.choices).toBeDefined()
    expect(body.choices.length).toBeGreaterThan(0)
  })
})

test.describe("UI: index page", () => {
  test("loads app list with Demo Agent card", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Apps" })).toBeVisible()
    await expect(page.getByText("Demo Agent")).toBeVisible()
    await expect(page.getByRole("button", { name: "New Chat" })).toBeVisible()
  })
})

test.describe("UI: chat page", () => {
  test("New Chat navigates to /chat/:id and loads pi-web-ui ChatPanel", async ({ page }) => {
    await page.goto("/")
    await page.getByRole("button", { name: "New Chat" }).first().click()
    await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}/)
    await expect(page.getByRole("textbox", { name: /type a message/i })).toBeVisible({ timeout: 10_000 })
  })

  test("sends a message and receives agent response (requires OPENROUTER_API_KEY)", async ({ page }) => {
    test.skip(!process.env.OPENROUTER_API_KEY, "OPENROUTER_API_KEY not set — skipping agent response test")

    await page.goto("/")
    await page.getByRole("button", { name: "New Chat" }).first().click()
    await expect(page).toHaveURL(/\/chat\//)

    // Wait for ChatPanel to mount
    await expect(page.getByRole("textbox", { name: /type a message/i })).toBeVisible({ timeout: 10_000 })

    // Send message via pi-web-ui's AgentInterface API
    await page.evaluate(() => {
      const agentInterface = document.querySelector("agent-interface") as any
      if (agentInterface) agentInterface.sendMessage("Say PONG")
    })

    // Wait for agent response
    await expect(page.getByText(/PONG/i)).toBeVisible({ timeout: 30_000 })
  })

  test("messages persist to D1 and restore on reload (requires OPENROUTER_API_KEY)", async ({ page, request }) => {
    test.skip(!process.env.OPENROUTER_API_KEY, "OPENROUTER_API_KEY not set")

    // Create a chat and navigate to it
    await page.goto("/")
    await page.getByRole("button", { name: "New Chat" }).first().click()
    await expect(page).toHaveURL(/\/chat\//)
    const chatId = page.url().split("/chat/")[1]

    // Wait for ChatPanel, send a message, wait for response
    await expect(page.getByRole("textbox", { name: /type a message/i })).toBeVisible({ timeout: 10_000 })
    await page.evaluate(() => {
      const ai = document.querySelector("agent-interface") as any
      if (ai) ai.sendMessage("Say HELLO123")
    })
    await expect(page.getByText(/HELLO123/i)).toBeVisible({ timeout: 30_000 })

    // Wait for persistence to complete (agent_end fires async saves)
    await page.waitForTimeout(2000)

    // Verify messages were saved to D1 via API
    const res = await request.get(`/api/chats/${chatId}/messages`)
    expect(res.ok()).toBe(true)
    const messages = await res.json()
    expect(messages.length).toBeGreaterThanOrEqual(2)
    expect(messages.some((m: { role: string }) => m.role === "user")).toBe(true)
    expect(messages.some((m: { role: string }) => m.role === "assistant")).toBe(true)

    // Reload the page and verify history is restored in the UI
    await page.reload()
    await expect(page.getByRole("textbox", { name: /type a message/i })).toBeVisible({ timeout: 10_000 })
    // The user message should reappear from D1 history
    await expect(page.getByText("Say HELLO123")).toBeVisible({ timeout: 10_000 })
  })
})
