/** One decision: the full item while it is open, one line once it is answered. */
import { type ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionRecord } from '../../host/types.ts';
import type { DecisionsActions } from '../contract.ts';
import type { ItemUi } from './view-store.ts';
/** Props of one decision. The item reads nothing else from where it is mounted. */
export interface DecisionItemProps {
    readonly item: DecisionRecord;
    /** The item's label, for example `D8`. */
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    /** The surface the item is on; sent with every answer and follow-up. */
    readonly from: 'view' | 'page';
    /** The item's view state. */
    readonly ui: ItemUi;
    /** Change the item's view state. */
    readonly onUi: (patch: Partial<ItemUi>) => void;
    /** The requests of the `decisions` Remote. */
    readonly requests: DecisionsActions;
}
/**
 * Render one decision and send what the user does to it.
 * @param props - the decision, its label, the copy, its view state and the requests.
 * @returns the item as the file writes it, with its options as buttons and its two boxes; or, once answered, the one
 * line that retracts the answer on a click and brings the item back as it was.
 */
export declare function DecisionItem(props: DecisionItemProps): ReactElement;
//# sourceMappingURL=DecisionItem.d.ts.map