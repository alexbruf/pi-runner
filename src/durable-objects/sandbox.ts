import { Sandbox } from "@cloudflare/sandbox"

/**
 * Thin wrapper around Cloudflare Sandbox that extends the container's idle
 * sleep window from the default 3 minutes to 30 minutes.
 *
 * This prevents the container from being torn down and restarted between
 * tool calls in a long-running session while still reclaiming resources
 * when a chat has been genuinely idle.
 */
export class SandboxDO extends Sandbox {
  sleepAfter = "30m"
}
