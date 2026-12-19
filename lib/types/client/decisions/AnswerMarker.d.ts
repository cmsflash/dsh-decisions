/** The one line that stands in an answered decision's place while the answer can be retracted. */
import type { ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionAnswer } from '../../host/types.ts';
/**
 * Write an answer line.
 * @param answer - the answer in force.
 * @param label - the item's label, for example `D3`.
 * @param t - the copy.
 * @param consequence - what the thread said it did about the answer, if anything.
 * @returns `D3 · A`, or `D3 · "his words…"`, followed by the consequence when it is not empty.
 */
export declare function markerText(answer: DecisionAnswer, label: string, t: TranslateNS<'decisions'>, consequence?: string): string;
/** Props of the marker. */
export interface AnswerMarkerProps {
    readonly answer: DecisionAnswer;
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    /** A request of the item is in flight. */
    readonly busy: boolean;
    /** Keep the moving label and answer in the button when the global page animates them. */
    readonly separateParts: boolean;
    readonly onRetract: (answer: DecisionAnswer) => void;
}
/**
 * Render the marker.
 * @param props - the answer, the label and the retract callback.
 * @returns one line: a button led by the undo arrow that retracts the answer.
 */
export declare function AnswerMarker(props: AnswerMarkerProps): ReactElement;
//# sourceMappingURL=AnswerMarker.d.ts.map