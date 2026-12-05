/** A one-line text box that grows as the user types and sends on Enter. */
import { type ReactElement } from 'react';
/**
 * Render the inline box of an item.
 * @param props.draftKey - storage key preserving unsent text across view and thread switches.
 * @param props.placeholder - text shown while the box is empty; also its accessible name.
 * @param props.sendLabel - accessible name of the send button.
 * @param props.onSend - receives the trimmed text; the box is disabled until it settles and keeps the text when it rejects.
 * @returns the box with its send button.
 */
export declare function InlineInput(props: {
    readonly draftKey: string;
    readonly placeholder: string;
    readonly sendLabel: string;
    readonly onSend: (text: string) => Promise<void>;
}): ReactElement;
//# sourceMappingURL=InlineInput.d.ts.map