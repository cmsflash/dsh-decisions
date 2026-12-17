/** Trailing open-decision count for the global Decisions sidebar entry. */
import { type ReactNode } from 'react';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { CatalogState } from '../contract.ts';
/** Injected catalog source for the sidebar count. */
export interface DecisionsPanelCountInjected {
    readonly hooks: {
        readonly catalog: ObservableSnapshot<CatalogState>;
    };
}
/** Full props of the sidebar decision count. */
export type DecisionsPanelCountProps = PropsRuntime<'sidebar.panellist.trailing'> & InjectFace<DecisionsPanelCountInjected> & PropsLocale<'decisions'>;
/**
 * Render the number of non-archived decisions waiting on the user, or nothing at zero.
 * The visible number is decorative; the hidden sentence describes the row's button.
 * @param props - the catalog and workspace hooks, row width state, and localized copy.
 * @returns the count, or null.
 */
export declare function DecisionsPanelCount({ useCatalog, useWorkspaces, wide, t }: DecisionsPanelCountProps): ReactNode;
//# sourceMappingURL=DecisionsPanelCount.d.ts.map