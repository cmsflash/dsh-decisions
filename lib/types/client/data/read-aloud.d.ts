/** Optional client bridge to `@dsh-external/dsh-read-aloud`'s `ctx.readAloudClient` service. */
import type { Context } from '@deepseek-ai/cordis';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionItemId, ItemRecord } from '../../host/types.ts';
import type { CatalogSource } from '../contract.ts';
/** Source name registered by the Host on `ctx.readAloud`. */
export declare const READ_ALOUD_SOURCE = "decisions";
/** Playback status reported by `dsh-read-aloud`. */
export type ReadAloudStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
/** Per-session playback snapshot shared by every read-aloud button in that session. */
export interface ReadAloudPlaybackView {
    readonly activeMessageId: string | undefined;
    readonly status: ReadAloudStatus;
    readonly truncated: boolean;
    readonly partLabel?: string;
}
/** Natural playback completion event emitted by `dsh-read-aloud`. */
export interface ReadAloudEndedEvent {
    readonly sessionId: string;
    readonly key: string;
}
/** Structural subset of `@dsh-external/dsh-read-aloud`'s `readAloudClient` service. */
export interface ReadAloudClientLink {
    state(sessionId: string): ObservableSnapshot<ReadAloudPlaybackView>;
    sourceKey(source: string, key: string): string;
    toggleSource(sessionId: string, source: string, key: string): void;
    stopSource(sessionId: string, source: string, key: string): void;
    pauseAll?(): void;
    stopAll?(): void;
    onEnded?(listener: (event: ReadAloudEndedEvent) => void): () => void;
}
/** Reactive read-aloud handle passed through view actions and `ReadAloudProvider`. */
export interface ReadAloudSupport {
    readonly client: ObservableSnapshot<ReadAloudClientLink | undefined>;
    stopItem(sessionId: SessionId, itemId: DecisionItemId, entryIndices?: readonly number[]): void;
    stopEntry(sessionId: SessionId, itemId: DecisionItemId, entryIndex: number): void;
    pauseAll?(sessionId?: SessionId): void;
    stopKey?(sessionId: SessionId, key: string): void;
}
/** Encode one decision core or follow-up/Q&A entry key for the `'decisions'` read-aloud source. */
export declare function decisionReadAloudKey(itemId: DecisionItemId, entryIndex?: number): string;
/** Encode one single-option read-aloud key for the `'decisions'` source. */
export declare function decisionOptionReadAloudKey(itemId: DecisionItemId, letter: string): string;
/**
 * Subscribe reactively to `ctx.readAloudClient` when `@dsh-external/dsh-read-aloud` is present.
 * @param ctx - Client plugin context.
 * @returns reactive support whose `client` snapshot is `undefined` while read-aloud is absent.
 */
export declare function createReadAloudSupport(ctx: Context): ReadAloudSupport;
/**
 * Stop playback for any decision or Q&A family that leaves the open/live catalog state.
 * @param catalog - shared catalog source over `decisions/follow`.
 * @param readAloud - read-aloud support handle.
 * @returns unsubscribe function.
 */
export declare function watchCatalogReadAloud(catalog: CatalogSource, readAloud: ReadAloudSupport): () => void;
/**
 * Stop playback for items or entries that ceased to be live between two snapshots of a thread's bodies.
 * @param sessionId - owning thread id.
 * @param previous - item bodies before the update.
 * @param next - item bodies after the update.
 * @param readAloud - read-aloud support handle.
 */
export declare function stopRemovedItemAudio(sessionId: SessionId, previous: readonly ItemRecord[], next: readonly ItemRecord[], readAloud: ReadAloudSupport): void;
//# sourceMappingURL=read-aloud.d.ts.map