// @vitest-environment jsdom
/** The parts both views share: Markdown and the inline box. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { readDraft, writeDraft } from '../../src/client/shared/drafts.ts'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { InlineInput } from '../../src/client/shared/InlineInput.tsx'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope } from '../../src/client/shared/ItemMarkdown.tsx'
import itemMarkdownCss from '../../src/client/shared/ItemMarkdown.module.css'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })

it('builds the Markdown chrome copy from a dictionary', () => {
  expect(labels).toEqual({
    code: { copyLabel: 'Copy', copiedLabel: 'Copied', toolbarLabels: { codeLabel: 'Code', wrapLabel: 'Wrap', unwrapLabel: 'Unwrap' } },
    footnotes: 'Footnotes',
  })
})

it('renders Markdown, and hands an HTTP link to the scope', () => {
  const openExternalLink = vi.fn()
  render(
    <ItemMarkdownScope openExternalLink={openExternalLink}>
      <ItemMarkdown text={'Some **bold** text and [a link](https://example.com/page).'} labels={labels} />
    </ItemMarkdownScope>,
  )
  expect(screen.getByText('bold').tagName).toBe('STRONG')
  fireEvent.click(screen.getByRole('link', { name: 'a link' }))
  expect(openExternalLink).toHaveBeenCalledExactlyOnceWith('https://example.com/page')
})

it('renders a piece in the block that carries a mid-document block\'s margins, inside the viewer\'s document container', () => {
  render(<ItemDocument><ItemMarkdown text={'## D1. Title\n\nText.'} labels={labels} headed /><ItemMarkdown text="More." labels={labels} /></ItemDocument>)
  const heading = screen.getByRole('heading', { level: 2, name: 'D1. Title' })
  expect(heading.parentElement!.parentElement!.className).toBe(`${itemMarkdownCss.piece} ${itemMarkdownCss.headed}`)
  expect(screen.getByText('More.').parentElement!.parentElement!.className).toBe(itemMarkdownCss.piece)
  expect(heading.closest('[data-item-document]')!.className).toBe(itemMarkdownCss.document)
})

function input(onSend: (text: string, images: readonly unknown[]) => Promise<void>, draftKey = 'test.inline') {
  const rendered = render(<InlineInput draftKey={draftKey} sessionId={SessionId('thread')} placeholder="Ask a follow-up…" sendLabel="Send" onSend={onSend} />)
  return {
    rendered,
    box: screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Ask a follow-up…' }),
    button: screen.getByRole<HTMLButtonElement>('button', { name: 'Send' }),
  }
}

it('sends the trimmed text on Enter, is disabled while the send is pending, and clears afterwards', async () => {
  const sent = Promise.withResolvers<undefined>()
  const onSend = vi.fn(() => sent.promise)
  const { box, button } = input(onSend)
  expect(box.placeholder).toBe('Ask a follow-up…')
  expect(button.disabled).toBe(true)
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(onSend).not.toHaveBeenCalled()
  fireEvent.change(box, { target: { value: '  why B?  ' } })
  expect(button.disabled).toBe(false)
  fireEvent.keyDown(box, { key: 'a' })
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
  fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 })
  expect(onSend).not.toHaveBeenCalled()
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(onSend).toHaveBeenCalledExactlyOnceWith('why B?', [])
  expect(box.disabled).toBe(true)
  expect(button.disabled).toBe(true)
  fireEvent.click(button)
  expect(onSend).toHaveBeenCalledOnce()
  await act(async () => { sent.resolve(undefined); await sent.promise })
  expect(box.value).toBe('')
  expect(box.disabled).toBe(false)
})

it('sends from the button, and keeps the text when the send fails', async () => {
  const onSend = vi.fn(async () => { throw new Error('offline') })
  const { box, button } = input(onSend)
  fireEvent.change(box, { target: { value: 'try' } })
  await act(async () => { fireEvent.click(button); await Promise.resolve() })
  expect(onSend).toHaveBeenCalledExactlyOnceWith('try', [])
  await vi.waitFor(() => { expect(box.disabled).toBe(false) })
  expect(box.value).toBe('try')
})

it('persists drafts in browser storage, clears them on empty write, and tolerates storage errors', () => {
  expect(readDraft('sample')).toBe('')
  writeDraft('sample', 'unsent text')
  expect(readDraft('sample')).toBe('unsent text')
  writeDraft('sample', '')
  expect(readDraft('sample')).toBe('')
  expect(localStorage.getItem('dsh.decisions.draft.v1.sample')).toBeNull()
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
  expect(readDraft('sample')).toBe('')
  expect(() => { writeDraft('sample', 'still open') }).not.toThrow()
  expect(() => { writeDraft('sample', '') }).not.toThrow()
})

it('restores unsent text after remount, switches text when draftKey changes, and clears storage after send', async () => {
  const onSend = vi.fn(async () => {})
  const first = input(onSend, 'qa.1')
  fireEvent.change(first.box, { target: { value: 'saved on q1' } })
  first.rendered.rerender(<InlineInput draftKey="qa.2" sessionId={SessionId('thread')} placeholder="Ask a follow-up…" sendLabel="Send" onSend={onSend} />)
  expect(first.box.value).toBe('')
  fireEvent.change(first.box, { target: { value: 'saved on q2' } })
  first.rendered.unmount()
  const remounted = input(onSend, 'qa.1')
  expect(remounted.box.value).toBe('saved on q1')
  await act(async () => { fireEvent.click(remounted.button); await Promise.resolve() })
  expect(remounted.box.value).toBe('')
  expect(readDraft('qa.1')).toBe('')
  expect(readDraft('qa.2')).toBe('saved on q2')
})
