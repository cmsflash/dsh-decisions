/** A text box of an item that starts at one line; the item owns its text. */
import { type ReactElement } from 'react';
/** Props of an item's text box. */
export interface OptionBoxProps {
    readonly value: string;
    readonly onChange: (value: string) => void;
    /** Text shown while the box is empty; also its accessible name. */
    readonly placeholder: string;
    /** Accessible name of the send button. */
    readonly sendLabel: string;
    /** A request of the item is in flight: nothing can be sent. */
    readonly busy: boolean;
    /** Send the trimmed text. */
    readonly onSend: (text: string) => void;
}
/**
 * Render a text box of an item: Enter or the button sends, Shift+Enter breaks the line.
 * @param props - the text, its setter and the send callback.
 * @returns the box with its send button.
 */
export declare function OptionBox(props: OptionBoxProps): ReactElement;
//# sourceMappingURL=OptionBox.d.ts.map