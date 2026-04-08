import type { SkillContext } from '../types.js'

export const tools = {
  search_web: async (
    input: { query: string; max_results?: number },
    ctx: SkillContext
  ) => {
    // TODO: wire up real search API (e.g. Brave Search, Serper, etc.)
    ctx.log({ skill: 'web-search', tool: 'search_web', query: input.query })
    return {
      results: [],
      message: `Search for "${input.query}" — no search API configured yet`,
    }
  },
}
