// @vitest-environment jsdom
/** Image upload goes through the application's upload service; display reads the stored bytes once per image. */
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createImageSupport, isImageFile } from '../../src/client/data/images.ts'

const thread = SessionId('thread')
const image = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 3, width: 1, height: 1 } as never
const other = { attachmentId: `sha256:${'b'.repeat(64)}`, mediaType: 'image/png', bytes: 3, width: 1, height: 1 } as never

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function urls() {
  const created: string[] = []
  const revoked: string[] = []
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: () => { created.push(`blob:${created.length}`); return created.at(-1)! },
    revokeObjectURL: (url: string) => { revoked.push(url) },
  }))
  return { created, revoked }
}

async function bench(services: { fileUpload?: object; session?: object } = {}) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  if (services.session !== undefined) {
    ctx.provide('remote', { session: services.session })
    ctx.provide('remote.session', services.session)
  }
  if (services.fileUpload !== undefined) ctx.provide('fileUpload', services.fileUpload)
  const fork = ctx.plugin({ name: 'images', apply: () => {} })
  await fork
  const support = createImageSupport(fork.ctx)
  await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
  return { ctx, support }
}

it('accepts the four stored image types only', () => {
  expect(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'text/plain'].map(type => isImageFile(new File(['x'], 'f', { type }))))
    .toEqual([true, true, true, true, false, false])
})

it('offers no upload without the upload service', async () => {
  const { support } = await bench()
  expect(support.upload).toBeUndefined()
})

it('uploads through the service and reports its refusals and failures as text', async () => {
  const uploadImage = vi.fn()
    .mockResolvedValueOnce({ ok: true, value: { receiptId: 'r', image } })
    .mockResolvedValueOnce({ ok: false, error: { code: 'session/attachment-invalid', message: 'Too large.' } })
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce('dropped')
  const { support } = await bench({ fileUpload: { uploadImage } })
  const upload = support.upload!
  const named = new File(['x'], 'red.png', { type: 'image/png' })
  expect(await upload(thread, named)).toEqual({ ok: true, image })
  expect(uploadImage).toHaveBeenLastCalledWith(thread, named, 'image/png', 'red.png')
  const unnamed = new File(['x'], '', { type: 'image/png' })
  expect(await upload(thread, unnamed)).toEqual({ ok: false, message: 'Too large.' })
  expect(uploadImage).toHaveBeenLastCalledWith(thread, unnamed, 'image/png', undefined)
  expect(await upload(thread, named)).toEqual({ ok: false, message: 'offline' })
  expect(await upload(thread, named)).toEqual({ ok: false, message: 'dropped' })
})

it('says so when the upload service went away after the box was drawn', async () => {
  const { ctx, support } = await bench({ fileUpload: { uploadImage: vi.fn() } })
  const upload = support.upload!
  ctx.set('fileUpload', undefined)
  expect(await upload(thread, new File(['x'], 'red.png', { type: 'image/png' }))).toEqual({ ok: false, message: 'Uploads are not available on this page.' })
})

it('reads each image once, tries a failed read again, and revokes every URL with the plugin', async () => {
  const { created, revoked } = urls()
  const attachment = vi.fn()
    .mockResolvedValueOnce({ ok: true, value: { attachment: image, data: btoa('png') } })
    .mockResolvedValueOnce({ ok: false, error: { code: 'session/attachment-invalid', message: 'gone' } })
    .mockResolvedValueOnce({ ok: true, value: { attachment: other, data: btoa('png') } })
  const { ctx, support } = await bench({ session: { attachment } })
  expect(await support.load(thread, image)).toBe('blob:0')
  expect(await support.load(thread, image)).toBe('blob:0')
  await expect(support.load(thread, other)).rejects.toThrow('gone')
  expect(await support.load(thread, other)).toBe('blob:1')
  expect(attachment).toHaveBeenCalledTimes(3)
  expect(attachment).toHaveBeenCalledWith({ sessionId: thread, attachment: image })
  await ctx.fiber.dispose()
  expect(revoked).toEqual(created)
})

it('refuses to read without the session Remote', async () => {
  const { support } = await bench()
  await expect(support.load(thread, image)).rejects.toThrow('The session Remote is not available.')
})
