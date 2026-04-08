import { tools as webSearchTools } from "./tools/web-search/index.js"
import { tools as fileManagerTools } from "./tools/file-manager/index.js"
import type { SkillContext } from "./tools/types.js"

const allTools: Record<string, (input: unknown, ctx: SkillContext) => Promise<unknown>> = {
  ...webSearchTools,
  ...fileManagerTools,
}

// Payload is written to a temp file and the path is passed as argv[2]
const payloadPath = process.argv[2]
if (!payloadPath) {
  console.error(JSON.stringify({ error: "No payload path provided" }))
  process.exit(1)
}

const payload = JSON.parse(await Bun.file(payloadPath).text()) as { tool: string; input: unknown }
const handler = allTools[payload.tool]

if (!handler) {
  console.log(JSON.stringify({ error: `unknown tool: ${payload.tool}` }))
  process.exit(1)
}

const ctx: SkillContext = {
  chat_id: process.env.CHAT_ID!,
  app_id: process.env.APP_ID!,
  org_id: process.env.ORG_ID!,
  drive: {
    read: (p: string) => Bun.file(`/app/drive/${p}`).text(),
    write: (p: string, data: string) => Bun.write(`/app/drive/${p}`, data).then(() => {}),
  },
  log: (entry: object) =>
    Bun.appendFileSync("/app/drive/logs/skill-calls.jsonl", JSON.stringify(entry) + "\n"),
}

const result = await handler(payload.input, ctx)
console.log(JSON.stringify(result))
