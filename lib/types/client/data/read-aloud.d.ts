/** Optional client bridge to `@dsh-external/dsh-read-aloud`'s `ctx.readAloudClient` service. */
import type { Context } from '@deepseek-ai/cordis';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionItemId } from '../../host/types.ts';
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
/** Structural subset of `@dsh-external/dsh-read-aloud`'s `readAloudClient` service. */
export interface ReadAloudClientLink {
    state(sessionId: string): ObservableSnapshot<ReadAloudPlaybackView>;
    sourceKey(source: string, key: string): string;
    toggleSource(sessionId: string, source: string, key: string): void;
    stopSource(sessionId: string, source: string, key: string): void;
}
/** Reactive read-aloud handle passed through view actions and `ReadAloudProvider`. */
export interface ReadAloudSupport {
    readonly client: ObservableSnapshot<ReadAloudClientLink | undefined>;
    stopItem(sessionId: SessionId, itemId: DecisionItemId, entryIndices?: readonly number[]): void;
    stopEntry(sessionId: SessionId, itemId: DecisionItemId, entryIndex: number): void;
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
//# sourceMappingURL=read-aloud.d.ts.map