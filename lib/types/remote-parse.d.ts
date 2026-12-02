/** Host-only translation of structural Remote parse failures. */
import { z } from 'zod';
/**
 * Parse one wire argument before the method body runs. Existing semantic refusals stay in their original owners.
 * @param method - public `/api` name used in the structural error.
 * @param schema - structural schema for the scalar or object argument.
 * @param value - unvalidated caller input.
 * @returns parsed input with Harness-branded ids.
 */
export declare function parseRemoteRequest<T>(method: string, schema: z.ZodType<T>, value: unknown): T;
//# sourceMappingURL=remote-parse.d.ts.map