import type { SkillContext } from '../types.js'

export const tools = {
  read_file: async (input: { path: string }, ctx: SkillContext) => {
    const content = await ctx.drive.read(input.path)
    ctx.log({ skill: 'file-manager', tool: 'read_file', path: input.path })
    return { content }
  },

  write_file: async (input: { path: string; content: string }, ctx: SkillContext) => {
    await ctx.drive.write(input.path, input.content)
    ctx.log({ skill: 'file-manager', tool: 'write_file', path: input.path })
    return { ok: true, path: input.path }
  },

  list_files: async (input: { directory?: string }, ctx: SkillContext) => {
    const dir = input.directory ?? 'outputs'
    // In the sandbox container, use Bun's fs to list
    const { readdirSync } = await import('fs')
    try {
      const files = readdirSync(`/app/drive/${dir}`)
      return { files, directory: dir }
    } catch {
      return { files: [], directory: dir }
    }
  },
}
