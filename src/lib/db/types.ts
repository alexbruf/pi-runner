// Kysely table interfaces — column names match D1 schema exactly

export interface OrgsTable {
  id: string
  slug: string
  name: string
  created_at: number
}

export interface AppsTable {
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

export interface AppSkillsTable {
  id: string
  app_id: string
  slug: string
  label: string
  description: string | null
  enabled: number
  sort_order: number
  created_at: number
}

export interface ChatsTable {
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

export interface MessagesTable {
  id: string
  chat_id: string
  role: string
  content: string
  created_at: number
}

export interface ChatSkillCallsTable {
  id: string
  chat_id: string
  message_id: string | null
  skill_slug: string
  input: string | null
  output: string | null
  duration_ms: number | null
  created_at: number
}

export interface UsersTable {
  id: string
  org_id: string
  email: string
  name: string | null
  role: string
  created_at: number
}

export interface Database {
  orgs: OrgsTable
  apps: AppsTable
  app_skills: AppSkillsTable
  chats: ChatsTable
  messages: MessagesTable
  chat_skill_calls: ChatSkillCallsTable
  users: UsersTable
}
