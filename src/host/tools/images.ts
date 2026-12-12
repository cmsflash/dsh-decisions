/** Resolve image references passed to `record_question` or `answer_question` into stored attachments. */
import { readFile, stat } from 'node:fs/promises'
import { basename, isAbsolute } from 'node:path'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { AttachmentStore, ImageMediaType } from '@deepseek-ai/dsh-attachment'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { DecisionStore } from '../store.ts'
import type { AttachedImage } from '../types.ts'
import type { ToolDeps } from './deps.ts'
import { invalid } from './shared.ts'

const ATTACHMENT_ID = /^sha256:[0-9a-f]{64}$/u
const DIGEST_NAME = /^[0-9a-f]{64}$/u

/** Detect PNG, JPEG, GIF or WebP from leading header bytes so extensionless normalized copies also resolve. */
function mediaTypeOf(data: Uint8Array): ImageMediaType | undefined {
  if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
    && data[4] === 0x0d && data[5] === 0x0a && data[6] === 0x1a && data[7] === 0x0a) return 'image/png'
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg'
  if (data.length >= 6 && data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x38
    && (data[4] === 0x37 || data[4] === 0x39) && data[5] === 0x61) return 'image/gif'
  if (data.length >= 12 && data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46
    && data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50) return 'image/webp'
  return undefined
}

function blocksOf(event: SessionEvent): readonly ContentBlock[] {
  if (event.type === 'user/message') return event.data.content
  if (event.type === 'assistant/message' || event.type === 'tool/result') return event.data.message.content
  return []
}

function knownImages(store: DecisionStore, agent: Agent): Map<string, AttachedImage> {
  const known = new Map<string, AttachedImage>()
  const add = (images: readonly AttachedImage[] | undefined): void => {
    for (const image of images ?? []) known.set(image.attachmentId, image)
  }
  for (const item of store.allReadableItems()) {
    if (item.kind === 'decision') {
      for (const answer of item.answers) add(answer.images)
      for (const entry of item.followUps) {
        add(entry.images)
        add(entry.answerImages)
      }
    } else if (item.kind === 'qa') {
      for (const entry of item.entries) {
        add(entry.images)
        add(entry.answerImages)
      }
    }
  }
  for (const event of agent.session.snapshotEvents()) {
    for (const block of blocksOf(event)) {
      if (block.type === 'image') known.set(block.attachment.attachmentId, block.attachment)
    }
  }
  return known
}

async function fromFile(
  attachments: AttachmentStore,
  filePath: string,
  signal: AbortSignal,
): Promise<AttachedImage> {
  let info: Awaited<ReturnType<typeof stat>>
  try {
    info = await stat(filePath)
  } catch (error: unknown) {
    invalid(`Image file "${filePath}" could not be read: ${String(error)}`)
  }
  if (!info.isFile()) invalid(`Image path "${filePath}" is not a regular file.`)
  if (info.size > attachments.imageLimits.maxImageBytes) invalid(`Image file "${filePath}" exceeds the size limit.`)
  let data: Uint8Array
  try {
    data = new Uint8Array(await readFile(filePath, { signal }))
  } catch (error: unknown) {
    invalid(`Image file "${filePath}" could not be read: ${String(error)}`)
  }
  const mediaType = mediaTypeOf(data)
  if (mediaType === undefined) invalid(`Image file "${filePath}" is not a supported PNG, JPEG, WebP or GIF image.`)
  const base = basename(filePath)
  const name = DIGEST_NAME.test(base) ? undefined : base
  try {
    return await attachments.saveImage({ data, mediaType, ...name === undefined ? {} : { name } })
  } catch (error: unknown) {
    invalid(`Image file "${filePath}" could not be stored: ${String(error)}`)
  }
}

/**
 * Turn attachment ids and local image file paths into verified stored image references.
 * @param deps - the store and plugin context, providing the attachment store.
 * @param agent - the calling thread, whose session events supply attachment metadata for `sha256:...` ids.
 * @param refs - attachment ids (`sha256:...`) or absolute local image paths.
 * @param signal - cancellation signal for attachment and file reads.
 * @returns the resolved stored references, or `undefined` when none were given.
 */
export async function resolveToolImages(
  deps: ToolDeps,
  agent: Agent,
  refs: readonly string[] | undefined,
  signal: AbortSignal,
): Promise<readonly AttachedImage[] | undefined> {
  if (refs === undefined || refs.length === 0) return undefined
  const attachments = deps.ctx.get('attachments')
  if (attachments === undefined) invalid('The Host has no attachment store; images cannot be recorded.')
  const limit = attachments.imageLimits.maxImagesPerMessage
  if (refs.length > limit) invalid(`Attach at most ${limit} images.`)
  let known: Map<string, AttachedImage> | undefined
  const resolved: AttachedImage[] = []
  for (const raw of refs) {
    const value = raw.trim()
    if (ATTACHMENT_ID.test(value)) {
      known ??= knownImages(deps.store, agent)
      const ref = known.get(value)
      if (ref === undefined) {
        invalid(`Unknown image attachment ${value}. Give an attachment id from this thread or another recorded item, or an absolute local image file path.`)
      }
      try {
        resolved.push((await attachments.readImage(ref, signal)).ref)
      } catch (error: unknown) {
        invalid(`Image attachment ${value} could not be read: ${String(error)}`)
      }
    } else if (isAbsolute(value)) {
      resolved.push(await fromFile(attachments, value, signal))
    } else {
      invalid(`Invalid image reference "${value}". Give a sha256:... attachment id or an absolute local image file path.`)
    }
  }
  return resolved
}
