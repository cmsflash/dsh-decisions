import type { DecisionStore } from './store.ts';
import type { DecisionsFollowFrame } from './types.ts';
/**
 * Follow every stored change as catalog frames.
 * @param store - the store whose changes are followed.
 * @param signal - ends the stream when aborted.
 * @returns one baseline frame, then one frame per stored change in write order.
 */
export declare function followFrames(store: DecisionStore, signal: AbortSignal): AsyncIterable<DecisionsFollowFrame>;
//# sourceMappingURL=feed.d.ts.map