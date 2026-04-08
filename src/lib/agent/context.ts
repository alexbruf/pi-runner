import type { App } from "~/lib/types"
import { TOOLS } from "~/lib/tools"

// ── Skills (SKILL.md frontmatter only — agent reads full body via bash in Sandbox) ──
interface SkillMeta {
  name: string
  description: string
}

const skillModules: Record<string, string> =
  // @ts-expect-error — import.meta.glob is a Vite build-time feature
  import.meta.glob("../../../skills/*/SKILL.md", { eager: true, query: "?raw", import: "default" })

function parseFrontmatter(raw: string): SkillMeta | null {
  const match = raw.match(/^---\n([\s\S]*?)\n---/)
  if (!match) return null
  const fm = match[1]
  const name = fm.match(/^name:\s*(.+)$/m)?.[1]?.trim() ?? ""
  const description = fm.match(/^description:\s*(.+)$/m)?.[1]?.trim() ?? ""
  return name ? { name, description } : null
}

const SKILLS: SkillMeta[] = []
for (const [, raw] of Object.entries(skillModules)) {
  const meta = parseFrontmatter(typeof raw === "string" ? raw : "")
  if (meta) SKILLS.push(meta)
}

export function getAllSkills(): SkillMeta[] {
  return SKILLS
}

export function buildSystemPrompt(app: App): string {
  const base = app.system_prompt ?? "You are a helpful assistant."

  const toolList = TOOLS.map((t) => `- ${t.name}: ${t.description}`).join("\n")

  const skillList = SKILLS.length > 0
    ? SKILLS.map((s) => `- ${s.name}: ${s.description}`).join("\n")
    : ""

  let prompt = `${base}

## Available Tools
${toolList}`

  if (skillList) {
    prompt += `

## Available Skills
${skillList}

To use a skill, read its full instructions from /app/skills/<name>/SKILL.md`
  }

  return prompt
}
