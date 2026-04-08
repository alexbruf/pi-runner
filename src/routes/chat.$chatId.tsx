import { useEffect, useRef } from "react"
import { useParams } from "react-router"
import { TOOLS } from "~/lib/tools"

interface AppRecord {
  id: string
  system_prompt: string | null
  model: string | null
}

interface DbMessage {
  id: string
  role: string
  content: string
  created_at: number
}

const DEFAULT_MODEL = "anthropic/claude-sonnet-4.6"

/** Extract displayable text from an AgentMessage */
function extractText(msg: any): string {
  if (msg.role === "user" || msg.role === "user-with-attachments") {
    if (typeof msg.content === "string") return msg.content
    return msg.content
      .filter((b: any) => b.type === "text")
      .map((b: any) => b.text)
      .join("")
  }
  if (msg.role === "assistant") {
    return msg.content
      .filter((b: any) => b.type === "text")
      .map((b: any) => b.text)
      .join("")
  }
  return ""
}

/** Reconstruct AgentMessage objects from D1 rows */
function dbToAgentMessages(rows: DbMessage[], modelId: string): any[] {
  return rows
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => {
      if (m.role === "user") {
        return { role: "user" as const, content: m.content, timestamp: m.created_at }
      }
      return {
        role: "assistant" as const,
        content: [{ type: "text" as const, text: m.content }],
        api: "openai-completions" as const,
        provider: "openrouter",
        model: modelId,
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop" as const,
        timestamp: m.created_at,
      }
    })
}

export default function ChatPage() {
  const { chatId } = useParams<{ chatId: string }>()
  const containerRef = useRef<HTMLDivElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!chatId || !containerRef.current) return

    let cancelled = false

    async function init() {
      // Dynamic imports — Lit components can't SSR
      const [{ Agent }, piWebUi, { getModel }] = await Promise.all([
        import("@mariozechner/pi-agent-core"),
        import("@mariozechner/pi-web-ui"),
        import("@mariozechner/pi-ai"),
      ])
      const {
        ChatPanel,
        AppStorage,
        setAppStorage,
        SettingsStore,
        ProviderKeysStore,
        SessionsStore,
        CustomProvidersStore,
        IndexedDBStorageBackend,
      } = piWebUi

      // Initialize AppStorage (required by pi-web-ui internals)
      const settings = new SettingsStore()
      const providerKeys = new ProviderKeysStore()
      const sessions = new SessionsStore()
      const customProviders = new CustomProvidersStore()
      const backend = new IndexedDBStorageBackend({
        dbName: "pi-runner",
        version: 1,
        stores: [
          settings.getConfig(),
          SessionsStore.getMetadataConfig(),
          providerKeys.getConfig(),
          customProviders.getConfig(),
          sessions.getConfig(),
        ],
      })
      settings.setBackend(backend)
      providerKeys.setBackend(backend)
      customProviders.setBackend(backend)
      sessions.setBackend(backend)
      setAppStorage(new AppStorage(settings, providerKeys, sessions, customProviders, backend))

      // Pre-seed the openrouter key (server proxy adds the real one)
      await providerKeys.set("openrouter", "proxied-via-server")

      if (cancelled) return

      // Load chat + history in parallel, then app + skills
      const [chatRes, historyRes] = await Promise.all([
        fetch(`/api/chats/${chatId}`),
        fetch(`/api/chats/${chatId}/messages`),
      ])
      const chat = (await chatRes.json()) as { app_id: string }
      const dbMessages: DbMessage[] = await historyRes.json()

      const appRes = await fetch(`/api/apps/${chat.app_id}`)
      const app: AppRecord = await appRes.json()

      if (cancelled) return

      // Create model pointing at our LLM proxy
      const modelId = app.model ?? DEFAULT_MODEL
      const baseModel = getModel("openrouter", modelId as any)
      const model = { ...baseModel, baseUrl: `${location.origin}/api/llm` }

      // Reconstruct history from D1
      const historyMessages = dbToAgentMessages(dbMessages, modelId)

      // Build AgentTools from base TOOLS — each executes in the Sandbox via API
      const tools = TOOLS.map((toolDef) => ({
        name: toolDef.name,
        label: toolDef.name,
        description: toolDef.description,
        parameters: toolDef.parameters,
        execute: async (_toolCallId: string, params: unknown) => {
          const res = await fetch("/api/sandbox/exec", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, tool: toolDef.name, args: params }),
          })
          const result = await res.json()
          const text = typeof result === "string" ? result : JSON.stringify(result)
          return { content: [{ type: "text" as const, text }], details: result }
        },
      }))

      // Create Agent with restored history
      const agent = new Agent({
        initialState: {
          systemPrompt: app.system_prompt ?? "You are a helpful assistant.",
          model,
          thinkingLevel: "off",
          tools,
          messages: historyMessages,
        },
        getApiKey: () => "proxied-via-server",
      })

      // Mount ChatPanel
      const chatPanel = new ChatPanel()
      containerRef.current!.innerHTML = ""
      containerRef.current!.appendChild(chatPanel)

      await chatPanel.setAgent(agent, {
        toolsFactory: () => tools,
        onApiKeyRequired: async () => true,
      })

      // ── Message persistence ──────────────────────────────────
      // Track how many messages have been saved so we only persist new ones
      let savedCount = historyMessages.length

      const saveNewMessages = () => {
        const allMessages = agent.state.messages
        const newMessages = allMessages.slice(savedCount)
        if (newMessages.length === 0) return

        for (const msg of newMessages) {
          const role = msg.role === "assistant" ? "assistant" : msg.role === "user" || msg.role === "user-with-attachments" ? "user" : null
          if (!role) continue
          const content = extractText(msg)
          if (!content.trim()) continue

          fetch(`/api/chats/${chatId}/messages`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ content, role }),
          }).catch(console.error)
        }

        savedCount = allMessages.length
      }

      // Save after each complete agent run (captures both user + assistant messages)
      const unsub = agent.subscribe((event: any) => {
        if (event.type === "agent_end" || event.type === "turn_end") {
          saveNewMessages()
        }
      })

      cleanupRef.current = () => {
        unsub()
        chatPanel.remove()
      }
    }

    init().catch(console.error)

    return () => {
      cancelled = true
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [chatId])

  return (
    <div ref={containerRef} className="h-screen w-full bg-background text-foreground">
      <div className="flex h-full items-center justify-center text-muted-foreground">Loading...</div>
    </div>
  )
}
