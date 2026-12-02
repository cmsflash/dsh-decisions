/** Host-only translation of structural Remote parse failures. */
import { z } from 'zod'
import { DecisionsError } from './errors.ts'

/**
 * Parse one wire argument before the method body runs. Existing semantic refusals stay in their original owners.
 * @param method - public `/api` name used in the structural error.
 * @param schema - structural schema for the scalar or object argument.
 * @param value - unvalidated caller input.
 * @returns parsed input with Harness-branded ids.
 */
export function parseRemoteRequest<T>(method: string, schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  const fields = parsed.error.issues.map(issue => `${issue.path.join('.') || 'request'}: ${issue.message}`).join('; ')
  throw new DecisionsError(`Invalid ${method} request: ${fields}`, 'DECISIONS_INVALID_CONTENT', { cause: parsed.error })
}
