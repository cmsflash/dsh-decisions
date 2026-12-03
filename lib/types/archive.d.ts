import type { Domain } from '@deepseek-ai/dsh-storage-domain';
import type { decisionsDomain } from './spec.ts';
import type { ArchiveFields, ArchiveListRequest, ArchiveListView, ArchiveReason, ArchivedItemRecord, Instant, ItemRecord } from './types.ts';
/** Whether a readable item is its archive copy. @param item - live or archived item. @returns true for the archive copy. */
export declare function isArchived<T extends ItemRecord>(item: T | (T & ArchiveFields)): item is T & ArchiveFields;
/** Give the thread the action available under this archive reason. */
export declare function archiveMutationSentence(label: string, reason: ArchiveReason): string;
/** The finished state that archives an item, if it has one. @param item - live item. @returns its archive reason. */
export declare function archiveReasonOf(item: ItemRecord): ArchiveReason | undefined;
/** Add archive fields without changing the record's own fields. @param item - live item. @returns its archive copy. */
export declare function archivedCopy<T extends ItemRecord>(item: T, reason: ArchiveReason, at: Instant): T & ArchiveFields;
/** Remove the two archive fields. @param item - archive copy. @returns the original live record. */
export declare function liveCopy<T extends ItemRecord>(item: T & ArchiveFields): T;
/** Keep an existing method's released result when its record is now archived. @param item - readable record. @returns field-free record. */
export declare function legacyCopy<T extends ItemRecord>(item: T | (T & ArchiveFields)): T;
/**
 * Convert finished version-1 records and repair archive-first moves. A record in both tables resolves to `archive`.
 * @param domain - opened version-2 domain accepting version 1.
 * @param now - fallback archive time and clock for this conversion.
 * @returns after every duplicate and finished record has been reconciled.
 */
export declare function migrateArchive(domain: Domain<typeof decisionsDomain>, now: () => Instant, log?: (message: string) => void): Promise<void>;
/**
 * Read one archive page, newest archive time first.
 * @param items - every archived record.
 * @param request - thread/kind filters, page size and cursor.
 * @returns the matching page and a cursor when more records remain.
 */
export declare function archivePage(items: readonly ArchivedItemRecord[], request: ArchiveListRequest): ArchiveListView;
//# sourceMappingURL=archive.d.ts.map