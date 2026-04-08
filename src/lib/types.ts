import type { Sandbox } from "@cloudflare/sandbox"

// Env is declared globally via worker-configuration.d.ts at runtime.
// This re-declaration ensures correct types for Sandbox binding.
export interface Env {
  APP_DB: D1Database
  OPENROUTER_API_KEY: string
  CLERK_SECRET_KEY: string
  CLERK_PUBLISHABLE_KEY: string
  DEV_USER_ID?: string
  Sandbox: DurableObjectNamespace<Sandbox>
}

export interface App {
  id: string
  org_id: string
  slug: string
  name: string
  description: string | null
  system_prompt: string | null
  model: string | null
  status: string
  created_at: number
  updated_at: number
}

export interface AppSkill {
  id: string
  app_id: string
  slug: string
  label: string
  description: string | null
  enabled: number
  sort_order: number
  created_at: number
}

export interface Chat {
  id: string
  org_id: string
  app_id: string
  created_by: string
  title: string | null
  status: string
  sandbox_id: string | null
  created_at: number
  updated_at: number
}

export interface Message {
  id: string
  chat_id: string
  role: string
  content: string
  created_at: number
}
