/** A one-line text box that grows as the user types and sends on Enter, with images pasted, dropped or picked. */
import { type ReactElement } from 'react';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AttachedImage } from '../../host/types.ts';
/**
 * Render the inline box of an item.
 * @param props.draftKey - storage key preserving unsent text and images across view and thread switches.
 * @param props.sessionId - the thread images are uploaded to.
 * @param props.placeholder - text shown while the box is empty; also its accessible name.
 * @param props.sendLabel - accessible name of the send button.
 * @param props.onSend - receives the trimmed text, which may be empty when images are attached, and the images; the box is
 * disabled until it settles and keeps the text and images when it rejects.
 * @returns the box with its attach and send buttons.
 */
export declare function InlineInput(props: {
    readonly draftKey: string;
    readonly sessionId: SessionId;
    readonly placeholder: string;
    readonly sendLabel: string;
    readonly onSend: (text: string, images: readonly AttachedImage[]) => Promise<void>;
    /** Which box of the item this is, for plugins that focus it. */
    readonly box?: 'follow-up';
}): ReactElement;
//# sourceMappingURL=InlineInput.d.ts.map