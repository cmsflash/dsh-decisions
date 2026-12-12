/** Recording and answering questions with attached images (session ids, store ids, and local files). */
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { AttachmentId, ImageAttachmentRef, SaveImageAttachment } from '@deepseek-ai/dsh-attachment/types'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createAssistantMessage, createToolResultMessage, createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ToolExecutionToken, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { renderItem } from '../../src/host/render.ts'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { fixture, NOW, seedDecision, T0, TIME_ZONE } from './tools-a.fixture.ts'

const sessionId = SessionId('root')
const otherSession = SessionId('other')
const askedAt = '2026-11-28T21:14:00-08:00'

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])
const GIF87_BYTES = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 1, 2])
const GIF89_BYTES = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2])
const WEBP_BYTES = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2])

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

function makeRef(seed: string, name?: string, mediaType: ImageAttachmentRef['mediaType'] = 'image/png'): {
  readonly ref: ImageAttachmentRef
  readonly data: Uint8Array
} {
  const data = Uint8Array.from(Buffer.from(seed, 'utf8'))
  const attachmentId = brandString<AttachmentId>(`sha256:${createHash('sha256').update(data).digest('hex')}`)
  return {
    ref: { attachmentId, mediaType, bytes: data.byteLength, width: 10, height: 8, ...name === undefined ? {} : { name } },
    data,
  }
}

async function setup(options: { withAttachments?: boolean; maxImageBytes?: number; maxImagesPerMessage?: number } = {}) {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  const stored = new Map<string, { readonly ref: ImageAttachmentRef; readonly data: Uint8Array }>()
  let failSave: Error | undefined
  let failRead: string | undefined
  const register = (seed: string, name?: string): ImageAttachmentRef => {
    const entry = makeRef(seed, name)
    stored.set(entry.ref.attachmentId, entry)
    return entry.ref
  }
  if (options.withAttachments !== false) {
    f.ctx.provide('attachments', {
      imageLimits: {
        maxImageBytes: options.maxImageBytes ?? 1024,
        maxImagesPerMessage: options.maxImagesPerMessage ?? 3,
        maxMessageImageBytes: 4096,
        maxImagePixels: 100_000,
        maxImageDimension: 1000,
        mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      },
      readImage: async (ref: ImageAttachmentRef) => {
        if (failRead === ref.attachmentId) throw new Error('corrupt image')
        const found = stored.get(ref.attachmentId)
        if (found === undefined) throw new Error(`missing ${ref.attachmentId}`)
        return { ref, data: found.data }
      },
      saveImage: async (input: SaveImageAttachment) => {
        if (failSave !== undefined) throw failSave
        const attachmentId = brandString<AttachmentId>(`sha256:${createHash('sha256').update(input.data).digest('hex')}`)
        const ref: ImageAttachmentRef = {
          attachmentId, mediaType: input.mediaType, bytes: input.data.byteLength, width: 12, height: 9,
          ...input.name === undefined ? {} : { name: input.name },
        }
        stored.set(attachmentId, { ref, data: input.data })
        return ref
      },
    } as never)
  }
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-tool-images-'))
  onTestFinished(async () => { await rm(dir, { recursive: true, force: true }) })
  const runSignal = async (name: string, args: object, signal: AbortSignal): Promise<string> => {
    const tool = f.ctx.tools.getAll().find(candidate => candidate.name === name)!
    const callId = ToolCallId('call-aborted')
    const exec: ToolRunContext = {
      callId, rootCallId: callId, name, arguments: args, signal, token: Symbol('call') as ToolExecutionToken,
      agent: root, deferContext: () => undefined, concludeTurn: () => undefined,
    }
    return ((await tool.execute(args, exec)) as { text: string }).text
  }
  return {
    ...f,
    root,
    dir,
    stored,
    register,
    runSignal,
    setFailSave: (error: Error | undefined) => { failSave = error },
    setFailRead: (id: string | undefined) => { failRead = id },
  }
}

