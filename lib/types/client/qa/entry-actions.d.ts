import type { QaFamilyRecord } from '../../host/types.ts';
import type { RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx';
import type { DecisionsActions } from '../contract.ts';
/** State and handlers for archiving and restoring follow-ups of one Q&A family. */
export interface QaFollowUpArchiveState {
    readonly current: QaFamilyRecord;
    readonly pendingIndex: number | undefined;
    readonly setLatest: (record: QaFamilyRecord) => void;
    readonly archiveEntry: (entryIndex: number, entryLabel: string) => Promise<boolean>;
    readonly restoreEntry: (entryIndex: number) => Promise<RestoreFollowUpResult>;
}
/**
 * Reconcile optimistic follow-up archive/restore responses with fetched family bodies.
 * @param item - latest fetched family record.
 * @param actions - bound Remote actions.
 * @param onArchiveError - surface a follow-up archive failure on the owning family.
 * @param clearError - clear any previous failure before starting a request.
 * @returns the latest family record, pending follow-up index and archive/restore callbacks.
 */
export declare function useQaFollowUpArchive(item: QaFamilyRecord, actions: DecisionsActions, onArchiveError: (code: string | undefined, entryLabel: string) => void, clearError: () => void): QaFollowUpArchiveState;
//# sourceMappingURL=entry-actions.d.ts.map