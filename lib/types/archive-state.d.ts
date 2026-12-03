/** Finished-state rules shared by the Host archive and browser catalogs. */
import type { ArchiveReason, ItemRecord, ItemSummary } from './types.ts';
/**
 * Decide why an item is finished, without claiming that the Host has stored it in the archive.
 * @param item - a stored decision/question, or its catalog summary.
 * Only the latest non-undone answer may retain an outstanding message: older answers and withdrawn stops no longer can
 * reach a reader. @returns why it finished, or `undefined` while follow-ups or that answer's delivery remain outstanding.
 */
export declare function archiveReasonOf(item: ItemRecord | ItemSummary): ArchiveReason | undefined;
//# sourceMappingURL=archive-state.d.ts.map