/** On-demand archived item pages, cheap archive counts, and restore operations. */
import type { Context } from '@deepseek-ai/cordis';
import type { ArchiveSource, CatalogSource, DecisionsActions } from '../contract.ts';
/**
 * Create archive pages. Counts use a separate cheap request; bodies first load only after `open`.
 * @param ctx - a context with the `decisions` Remote mounted.
 * @param catalog - live changes that refresh mounted counts and any opened disclosure.
 * @returns one source per kind and optional thread id.
 */
export declare function createArchiveSource(ctx: Context, catalog: CatalogSource, actions?: DecisionsActions): ArchiveSource;
//# sourceMappingURL=archive.d.ts.map