import type { ImportRequest, ItemRecord } from './types.ts';
/**
 * Check numbers, counters, content and entry indexes of an import request.
 * @param request - the export of one thread's files.
 * @param existing - items the thread already holds.
 * @returns one sentence per problem; empty when the request can be imported.
 */
export declare function validateImport(request: ImportRequest, existing: readonly ItemRecord[]): string[];
//# sourceMappingURL=import.d.ts.map