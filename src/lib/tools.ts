/**
 * Base tools — hardcoded, rarely change.
 * Each tool has a name, description, JSON Schema parameters, and
 * an execute function that runs in the Sandbox container via DO-to-DO call.
 *
 * To add a tool: add an entry to TOOLS and implement the handler in sandbox/executor.ts.
 */

export interface ToolDef {
  name: string
  description: string
  parameters: object
}

export const TOOLS: ToolDef[] = [
  {
    name: "search_web",
    description: "Search the web for a query and return the top results",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "The search query" },
        max_results: { type: "number", description: "Maximum number of results", default: 5 },
      },
      required: ["query"],
    },
  },
  {
    name: "read_file",
    description: "Read a file from the chat drive",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path relative to /app/drive" },
      },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    description: "Write a file to the chat drive",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path relative to /app/drive" },
        content: { type: "string", description: "File content" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "list_files",
    description: "List files in a drive directory",
    parameters: {
      type: "object",
      properties: {
        directory: { type: "string", description: "Directory path relative to /app/drive", default: "outputs" },
      },
      required: [],
    },
  },
]
