import { describe, it, expect } from "vitest"
import { buildSystemPrompt, getAllSkills } from "./context"
import { TOOLS } from "~/lib/tools"
import type { App } from "~/lib/types"

describe("TOOLS", () => {
  it("has base tools defined", () => {
    expect(TOOLS.length).toBeGreaterThan(0)
    const names = TOOLS.map((t) => t.name)
    expect(names).toContain("search_web")
    expect(names).toContain("read_file")
    expect(names).toContain("write_file")
    expect(names).toContain("list_files")
  })

  it("each tool has name, description, and parameters", () => {
    for (const tool of TOOLS) {
      expect(tool.name).toBeTruthy()
      expect(tool.description).toBeTruthy()
      expect(tool.parameters).toBeDefined()
    }
  })
})

describe("getAllSkills", () => {
  it("discovers SKILL.md files and parses frontmatter", () => {
    const skills = getAllSkills()
    expect(skills.length).toBeGreaterThan(0)
    for (const skill of skills) {
      expect(skill.name).toBeTruthy()
      expect(skill.description).toBeTruthy()
    }
  })
})

function makeApp(overrides: Partial<App> = {}): App {
  return {
    id: "app-1",
    org_id: "org-1",
    slug: "test",
    name: "Test App",
    description: null,
    system_prompt: null,
    model: null,
    status: "active",
    created_at: Date.now(),
    updated_at: Date.now(),
    ...overrides,
  }
}

describe("buildSystemPrompt", () => {
  it("includes app system_prompt when set", () => {
    const prompt = buildSystemPrompt(makeApp({ system_prompt: "You are a pirate." }))
    expect(prompt).toContain("You are a pirate.")
  })

  it("falls back to default prompt when system_prompt is null", () => {
    const prompt = buildSystemPrompt(makeApp({ system_prompt: null }))
    expect(prompt).toContain("You are a helpful assistant.")
  })

  it("lists base tools", () => {
    const prompt = buildSystemPrompt(makeApp())
    expect(prompt).toContain("search_web")
    expect(prompt).toContain("read_file")
  })

  it("includes skill names but not full body", () => {
    const prompt = buildSystemPrompt(makeApp())
    expect(prompt).toContain("demo-assistant")
    // Full body should NOT be in the prompt
    expect(prompt).not.toContain("Always explain what you found after a web search")
    expect(prompt).toContain("/app/skills/")
  })
})
