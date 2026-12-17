// @vitest-environment jsdom
/** Boxes take pasted, dropped and picked images; questions and answers show the images attached to them. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ImageSupport, UploadOutcome } from '../../src/client/data/images.ts'
import { OptionBox } from '../../src/client/decisions/OptionBox.tsx'
import { InlineInput } from '../../src/client/shared/InlineInput.tsx'
import { itemMarkdownLabels } from '../../src/client/shared/ItemMarkdown.tsx'
import { EntryText, ImageStrip, ImagesProvider, sendFailureText, withImages } from '../../src/client/shared/images.tsx'
import css from '../../src/client/shared/images.module.css'

const thread = SessionId('thread')
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })
const t = ((key: string, values?: Record<string, unknown>) => `${key}${values === undefined ? '' : JSON.stringify(values)}`) as never
const ref = (seed: string, name?: string) => ({
  attachmentId: `sha256:${seed.repeat(64)}`, mediaType: 'image/png' as const, bytes: 3, width: 1, height: 1, ...name === undefined ? {} : { name },
}) as never
const png = (name: string) => new File(['x'], name, { type: 'image/png' })

let created: string[]
let revoked: string[]

beforeEach(() => {
  created = []
  revoked = []
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: () => { created.push(`blob:${created.length}`); return created.at(-1)! },
    revokeObjectURL: (url: string) => { revoked.push(url) },
  }))
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function deferred<T>() {
  return Promise.withResolvers<T>()
}

function support(overrides: Partial<ImageSupport> = {}): ImageSupport {
  return { upload: vi.fn(), load: vi.fn(async () => 'blob:stored'), ...overrides }
}

function Box(props: { readonly onSend: (text: string, images: readonly unknown[]) => Promise<boolean>; readonly imagesKey?: string }): ReactElement {
  const [value, setValue] = useState('')
  return <OptionBox value={value} onChange={setValue} imagesKey={props.imagesKey ?? 'box.images'} sessionId={thread}
    placeholder="Say something else…" sendLabel="Send" busy={false} onSend={props.onSend} />
}

const area = () => screen.getByRole('textbox')
const sendButton = () => screen.getByRole('button', { name: 'Send' })

it('has no attach control and no thumbnails without image support', () => {
  render(<ImagesProvider support={undefined} t={t}><Box onSend={async () => true} /><ImageStrip sessionId={thread} images={[ref('a')]} /></ImagesProvider>)
  expect(screen.queryByRole('button', { name: 'images.attach' })).toBeNull()
  expect(document.querySelector('[data-images]')).toBeNull()
  fireEvent.paste(area(), { clipboardData: { files: [png('red.png')] } })
  expect(document.querySelector('[data-draft-images]')).toBeNull()
})

it('uploads a picked image, sends it with the words or alone, and clears the box once recorded', async () => {
  const uploaded = deferred<UploadOutcome>()
  const images = support({ upload: vi.fn(() => uploaded.promise) })
  const onSend = vi.fn(async () => true)
  render(<ImagesProvider support={images} t={t}><Box onSend={onSend} /></ImagesProvider>)
  const picker = document.querySelector<HTMLInputElement>('[data-image-picker]')!
  const click = vi.spyOn(picker, 'click').mockImplementation(() => {})
  fireEvent.click(screen.getByRole('button', { name: 'images.attach' }))
  expect(click).toHaveBeenCalledOnce()
  fireEvent.change(picker, { target: { files: [png('red.png'), new File(['x'], 'notes.txt', { type: 'text/plain' })] } })
  expect(images.upload).toHaveBeenCalledExactlyOnceWith(thread, expect.objectContaining({ name: 'red.png' }))
  const tile = document.querySelector<HTMLElement>('[data-draft-images] [data-image-state]')!
  expect(tile.dataset.imageState).toBe('uploading')
  expect(tile.title).toBe('images.uploading{"name":"red.png"}')
  expect(sendButton()).toHaveProperty('disabled', true)
  await act(async () => { uploaded.resolve({ ok: true, image: ref('a', 'red.png') }) })
  expect(tile.dataset.imageState).toBe('ready')
  expect(tile.title).toBe('red.png')
  expect(JSON.parse(localStorage.getItem('dsh.decisions.draft.v1.box.images')!)).toEqual([ref('a', 'red.png')])
  expect(sendButton()).toHaveProperty('disabled', false)
  await act(async () => { fireEvent.click(sendButton()) })
  expect(onSend).toHaveBeenCalledExactlyOnceWith('', [ref('a', 'red.png')])
  expect(document.querySelector('[data-draft-images]')).toBeNull()
  expect(localStorage.getItem('dsh.decisions.draft.v1.box.images')).toBeNull()
  expect(revoked).toEqual(['blob:0'])
})

it('keeps the images when the send was not recorded', async () => {
  const onSend = vi.fn(async () => false)
  localStorage.setItem('dsh.decisions.draft.v1.box.images', JSON.stringify([ref('a')]))
  render(<ImagesProvider support={support()} t={t}><Box onSend={onSend} /></ImagesProvider>)
  fireEvent.change(area(), { target: { value: 'Like this' } })
  await act(async () => { fireEvent.keyDown(area(), { key: 'Enter' }) })
  expect(onSend).toHaveBeenCalledExactlyOnceWith('Like this', [ref('a')])
  expect(document.querySelectorAll('[data-draft-images] [data-image-state="ready"]')).toHaveLength(1)
})

it('takes pasted and dropped image files, and leaves other pastes and drags to the page', async () => {
  const images = support({ upload: vi.fn(async (_session, file: File) => ({ ok: true as const, image: ref(file.name === 'a.png' ? 'a' : 'b', file.name) })) })
  render(<ImagesProvider support={images} t={t}><Box onSend={async () => true} /></ImagesProvider>)
  const box = area().closest('form')!
  const textPaste = fireEvent.paste(area(), { clipboardData: { files: [] } })
  expect(textPaste).toBe(true)
  await act(async () => { expect(fireEvent.paste(area(), { clipboardData: { files: [png('a.png')] } })).toBe(false) })
  const plainDrag = { dataTransfer: { types: ['text/plain'], files: [], dropEffect: 'none' } }
  expect(fireEvent.dragOver(box, plainDrag)).toBe(true)
  expect(fireEvent.drop(box, plainDrag)).toBe(true)
  const fileDrag = { dataTransfer: { types: ['Files'], files: [png('b.png')], dropEffect: 'none' } }
  expect(fireEvent.dragOver(box, fileDrag)).toBe(false)
  expect(fileDrag.dataTransfer.dropEffect).toBe('copy')
  await act(async () => { expect(fireEvent.drop(box, fileDrag)).toBe(false) })
  expect(images.upload).toHaveBeenCalledTimes(2)
  expect([...document.querySelectorAll<HTMLElement>('[data-draft-images] [data-image-state]')].map(tile => tile.title)).toEqual(['a.png', 'b.png'])
  await act(async () => { fireEvent.drop(box, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } }) })
  expect(images.upload).toHaveBeenCalledTimes(2)
})

it('blocks the send on a refused upload until it is removed, and ignores an upload that finishes after its removal', async () => {
  const late = deferred<UploadOutcome>()
  const upload = vi.fn()
    .mockResolvedValueOnce({ ok: false, message: 'Too large.' })
    .mockReturnValueOnce(late.promise)
  render(<ImagesProvider support={support({ upload })} t={t}><Box onSend={async () => true} /></ImagesProvider>)
  fireEvent.change(area(), { target: { value: 'Look' } })
  await act(async () => { fireEvent.paste(area(), { clipboardData: { files: [png('')] } }) })
  const failed = document.querySelector<HTMLElement>('[data-image-state="error"]')!
  expect(failed.title).toBe('images.failed{"name":"images.image","reason":"Too large."}')
  expect(failed.querySelector('img')!.getAttribute('alt')).toBe('images.image')
  expect(sendButton()).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'images.remove{"name":"images.image"}' }))
  expect(sendButton()).toHaveProperty('disabled', false)
  expect(revoked).toEqual(['blob:0'])
  await act(async () => { fireEvent.paste(area(), { clipboardData: { files: [png('late.png')] } }) })
  fireEvent.click(screen.getByRole('button', { name: 'images.remove{"name":"late.png"}' }))
  await act(async () => { late.resolve({ ok: true, image: ref('c') }) })
  expect(document.querySelector('[data-draft-images]')).toBeNull()
})

it('restores saved images, discards a saved copy that is not a list of images, and follows its key', async () => {
  const load = vi.fn(async (_session, image: { attachmentId: string }) => image.attachmentId.endsWith('a') ? 'blob:a' : await Promise.reject(new Error('gone')))
  localStorage.setItem('dsh.decisions.draft.v1.first.images', JSON.stringify([ref('a', 'red.png'), ref('b')]))
  localStorage.setItem('dsh.decisions.draft.v1.second.images', 'not json')
  localStorage.setItem('dsh.decisions.draft.v1.third.images', JSON.stringify([{ attachmentId: 'x' }]))
  const view = render(<ImagesProvider support={support({ load })} t={t}><Box onSend={async () => true} imagesKey="first.images" /></ImagesProvider>)
  await act(async () => {})
  const tiles = [...document.querySelectorAll<HTMLElement>('[data-draft-images] [data-image-state="ready"]')]
  expect(tiles.map(tile => tile.title)).toEqual(['red.png', 'images.image'])
  expect(tiles[0]!.querySelector('img')!.getAttribute('src')).toBe('blob:a')
  expect(tiles[1]!.querySelector('img')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'images.remove{"name":"red.png"}' }))
  expect(revoked).toEqual([])
  expect(JSON.parse(localStorage.getItem('dsh.decisions.draft.v1.first.images')!)).toEqual([ref('b')])
  view.rerender(<ImagesProvider support={support({ load })} t={t}><Box onSend={async () => true} imagesKey="second.images" /></ImagesProvider>)
  expect(document.querySelector('[data-draft-images]')).toBeNull()
  view.rerender(<ImagesProvider support={support({ load })} t={t}><Box onSend={async () => true} imagesKey="third.images" /></ImagesProvider>)
  expect(document.querySelector('[data-draft-images]')).toBeNull()
  view.unmount()
})

it('revokes the previews still shown when the box goes away', async () => {
  const view = render(<ImagesProvider support={support({ upload: vi.fn(() => new Promise<UploadOutcome>(() => {})) })} t={t}><Box onSend={async () => true} /></ImagesProvider>)
  await act(async () => { fireEvent.paste(area(), { clipboardData: { files: [png('red.png')] } }) })
  view.unmount()
  expect(revoked).toEqual(['blob:0'])
})

it('sends the images of an inline box and clears them with the text', async () => {
  const onSend = vi.fn(async () => {})
  localStorage.setItem('dsh.decisions.draft.v1.qa.1.images', JSON.stringify([ref('a')]))
  render(<ImagesProvider support={support()} t={t}><InlineInput draftKey="qa.1" sessionId={thread} placeholder="Follow up…" sendLabel="Send" onSend={onSend} /></ImagesProvider>)
  await act(async () => { fireEvent.keyDown(area(), { key: 'Enter' }) })
  expect(onSend).toHaveBeenCalledExactlyOnceWith('', [ref('a')])
  expect(document.querySelector('[data-draft-images]')).toBeNull()
})

it('shows stored images as links to the full image, with a placeholder while loading and the name when the read fails', async () => {
  const pending = deferred<string>()
  const load = vi.fn((_session, image: { attachmentId: string }) => image.attachmentId.endsWith('a') ? pending.promise : Promise.reject(new Error('gone')))
  const view = render(<ImagesProvider support={support({ load })} t={t}><ImageStrip sessionId={thread} images={[ref('a', 'red.png'), ref('b')]} /></ImagesProvider>)
  const strip = document.querySelector('[data-images]')!
  expect(strip.className).toBe(css.strip)
  await act(async () => {})
  expect([...strip.children].map(tile => (tile as HTMLElement).dataset.imageState)).toEqual(['loading', 'error'])
  expect((strip.children[1] as HTMLElement).title).toBe('images.loadFailed{"name":"images.image"}')
  await act(async () => { pending.resolve('blob:red') })
  const link = screen.getByRole('link', { name: 'red.png' })
  expect(link).toMatchObject({ href: 'blob:red', target: '_blank', title: 'images.open{"name":"red.png"}' })
  view.rerender(<ImagesProvider support={support({ load })} t={t}><ImageStrip sessionId={thread} images={[]} /></ImagesProvider>)
  expect(document.querySelector('[data-images]')).toBeNull()
  view.rerender(<ImagesProvider support={support({ load })} t={t}><ImageStrip sessionId={thread} images={undefined} /></ImagesProvider>)
  expect(document.querySelector('[data-images]')).toBeNull()
})

it('ignores a stored image read that finishes after the strip went away', async () => {
  const pending = deferred<string>()
  const failing = deferred<string>()
  const load = vi.fn((_session, image: { attachmentId: string }) => image.attachmentId.endsWith('a') ? pending.promise : failing.promise)
  const view = render(<ImagesProvider support={support({ load })} t={t}><ImageStrip sessionId={thread} images={[ref('a'), ref('b')]} /></ImagesProvider>)
  localStorage.setItem('dsh.decisions.draft.v1.box.images', JSON.stringify([ref('a')]))
  view.rerender(<ImagesProvider support={support({ load })} t={t}><Box onSend={async () => true} /></ImagesProvider>)
  view.unmount()
  await act(async () => {
    pending.resolve('blob:late')
    failing.reject(new Error('gone'))
  })
  expect(load).toHaveBeenCalledTimes(3)
})

it('splits a question and answer around their image strips and keeps one piece without them', () => {
  expect(withImages([{}])).toBe(false)
  expect(withImages([{ images: [ref('a')] }])).toBe(true)
  expect(withImages([{ answerImages: [ref('b')] }])).toBe(true)
  const view = render(<ImagesProvider support={support()} t={t}>
    <EntryText question="**Q1.** Why?" answer="**A.** Because." images={undefined} sessionId={thread} labels={labels} />
  </ImagesProvider>)
  expect(screen.getByText('Why?').closest('[data-images]')).toBeNull()
  expect(document.querySelectorAll('p')).toHaveLength(2)
  view.rerender(<ImagesProvider support={support()} t={t}>
    <EntryText question="**Q1.** Why?" answer="**A.** Because." images={[ref('a')]} sessionId={thread} labels={labels} />
  </ImagesProvider>)
  expect(document.querySelectorAll('[data-images]')).toHaveLength(1)
  view.rerender(<ImagesProvider support={support()} t={t}>
    <EntryText question="**Q1.** Why?" answer={undefined} images={[ref('a')]} sessionId={thread} labels={labels} />
  </ImagesProvider>)
  expect(screen.queryByText('Because.')).toBeNull()
  view.rerender(<ImagesProvider support={support()} t={t}>
    <EntryText question="**Q1.** Why?" answer="**A.** Because." images={undefined} answerImages={[ref('b')]} sessionId={thread} labels={labels} />
  </ImagesProvider>)
  expect(document.querySelectorAll('[data-images]')).toHaveLength(1)
  expect(screen.getByText('Because.')).toBeTruthy()
  view.rerender(<ImagesProvider support={support()} t={t}>
    <EntryText question="**Q1.** Why?" answer="**A.** Because." images={[ref('a')]} answerImages={[ref('b')]} sessionId={thread} labels={labels} />
  </ImagesProvider>)
  expect(document.querySelectorAll('[data-images]')).toHaveLength(2)
})

it('explains a refusal only when the thread\'s model cannot read images', () => {
  expect(sendFailureText({ code: 'gateway/bad-request' }, t)).toBeUndefined()
  expect(sendFailureText({ code: 'decisions/images-unreadable', details: { model: 'flash' } }, t)).toBe('images.unreadable{"model":"flash"}')
  expect(sendFailureText({ code: 'decisions/images-unreadable' }, t)).toBe('images.unreadable{"model":""}')
})

it('previews a stored image without navigating and keeps a separate original link', async () => {
  render(<ImagesProvider support={support()} t={t}><ImageStrip sessionId={thread} images={[ref('a', 'shot')]} /></ImagesProvider>)
  const thumbnail = await screen.findByAltText('shot')
  const dialog = document.querySelector('dialog')!
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')) }
  expect(fireEvent.click(thumbnail, { ctrlKey: true })).toBe(true)
  expect(dialog.open).toBe(false)
  expect(fireEvent.click(thumbnail)).toBe(false)
  expect(dialog.open).toBe(true)
  expect(screen.getByRole('dialog').querySelector('a')?.href).toBe('blob:stored')
  const full = dialog.querySelector('img')!
  fireEvent.click(full)
  expect(dialog.open).toBe(true)
  fireEvent.click(screen.getByText('+'))
  expect(screen.getByText('200%')).toBeTruthy()
  fireEvent.click(screen.getByText('−'))
  expect(screen.getByText('100%')).toBeTruthy()
  fireEvent.click(screen.getByText('+'))
  fireEvent.click(screen.getByText('200%'))
  expect(screen.getByText('100%')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('images.close'))
  expect(dialog.open).toBe(false)
  expect(dialog.querySelector('img')).toBeNull()
  expect(fireEvent.click(thumbnail)).toBe(false)
  fireEvent.click(dialog)
  expect(dialog.open).toBe(false)
})
