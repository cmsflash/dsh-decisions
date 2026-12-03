/** Finished-state rules shared by the Host archive and browser catalogs. */
import type { ArchiveReason, ItemRecord, ItemSummary } from './types.ts';
/**
 * Decide why an item is finished, without claiming that the Host has stored it in the archive.
 * @param item - a stored decision/question, or its catalog summary.
 * @returns why it finished, or `undefined` while follow-ups or delivery remain outstanding.
 */
export declare function archiveReasonOf(item: ItemRecord | ItemSummary): ArchiveReason | undefined;
//# sourceMappingURL=archive-state.d.ts.map