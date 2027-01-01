import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { AttachedImage, DecisionItemId, QaFamilyRecord } from '../../host/types.ts';
import type { RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx';
import type { DecisionsActions } from '../contract.ts';
/** Parameters for sending a follow-up question under one Q&A family. */
export interface SendQaFollowUpParams {
    readonly itemId: DecisionItemId;
    readonly text: string;
    readonly images: readonly AttachedImage[];
    readonly from: 'view' | 'page';
    readonly actions: DecisionsActions;
    readonly t: TranslateNS<'decisions'>;
    readonly onRecorded: (item: QaFamilyRecord) => void;
    readonly onFailure: (message: string) => void;
    readonly clearFailure: () => void;
}
/**
 * Send a follow-up question under a Q&A family, updating local state or surfacing an error.
 * @param params - item id, trimmed text, optional attached images, surface, bound actions, translator and callbacks.
 * @returns resolves once recorded; rejects on failure so the inline input retains its draft.
 */
export declare function sendQaFollowUp(params: SendQaFollowUpParams): Promise<void>;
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