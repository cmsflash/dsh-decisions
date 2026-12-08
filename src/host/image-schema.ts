/** Client-safe fields of an image reference, shared by the stored, request and result schemas. */
import { z } from 'zod'
import type { AttachmentId } from '@deepseek-ai/dsh-attachment/types'
import { brandString } from '@deepseek-ai/dsh-brand'

const dimensions = { width: z.number().int().min(1), height: z.number().int().min(1) }
const attachmentId = z.string().regex(/^sha256:[0-9a-f]{64}$/u)

/** Fields of an image reference as JSON; result schemas use them, since JSON Schema cannot express the brand. */
export const imageFieldsShape = {
  attachmentId,
  mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  bytes: z.number().int().min(1),
  ...dimensions,
  name: z.string().exactOptional(),
  originalDimensions: z.object(dimensions).exactOptional(),
}

/** Fields of an image reference with its branded id; whether the image exists is checked where it is attached, not here. */
export const attachedImageShape = {
  ...imageFieldsShape,
  attachmentId: attachmentId.transform(value => brandString<AttachmentId>(value)),
}
