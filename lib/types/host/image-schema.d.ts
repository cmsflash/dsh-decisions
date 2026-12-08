/** Client-safe fields of an image reference, shared by the stored, request and result schemas. */
import { z } from 'zod';
import type { AttachmentId } from '@deepseek-ai/dsh-attachment/types';
/** Fields of an image reference as JSON; result schemas use them, since JSON Schema cannot express the brand. */
export declare const imageFieldsShape: {
    name: z.ZodExactOptional<z.ZodString>;
    originalDimensions: z.ZodExactOptional<z.ZodObject<{
        width: z.ZodNumber;
        height: z.ZodNumber;
    }, z.core.$strip>>;
    width: z.ZodNumber;
    height: z.ZodNumber;
    attachmentId: z.ZodString;
    mediaType: z.ZodEnum<{
        "image/png": "image/png";
        "image/jpeg": "image/jpeg";
        "image/webp": "image/webp";
        "image/gif": "image/gif";
    }>;
    bytes: z.ZodNumber;
};
/** Fields of an image reference with its branded id; whether the image exists is checked where it is attached, not here. */
export declare const attachedImageShape: {
    attachmentId: z.ZodPipe<z.ZodString, z.ZodTransform<AttachmentId, string>>;
    name: z.ZodExactOptional<z.ZodString>;
    originalDimensions: z.ZodExactOptional<z.ZodObject<{
        width: z.ZodNumber;
        height: z.ZodNumber;
    }, z.core.$strip>>;
    width: z.ZodNumber;
    height: z.ZodNumber;
    mediaType: z.ZodEnum<{
        "image/png": "image/png";
        "image/jpeg": "image/jpeg";
        "image/webp": "image/webp";
        "image/gif": "image/gif";
    }>;
    bytes: z.ZodNumber;
};
//# sourceMappingURL=image-schema.d.ts.map