it('records question and answer images from session events, relayed store items, and local image files', async () => {
  const f = await setup({ maxImagesPerMessage: 6 })
  const userImg = f.register('user-shot', 'chat.png')
  const assistantImg = f.register('assistant-fig', 'model.png')
  const toolImg = f.register('tool-shot', 'tool.png')
  const relayedDecisionAnswerImg = f.register('relayed-decision-answer', 'decision.png')
  const relayedDecisionFollowUpImg = f.register('relayed-decision-fu', 'dfu.png')
  const relayedDecisionFollowUpAnswerImg = f.register('relayed-decision-fua', 'dfua.png')
  const relayedQaImg = f.register('relayed-qa', 'qa.png')
  const relayedQaAnswerImg = f.register('relayed-qaa', 'qaa.png')

  // Seed events of every message kind (plus a non-message event) in the calling thread's log.
  f.root.session.append('turn/start', { turn: 1 })
  f.root.session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'QA: what is this?' }, { type: 'image', attachment: userImg }],
    source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  f.root.session.append('assistant/message', {
    turn: 1, step: 1,
    message: createAssistantMessage({
      content: [{ type: 'image', attachment: assistantImg }],
      source: { provider: 'mock', model: 'mock' },
    }),
    stream: [],
  }, { surfaceOp: 'append' })
  f.root.session.append('tool/result', {
    turn: 1, step: 1,
    message: createToolResultMessage({ callId: ToolCallId('c1'), content: [{ type: 'image', attachment: toolImg }], isError: false }),
  }, { surfaceOp: 'append' })

  // Seed another thread's items (decision answer, follow-up, Q&A, and a log entry) for relayed lookup.
  const otherDecision = await seedDecision(f.store, otherSession)
  await f.store.recordAnswer(otherDecision.id, { words: 'See shot.', images: [relayedDecisionAnswerImg], options: [], givenIn: 'view' })
  await f.store.addFollowUp(otherDecision.id, {
    question: 'Why?', images: [relayedDecisionFollowUpImg], answer: 'Because.', answerImages: [relayedDecisionFollowUpAnswerImg], askedIn: 'chat',
  })
  await f.store.askQuestion(otherSession, {
    question: 'Relayed?', images: [relayedQaImg], answer: 'Yes.', answerImages: [relayedQaAnswerImg], askedIn: 'chat',
  })
  await f.store.log(otherSession, { entryKind: 'call', title: 'Logged', text: 'No images.' })

  // Write local PNG, JPEG, GIF87a, GIF89a, WebP, and an extensionless normalized-copy path.
  const pngPath = path.join(f.dir, 'plot.png')
  const jpgPath = path.join(f.dir, 'photo.jpg')
  const gif87Path = path.join(f.dir, 'old.gif')
  const gif89Path = path.join(f.dir, 'anim.gif')
  const webpPath = path.join(f.dir, 'pic.webp')
  const digestPath = path.join(f.dir, 'a'.repeat(64))
  await writeFile(pngPath, PNG_BYTES)
  await writeFile(jpgPath, JPEG_BYTES)
  await writeFile(gif87Path, GIF87_BYTES)
  await writeFile(gif89Path, GIF89_BYTES)
  await writeFile(webpPath, WEBP_BYTES)
  await writeFile(digestPath, PNG_BYTES)

  expect(await f.run('record_question', {
    words: '', asked_at: askedAt,
    images: [userImg.attachmentId, assistantImg.attachmentId, toolImg.attachmentId, relayedDecisionAnswerImg.attachmentId],
    answer: 'See these figures.',
    answer_images: [pngPath, jpgPath, gif87Path, gif89Path, webpPath, digestPath],
  }, f.root)).toBe('Q1 recorded with its answer.')

  const family = f.store.items(sessionId)[0] as QaFamilyRecord
  expect(family.entries[0]?.question).toBe('')
  expect(family.entries[0]?.images).toEqual([userImg, assistantImg, toolImg, relayedDecisionAnswerImg])
  expect(family.entries[0]?.answer).toBe('See these figures.')
  expect(family.entries[0]?.answerImages?.map(image => [image.mediaType, image.name])).toEqual([
    ['image/png', 'plot.png'],
    ['image/jpeg', 'photo.jpg'],
    ['image/gif', 'old.gif'],
    ['image/gif', 'anim.gif'],
    ['image/webp', 'pic.webp'],
    ['image/png', undefined],
  ])

  // Relayed decision follow-up and Q&A images also resolve, and image-only answers work.
  expect(await f.run('record_question', {
    words: 'Relayed follow-up', under: 'Q1', asked_at: askedAt,
    images: [relayedDecisionFollowUpImg.attachmentId, relayedDecisionFollowUpAnswerImg.attachmentId],
    answer_images: [relayedQaImg.attachmentId, relayedQaAnswerImg.attachmentId],
  }, f.root)).toBe('Q1.1 recorded with its answer.')

  const updated = f.store.item(family.id) as QaFamilyRecord
  expect(updated.entries[1]).toMatchObject({
    question: 'Relayed follow-up',
    images: [relayedDecisionFollowUpImg, relayedDecisionFollowUpAnswerImg],
    answer: '',
    answerImages: [relayedQaImg, relayedQaAnswerImg],
    answeredAt: T0,
  })

  // renderItem notes images on both questions and answers, without double spaces on image-only answers.
  const rendered = renderItem(updated, f.store.threadOrDefault(sessionId), TIME_ZONE)
  expect(rendered).toContain('[4 images attached]')
  expect(rendered).toContain('A. See these figures. [6 images attached]')
  expect(rendered).toContain('A. [2 images attached]')
})

