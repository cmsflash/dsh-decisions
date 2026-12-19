/** The requests one decision sends, and how each outcome changes what the item shows. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { AttachedImage, DecisionAnswerId, DecisionRecord } from '../../host/types.ts';
import type { RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx';
import type { DecisionsActions } from '../contract.ts';
import type { ItemUi } from './view-store.ts';
/** What the item operations need from where the item is mounted. */
export interface ItemActionDeps {
    readonly actions: DecisionsActions;
    /** The surface the item is on. */
    readonly from: 'view' | 'page';
    /** Change the item's view state. */
    readonly onUi: (patch: Partial<ItemUi>) => void;
    /** The copy, for failures the Host explains. */
    readonly t: TranslateNS<'decisions'>;
}
/** The operations of one decision. Each settles once the item's view state says what happened. */
export interface ItemOperations {
    /** @returns whether the answer was recorded. */
    answerOption(letter: string): Promise<boolean>;
    /** @returns whether the answer was recorded, so the box may be cleared. */
    answerText(text: string, images: readonly AttachedImage[]): Promise<boolean>;
    /** @returns whether the question was recorded. */
    followUp(text: string, images: readonly AttachedImage[]): Promise<boolean>;
    /** Retract an answer; the item is drawn from the record the Host returns, whatever the Host did about the thread. */
    retract(answerId: DecisionAnswerId): Promise<void>;
    /** Archive an open item without creating a marker. */
    archive(): Promise<boolean>;
    /** Archive one follow-up entry under this decision. */
    archiveFollowUp(entryIndex: number, entryLabel: string): Promise<boolean>;
    /** Restore one archived follow-up entry under this decision. */
    restoreFollowUp(entryIndex: number): Promise<RestoreFollowUpResult>;
}
/**
 * Bind the operations of one decision.
 * @param item - the decision as the item shows it.
 * @param deps - the actions, the surface and the item's view state setter.
 * @returns the operations.
 */
export declare function itemOperations(item: DecisionRecord, deps: ItemActionDeps): ItemOperations;
//# sourceMappingURL=item-actions.d.ts.map