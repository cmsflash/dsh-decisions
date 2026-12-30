/** Spoken text resolution and optional Host registration with `@dsh-external/dsh-read-aloud`. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionStore } from './store.ts';
/** Source name registered on `ctx.readAloud`. */
export declare const READ_ALOUD_SOURCE = "decisions";
/** One labelled spoken section of a decision reading. */
export interface SpokenPart {
    readonly text: string;
    readonly label?: string;
}
/** Spoken content returned to `ReadAloudService.sourceAudio`. */
export interface SpokenContent {
    readonly text: string;
    readonly kind: 'markdown';
    readonly parts?: readonly SpokenPart[];
}
/** Structural subset of `@dsh-external/dsh-read-aloud`'s `ReadAloudService`. */
export interface ReadAloudHostService {
    registerSource?: (name: string, resolver: (request: {
        readonly sessionId: SessionId;
        readonly key: string;
    }, signal: AbortSignal) => Promise<SpokenContent | undefined>) => () => void;
    pregenerateSource?: (request: {
        readonly sessionId: SessionId;
        readonly source: string;
        readonly key: string;
    }) => void;
}
/**
 * Resolve spoken Markdown for one decision core or one answered follow-up / Q&A entry.
 * @param store - the Host decision store.
 * @param request - owning session id and encoded target key (`<itemId>:core` or `<itemId>:entry:<n>`).
 * @returns Markdown prose for `dsh-read-aloud` to clean and synthesize, or `undefined` when missing/unanswered.
 */
export declare function resolveDecisionSpeech(store: Pick<DecisionStore, 'item' | 'archivedItem' | 'thread'>, request: {
    readonly sessionId: SessionId;
    readonly key: string;
}): SpokenContent | undefined;
/**
 * Optionally register the `'decisions'` reading source whenever `@dsh-external/dsh-read-aloud` provides `ctx.readAloud`,
 * and pre-generate audio for newly raised/rewritten open decisions and answered follow-ups/Q&As.
 * @param ctx - Host plugin context.
 * @param store - the opened decision store.
 */
export declare function registerDecisionsReadAloud(ctx: Context, store: Pick<DecisionStore, 'item' | 'archivedItem' | 'thread' | 'onChange'>, resolveAgent?: (sessionId: SessionId) => Promise<SpokenContent | undefined>): void;
//# sourceMappingURL=read-aloud.d.ts.map