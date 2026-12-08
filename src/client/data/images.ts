/** Upload and display of attached images through the services the application already runs. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment/types'
import type {} from '@deepseek-ai/dsh-client-file-upload/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AttachedImage } from '../../host/types.ts'

/** Media types the Host stores as prompt images. */
export const IMAGE_TYPES: readonly ImageMediaType[] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

/** Outcome of one upload: the stored image, or the Host's reason for refusing it. */
export type UploadOutcome = { readonly ok: true; readonly image: AttachedImage } | { readonly ok: false; readonly message: string }

/** What the views need to attach and show images. */
export interface ImageSupport {
  /** Store one image for the thread; absent when this page cannot upload, which hides the attach controls. */
  readonly upload?: ((sessionId: SessionId, file: File) => Promise<UploadOutcome>) | undefined
  /** Resolve a browser URL for a stored image; the URL lives as long as the plugin. */
  readonly load: (sessionId: SessionId, image: AttachedImage) => Promise<string>
}

/**
 * Tell whether a file is an image the Host accepts.
 * @param file - a pasted, dropped or picked file.
 * @returns whether its type is one of {@link IMAGE_TYPES}.
 */
export function isImageFile(file: File): boolean {
  return (IMAGE_TYPES as readonly string[]).includes(file.type)
}

function base64Bytes(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data)
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

/**
 * Bind image upload and display to the application's upload service and Session Remote.
 * @param ctx - the plugin context; the object URLs it creates are revoked when it is disposed.
 * @returns the image support the views use.
 */
export function createImageSupport(ctx: Context): ImageSupport {
  const urls = new Map<string, Promise<string>>()
  const remote: { session?: Context['remote']['session'] | undefined } = {}
  ctx.inject(['remote.session'], (inner) => {
    inner.effect(() => {
      remote.session = inner.remote.session
      return () => { remote.session = undefined }
    }, 'decisions: session Remote for images')
  })
  const created = new Set<string>()
  ctx.effect(() => () => {
    for (const url of created) URL.revokeObjectURL(url)
    created.clear()
    urls.clear()
  }, 'decisions: image URLs')
  const upload = async (sessionId: SessionId, file: File): Promise<UploadOutcome> => {
    const fileUpload = ctx.get('fileUpload')
    if (fileUpload === undefined) return { ok: false, message: 'Uploads are not available on this page.' }
    const name = file.name === '' ? undefined : file.name
    try {
      const result = await fileUpload.uploadImage(sessionId, file, file.type as ImageMediaType, name)
      return result.ok ? { ok: true, image: result.value.image } : { ok: false, message: result.error.message }
    } catch (error: unknown) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }
  const load = (sessionId: SessionId, image: AttachedImage): Promise<string> => {
    const cached = urls.get(image.attachmentId)
    if (cached !== undefined) return cached
    const session = remote.session
    if (session === undefined) return Promise.reject(new Error('The session Remote is not available.'))
    const pending = session.attachment({ sessionId, attachment: image }).then((result) => {
      if (!result.ok) throw new Error(result.error.message)
      const url = URL.createObjectURL(new Blob([base64Bytes(result.value.data)], { type: result.value.attachment.mediaType }))
      created.add(url)
      return url
    })
    urls.set(image.attachmentId, pending)
    // A failed read is tried again the next time the image is shown.
    pending.catch(() => { urls.delete(image.attachmentId) })
    return pending
  }
  return {
    // The upload service may load after this plugin; it is looked up when a box renders.
    get upload() { return ctx.get('fileUpload') === undefined ? undefined : upload },
    load,
  }
}
