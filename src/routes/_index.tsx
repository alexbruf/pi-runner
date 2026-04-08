import { useEffect, useState } from "react"
import { useNavigate } from "react-router"

interface App {
  id: string
  name: string
  description: string | null
  slug: string
}

export default function Index() {
  const [apps, setApps] = useState<App[]>([])
  const [orgId, setOrgId] = useState<string | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json() as Promise<{ org_id: string }>)
      .then((me) => {
        setOrgId(me.org_id)
        return fetch(`/api/apps?org_id=${me.org_id}`)
      })
      .then((r) => r.json() as Promise<App[]>)
      .then(setApps)
  }, [])

  async function newChat(appId: string) {
    if (!orgId) return
    const res = await fetch("/api/chats", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ app_id: appId, org_id: orgId }),
    })
    const { id } = (await res.json()) as { id: string }
    navigate(`/chat/${id}`)
  }

  return (
    <main className="min-h-screen bg-background p-8">
      <h1 className="text-2xl font-semibold mb-6">Apps</h1>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {apps.map((app) => (
          <div
            key={app.id}
            className="rounded-lg border bg-card text-card-foreground shadow-sm p-6 flex flex-col gap-3"
          >
            <div>
              <h2 className="font-medium text-lg">{app.name}</h2>
              {app.description && (
                <p className="text-sm text-muted-foreground mt-1">{app.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => newChat(app.id)}
              className="mt-auto inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              New Chat
            </button>
          </div>
        ))}
      </div>
    </main>
  )
}
