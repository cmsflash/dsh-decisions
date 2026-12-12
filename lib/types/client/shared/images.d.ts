/** Attached images: the context a view provides, the strip under a question or an answer, and the images of a box. */
import { type ClipboardEvent, type DragEvent, type ReactElement, type ReactNode } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AttachedImage } from '../../host/types.ts';
import { type ImageSupport } from '../data/images.ts';
/**
 * Give the items below what they need to attach and show images.
 * @param props.support - the image support; when absent, boxes have no attach controls and stored images are not shown.
 * @param props.t - the namespace's translator.
 * @param props.children - the view.
 * @returns the children.
 */
export declare function ImagesProvider(props: {
    readonly support: ImageSupport | undefined;
    readonly t: TranslateNS<'decisions'>;
    readonly children: ReactNode;
}): ReactElement;
/**
 * Show the images attached to a question or an answer.
 * @param props.sessionId - the thread the images were uploaded to.
 * @param props.images - the images, in the order attached.
 * @returns a row of thumbnails that open the full image, or nothing when there are none or no view provides support.
 */
export declare function ImageStrip(props: {
    readonly sessionId: SessionId;
    readonly images: readonly AttachedImage[] | undefined;
}): ReactElement | null;
/**
 * Tell whether any of the questions carries images on its question or answer, so a body without them keeps its single Markdown piece.
 * @param entries - the questions.
 * @returns whether one has an image.
 */
export declare function withImages(entries: readonly {
    readonly images?: readonly AttachedImage[] | undefined;
    readonly answerImages?: readonly AttachedImage[] | undefined;
}[]): boolean;
/**
 * Show one question, any images attached to it, its answer, and any images attached to that answer.
 * @param props.question - the question's Markdown line.
 * @param props.answer - the answer's Markdown, when there is one.
 * @param props.images - the images attached to the question.
 * @param props.answerImages - the images attached to the answer.
 * @param props.sessionId - the thread the images were uploaded to.
 * @param props.labels - the Markdown labels of the surface.
 * @returns one Markdown piece without images; with images, the text split around each thumbnail strip.
 */
export declare function EntryText(props: {
    readonly question: string;
    readonly answer: string | undefined;
    readonly images: readonly AttachedImage[] | undefined;
    readonly answerImages?: readonly AttachedImage[] | undefined;
    readonly sessionId: SessionId;
    readonly labels: MarkdownLabels;
}): ReactElement;
/**
 * Explain a refused answer or question that carried images.
 * @param error - the Remote error of the request.
 * @param t - the copy.
 * @returns the explanation when the thread's model cannot read images, otherwise nothing, so the caller's generic line shows.
 */
export declare function sendFailureText(error: {
    readonly code: string;
    readonly details?: unknown;
}, t: TranslateNS<'decisions'>): string | undefined;
/** The images of one box and the controls that add them. */
export interface ImageInput {
    /** The stored images, in the order attached. */
    readonly images: readonly AttachedImage[];
    /** An image is still uploading or was refused: the box cannot send until it is done or removed. */
    readonly blocking: boolean;
    /** Remove every image and the saved copy, after a send was recorded. */
    clear(): void;
    /** Spread on the box: dropping image files attaches them. */
    readonly boxProps: {
        readonly onDragOver?: (event: DragEvent) => void;
        readonly onDrop?: (event: DragEvent) => void;
    };
    /** Spread on the text area: pasting image files attaches them. */
    readonly areaProps: {
        readonly onPaste?: (event: ClipboardEvent) => void;
    };
    /** The thumbnails, shown above the text. */
    readonly strip: ReactNode;
    /** The attach button, shown before the send button. */
    readonly button: ReactNode;
}
/**
 * Hold the images of one box, saved in browser storage beside its text once stored.
 * @param key - storage suffix of the box's saved images.
 * @param sessionId - the thread the images are uploaded to.
 * @returns the images and the controls; without image support, no images and no controls.
 */
export declare function useImageInput(key: string, sessionId: SessionId): ImageInput;
//# sourceMappingURL=images.d.ts.map