it('answers a question with answer_images, supports image-only answers, and clears answerImages when replaced without them', async () => {
  const f = await setup()
  const shot = f.register('answer-shot', 'result.png')
  f.root.session.append('user/message', createUserMessage({
    content: [{ type: 'image', attachment: shot }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })

  const family = await f.store.askQuestion(sessionId, { question: 'Show the chart.', askedIn: 'chat' })
  const decision = await seedDecision(f.store, sessionId)
  await f.store.addFollowUp(decision.id, { question: 'Screenshot?', askedIn: 'chat' })

  expect(await f.run('answer_question', { id: 'Q1', answer_images: [shot.attachmentId] }, f.root)).toBe('Q1 answered.')
  expect((f.store.item(family.id) as QaFamilyRecord).entries[0]).toMatchObject({ answer: '', answerImages: [shot] })

  // Replacing the answer with text alone clears stale answerImages.
  expect(await f.run('answer_question', { id: 'Q1', answer: 'Plain text now.' }, f.root)).toBe('Q1 answered.')
  expect((f.store.item(family.id) as QaFamilyRecord).entries[0]).not.toHaveProperty('answerImages')

  // Answering a decision follow-up with text + answer_images.
  expect(await f.run('answer_question', { id: 'D1.1', answer: 'Here.', answer_images: [shot.attachmentId] }, f.root)).toBe('D1.1 answered.')
  expect((f.store.item(decision.id) as DecisionRecord).followUps[0]).toMatchObject({ answer: 'Here.', answerImages: [shot] })
})

it('refuses invalid, unreadable, oversized, unsupported, and conflicting image inputs before writing', async () => {
  const withoutStore = await setup({ withAttachments: false })
  await expect(withoutStore.run('record_question', {
    words: 'No store', asked_at: askedAt, images: ['/tmp/any.png'],
  }, withoutStore.root)).rejects.toMatchObject({
    code: 'DECISIONS_INVALID_CONTENT', message: 'The Host has no attachment store; images cannot be recorded.',
  })

  const f = await setup({ maxImageBytes: 16, maxImagesPerMessage: 2 })
  const img = f.register('ok-shot', 'ok.png')
  f.root.session.append('user/message', createUserMessage({
    content: [{ type: 'image', attachment: img }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })

  const family = await f.store.askQuestion(sessionId, { question: 'Existing?', askedIn: 'chat' })
  const bad = { code: 'DECISIONS_INVALID_CONTENT' }

  // Conflict with dispatched_to.
  await expect(f.run('record_question', {
    words: 'Both?', asked_at: askedAt, answer_images: [img.attachmentId], dispatched_to: 'Other',
  }, f.root)).rejects.toMatchObject({ ...bad, message: 'Give answer or dispatched_to, not both.' })
  await expect(f.run('answer_question', {
    id: 'Q1', answer_images: [img.attachmentId], dispatched_to: 'Other',
  }, f.root)).rejects.toMatchObject({ ...bad, message: 'Give answer or dispatched_to, not both.' })

  // Limit exceeded.
  await expect(f.run('record_question', {
    words: 'Too many', asked_at: askedAt, images: [img.attachmentId, img.attachmentId, img.attachmentId],
  }, f.root)).rejects.toMatchObject({ ...bad, message: 'Attach at most 2 images.' })

  // Unknown attachment id.
  const unknownId = `sha256:${'f'.repeat(64)}`
  await expect(f.run('record_question', {
    words: 'Unknown', asked_at: askedAt, images: [unknownId],
  }, f.root)).rejects.toMatchObject({ ...bad, message: expect.stringContaining(`Unknown image attachment ${unknownId}`) })

  // Unreadable stored attachment.
  f.setFailRead(img.attachmentId)
  await expect(f.run('record_question', {
    words: 'Corrupt', asked_at: askedAt, images: [img.attachmentId],
  }, f.root)).rejects.toMatchObject({ ...bad, message: expect.stringContaining(`Image attachment ${img.attachmentId} could not be read`) })
  f.setFailRead(undefined)

  // Invalid reference (relative / empty).
  await expect(f.run('record_question', {
    words: 'Rel', asked_at: askedAt, images: ['relative.png'],
  }, f.root)).rejects.toMatchObject({ ...bad, message: expect.stringContaining('Invalid image reference "relative.png"') })

  // Missing file, directory, oversized file, aborted read, non-image bytes, and saveImage failure.
  const missing = path.join(f.dir, 'missing.png')
  await expect(f.run('record_question', {
    words: 'Missing', asked_at: askedAt, images: [missing],
  }, f.root)).rejects.toMatchObject({ ...bad, message: expect.stringContaining(`Image file "${missing}" could not be read`) })

  await expect(f.run('record_question', {
    words: 'Dir', asked_at: askedAt, images: [f.dir],
  }, f.root)).rejects.toMatchObject({ ...bad, message: `Image path "${f.dir}" is not a regular file.` })

  const big = path.join(f.dir, 'big.png')
  await writeFile(big, new Uint8Array(32))
  await expect(f.run('record_question', {
    words: 'Big', asked_at: askedAt, images: [big],
  }, f.root)).rejects.toMatchObject({ ...bad, message: `Image file "${big}" exceeds the size limit.` })

  const good = path.join(f.dir, 'good.png')
  await writeFile(good, PNG_BYTES)
  const aborted = new AbortController()
  aborted.abort(new Error('cancelled'))
  await expect(f.runSignal('record_question', {
    words: 'Aborted', asked_at: askedAt, images: [good],
  }, aborted.signal)).rejects.toMatchObject({ ...bad, message: expect.stringContaining(`Image file "${good}" could not be read`) })

  const textFile = path.join(f.dir, 'note.txt')
  await writeFile(textFile, 'not an image')
  await expect(f.run('record_question', {
    words: 'Text', asked_at: askedAt, images: [textFile],
  }, f.root)).rejects.toMatchObject({ ...bad, message: `Image file "${textFile}" is not a supported PNG, JPEG, WebP or GIF image.` })

  f.setFailSave(new Error('disk full'))
  await expect(f.run('record_question', {
    words: 'Save fail', asked_at: askedAt, images: [good],
  }, f.root)).rejects.toMatchObject({ ...bad, message: expect.stringContaining(`Image file "${good}" could not be stored`) })
  f.setFailSave(undefined)

  // Nothing extra was recorded, and Q1 remains unanswered.
  expect(f.store.items(sessionId)).toHaveLength(1)
  expect((f.store.item(family.id) as QaFamilyRecord).entries[0]).not.toHaveProperty('answer')
})
