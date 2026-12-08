/** Upload and display of attached images through the services the application already runs. */
import type { Context } from '@deepseek-ai/cordis';
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment/types';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AttachedImage } from '../../host/types.ts';
/** Media types the Host stores as prompt images. */
export declare const IMAGE_TYPES: readonly ImageMediaType[];
/** Outcome of one upload: the stored image, or the Host's reason for refusing it. */
export type UploadOutcome = {
    readonly ok: true;
    readonly image: AttachedImage;
} | {
    readonly ok: false;
    readonly message: string;
};
/** What the views need to attach and show images. */
export interface ImageSupport {
    /** Store one image for the thread; absent when this page cannot upload, which hides the attach controls. */
    readonly upload?: ((sessionId: SessionId, file: File) => Promise<UploadOutcome>) | undefined;
    /** Resolve a browser URL for a stored image; the URL lives as long as the plugin. */
    readonly load: (sessionId: SessionId, image: AttachedImage) => Promise<string>;
}
/**
 * Tell whether a file is an image the Host accepts.
 * @param file - a pasted, dropped or picked file.
 * @returns whether its type is one of {@link IMAGE_TYPES}.
 */
export declare function isImageFile(file: File): boolean;
/**
 * Bind image upload and display to the application's upload service and Session Remote.
 * @param ctx - the plugin context; the object URLs it creates are revoked when it is disposed.
 * @returns the image support the views use.
 */
export declare function createImageSupport(ctx: Context): ImageSupport;
//# sourceMappingURL=images.d.ts.map