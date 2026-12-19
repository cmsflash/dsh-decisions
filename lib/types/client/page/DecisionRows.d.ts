/** Decision rows and their expanded, interactive bodies on the global page and in Manager panels. */
import { type CSSProperties, type ReactElement } from 'react';
import type { ItemSummary } from '../../host/types.ts';
import { type CollapseReveal } from '../decisions/DecisionItem.tsx';
import { type PageItemFace } from './shared.ts';
/** Props of one expanded decision body. */
export interface ExpandedDecisionProps extends PageItemFace {
    readonly summary: ItemSummary;
    readonly archived?: boolean;
    readonly onRemoved?: (() => void) | undefined;
    readonly collapseReveal?: CollapseReveal | undefined;
}
/**
 * Scroll the nearest vertical scroll container so a collapsed global row sits back in view.
 * @param row - the collapsed decision row element.
 * @param alignTop - align the row to the top edge even when scroll anchoring left it lower in the viewport.
 */
export declare function revealRow(row: HTMLElement, alignTop?: boolean): void;
/**
 * Mount one full decision body on demand, using the same component as the per-thread view.
 * @param props - summary, per-thread body hooks, actions and Markdown link handlers.
 * @returns the full interactive item, or the text alone of an archived thread's item.
 */
export declare function ExpandedDecision(props: ExpandedDecisionProps): ReactElement;
/**
 * Render one collapsible summary row on the global Decisions page.
 * @param props - summary, its thread, and the shared item face.
 * @returns the row and, while expanded, its complete item; once the item is answered, its marker alone, in the row's
 * place, until the answer can no longer be retracted.
 */
export declare function DecisionSummaryRow(props: ExpandedDecisionProps): ReactElement | null;
/**
 * Give a nested thread group its relative indentation through one runtime layout value.
 * @param depth - nesting level, starting at zero.
 * @returns the custom property consumed by the page stylesheet.
 */
export declare function depthStyle(depth: number): CSSProperties;
//# sourceMappingURL=DecisionRows.d.ts.map