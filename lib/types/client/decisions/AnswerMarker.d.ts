/** The one line that stands in an answered decision's place. */
import type { ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionAnswer } from '../../host/types.ts';
import type { MarkerState } from './marker-state.ts';
/** A marker that is a line: every state but the full item. */
export type MarkerLine = Exclude<MarkerState, {
    kind: 'open';
}>;
/**
 * Write the marker line.
 * @param marker - the marker state.
 * @param label - the item's label, for example `D3`.
 * @param t - the copy.
 * @returns `D3 · A`, or `D3 · "his words…"`; once the thread carried the answer out, followed by what the thread
 * said it did when it said anything.
 */
export declare function markerText(marker: MarkerLine, label: string, t: TranslateNS<'decisions'>): string;
/** Props of the marker. */
export interface AnswerMarkerProps {
    readonly marker: MarkerLine;
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    /** A request of the item is in flight. */
    readonly busy: boolean;
    readonly onRetract: (answer: DecisionAnswer) => void;
}
/**
 * Render the marker.
 * @param props - the marker state, the label and the retract callback.
 * @returns one line: a button led by the undo arrow that retracts the answer while it can be retracted, and plain
 * text with no glyph once the thread carried it out.
 */
export declare function AnswerMarker(props: AnswerMarkerProps): ReactElement;
//# sourceMappingURL=AnswerMarker.d.ts.map