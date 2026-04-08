import type { Context } from "hono"
import { getAuth } from "@hono/clerk-auth"
import type { Env } from "~/lib/types"

/**
 * Returns the current user id.
 * In dev mode (DEV_USER_ID set), bypasses Clerk and returns the dev user.
 */
export function getUserId(c: Context<{ Bindings: Env }>): string | null {
  if (c.env.DEV_USER_ID) return c.env.DEV_USER_ID
  return getAuth(c)?.userId ?? null
}

/**
 * Returns the user's org id.
 * In dev mode, returns "org-dev" (matches seed data).
 */
export function getOrgId(c: Context<{ Bindings: Env }>): string | null {
  if (c.env.DEV_USER_ID) return "org-dev"
  return getAuth(c)?.orgId ?? null
}
