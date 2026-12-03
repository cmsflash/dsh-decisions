/** Classify whose move an item is from stored state, without depending on the Host store or Node APIs. */
import type { ItemRecord, ItemSummary, Move } from './types.ts';
/**
 * Decide whose move an item is, not whether it is archived. A frame projecting this value cannot represent an
 * unfinished delivery: learn archive state from the existing item { withArchive: true } result or archive count.
 * @param item - a stored body or a projected catalog row.
 * @returns whose move it is; a projected row's existing move.
 */
export declare function moveOf(item: ItemRecord | ItemSummary): Move;
//# sourceMappingURL=item-move.d.ts.map