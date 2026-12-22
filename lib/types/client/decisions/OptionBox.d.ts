/** A text box of an item that starts at one line; the item owns its text, the box its attached images. */
import { type ReactElement } from 'react';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AttachedImage } from '../../host/types.ts';
/** Props of an item's text box. */
export interface OptionBoxProps {
    readonly value: string;
    readonly onChange: (value: string) => void;
    /** Storage suffix of the box's saved images. */
    readonly imagesKey: string;
    /** The thread images are uploaded to. */
    readonly sessionId: SessionId;
    /** Text shown while the box is empty; also its accessible name. */
    readonly placeholder: string;
    /** Accessible name of the send button. */
    readonly sendLabel: string;
    /** A request of the item is in flight: nothing can be sent. */
    readonly busy: boolean;
    /** This box's own submit request is in flight. */
    readonly sending?: boolean;
    /** Another control on the same item is in flight. */
    readonly dimmed?: boolean;
    /** Send the trimmed text and the attached images; resolves whether it was recorded, which clears the images. */
    readonly onSend: (text: string, images: readonly AttachedImage[]) => Promise<boolean>;
    /** Which box of the item this is, for plugins that focus it. */
    readonly box?: 'answer' | 'follow-up';
}
/**
 * Render a text box of an item: Enter or the button sends, Shift+Enter breaks the line. Images can be pasted, dropped or
 * picked; the text may then be empty.
 * @param props - the text, its setter and the send callback.
 * @returns the box with its attach and send buttons.
 */
export declare function OptionBox(props: OptionBoxProps): ReactElement;
//# sourceMappingURL=OptionBox.d.ts.map