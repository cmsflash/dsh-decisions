/**
 * The options of a decision: one bordered list of rows, each a button that sends its letter, and a last row with the
 * box for an answer in the user's own words.
 */
import type { ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { AttachedImage, DecisionRecord } from '../../host/types.ts';
/** Props of the option list. */
export interface OptionListProps {
    readonly item: DecisionRecord;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    /** The request of the item in flight, for example `option:A`. */
    readonly pending: string | null;
    readonly onOption: (letter: string) => void;
    readonly draft: string;
    readonly onDraft: (value: string) => void;
    /** Storage suffix of the box's saved images. */
    readonly imagesKey: string;
    /** Resolves whether the answer was recorded. */
    readonly onText: (text: string, images: readonly AttachedImage[]) => Promise<boolean>;
}
/**
 * Render the options of a decision.
 * @param props - the decision, the copy and the answer callbacks.
 * @returns the bordered list. A click, a tap, Enter or Space on a row sends its letter at once; the second click of a
 * double-click sends nothing, and a click on a link inside a row opens the link. A row's text cannot be selected.
 */
export declare function OptionList(props: OptionListProps): ReactElement;
//# sourceMappingURL=OptionList.d.ts.map