export interface SkillContext {
  chat_id: string
  app_id: string
  org_id: string
  drive: {
    read: (path: string) => Promise<string>
    write: (path: string, data: string) => Promise<void>
  }
  log: (entry: object) => void
}

export interface SkillManifest {
  slug: string
  label: string
  description: string
  version: string
  tools: ToolDef[]
}

export interface ToolDef {
  name: string
  description: string
  input_schema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
}
