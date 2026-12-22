/** Transient bottom-composer Q&A asks held in memory until the owning thread records a new question family. */
import { type ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { Instant } from '../../host/types.ts';
import type { CatalogState } from '../contract.ts';
/** One question sent from the Q&A view's bottom composer that the thread has not yet recorded as a Q# family. */
export interface PendingAsk {
    readonly id: string;
    readonly text: string;
    readonly askedAt: Instant;
    /** Highest live Q&A family number present in the thread when this ask was admitted. */
    readonly baselineMaxNumber: number;
}
/** Highest live Q&A family number currently known for a thread in the catalog. */
export declare function maxLiveQaNumber(catalog: CatalogState, sessionId: SessionId): number;
/** Per-plugin store holding unrecorded bottom-composer asks by thread. */
export interface PendingAsksStore {
    /** Return an identity-stable observable of one thread's pending asks. */
    of(sessionId: SessionId): ObservableSnapshot<readonly PendingAsk[]>;
    /** Append one admitted ask for a thread. */
    add(sessionId: SessionId, text: string, baselineMaxNumber: number, askedAt?: Instant): void;
    /** Drop asks fulfilled by a newly recorded live Q&A family in the catalog. */
    reconcile(catalog: CatalogState): void;
}
/**
 * Create a scoped store for pending bottom-composer Q&A asks.
 * @returns store methods bound to one mount lifetime (no module-level singleton).
 */
export declare function createPendingAsksStore(): PendingAsksStore;
//# sourceMappingURL=pending-asks.d.ts.map