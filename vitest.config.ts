import { defineConfig } from "vitest/config"
import tsconfigPaths from "vite-tsconfig-paths"

export default defineConfig({
  plugins: [tsconfigPaths({ projects: ["./tsconfig.cloudflare.json"] })],
  test: {
    environment: "node",
    globals: true,
    exclude: ["node_modules", "**/*.js", "e2e/**"],
  },
})
