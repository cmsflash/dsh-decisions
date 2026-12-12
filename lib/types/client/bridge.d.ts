/**
 * The `decisionsBridge` service: what another plugin of the page, such as the Creator Micro pad, needs to read the
 * items, answer them and bring one into view without rendering the views itself.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionItemId } from '../host/types.ts';
import type { AreaDeps, CatalogState, DecisionsActions, DecisionsViewId, ThreadBodiesState } from './contract.ts';
/** A text box of an item: the decision's own-answer box, or the follow-up box of a decision or question. */
export type ItemBox = 'answer' | 'follow-up';
/** How strongly the marked item is outlined. */
export type MarkEmphasis = 'active' | 'quiet';
/** What the bridge gives other plugins. */
export interface DecisionsBridge {
    readonly catalog: ObservableSnapshot<CatalogState>;
    /** Full item bodies of one thread; subscribing fetches them. */
    bodies(sessionId: SessionId): ObservableSnapshot<ThreadBodiesState>;
    readonly actions: Pick<DecisionsActions, 'answer' | 'cancelAnswer'>;
    /**
     * Select a view of the open thread, then bring an item into view and focus one of its boxes.
     * @returns false when the view's tab or the item is not on the page.
     */
    show(view: DecisionsViewId, itemId?: DecisionItemId, box?: ItemBox): Promise<boolean>;
    /** Scroll an item into view when its view is already shown; nothing otherwise. */
    reveal(itemId: DecisionItemId): void;
    /**
     * Outline one item wherever it is shown, or none.
     * @param emphasis - `active` (default) while the other plugin is in use; `quiet` once it has gone idle.
     */
    mark(itemId: DecisionItemId | null, emphasis?: MarkEmphasis): void;
}
/**
 * Create the bridge for one plugin lifetime.
 * @param ctx - the plugin context, for the view labels.
 * @param deps - the shared data sources and actions.
 * @returns the bridge and its disposer.
 */
export declare function createBridge(ctx: Context, deps: AreaDeps): {
    readonly bridge: DecisionsBridge;
    dispose(): void;
};
//# sourceMappingURL=bridge.d.ts.map