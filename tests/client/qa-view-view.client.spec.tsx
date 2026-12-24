// @vitest-environment jsdom
/** Q&A families, their actions and extension points, and seen-answer bookkeeping. */
import { useState, type ComponentType } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { ItemRecord, QaFamilyRecord, ThreadView } from '../../src/host/types.ts'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { CatalogState, DecisionsActions, ThreadBodiesState, ViewExtensionProps } from '../../src/client/contract.ts'
import { formatTime } from '../../src/client/decisions/format.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { QaView, type QaViewProps } from '../../src/client/qa/QaView.tsx'
import { browserTimeZone } from '../../src/client/shared/timeZone.ts'
import { decision, SID, summary, threadSummary } from './view-read-fixtures.client.ts'
import { qaEntry, qaFamily } from './qa-view-fixtures.client.ts'
import { assertLocalImage, IMAGE_MARKDOWN } from './markdown-images.fixture.ts'
import { diagramCount, MERMAID_FENCE, startMermaidObserver } from './mermaid-observer.fixture.ts'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const t = makeTranslate(dictionaries.en)
const ready = (view: ThreadView): ThreadBodiesState => ({ status: 'ready', view })
const thread = (...items: ItemRecord[]): ThreadView => ({ thread: threadSummary(), items })

function bench(
  initial: ThreadBodiesState, catalogStatus: CatalogState['status'] = 'ready', images?: DecisionsActions['images'],
) {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  const bodies = createSnapshotStore(initial)
  const catalog = createSnapshotStore<CatalogState>({ status: catalogStatus, threads: new Map(), itemsBySession: new Map() })
  const title = createSnapshotStore('Atlas rollout')
  const extensions = createViewExtensions()
  const markSeen = vi.fn<DecisionsActions['markSeen']>(async () => ({ ok: true, value: undefined }))
  const followUp = vi.fn<DecisionsActions['followUp']>()
  const refresh = vi.fn()
  const openFile = vi.fn()
  const openExternalLink = vi.fn()
  const requests = { markSeen, followUp, images }
  const workspaces = createSnapshotStore<WorkspaceSnapshot>({ items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null })
  const props = {
    t, sessionId: SID, refresh, openExternalLink, openFile, requests,
    useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useTitle: bindSnapshotSelector(title),
    useWorkspaces: bindSnapshotSelector(workspaces),
    useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
  }
  const view = render(<QaView {...props as never as QaViewProps} />)
  return {
    view, bodies, catalog, title, extensions, markSeen, followUp, refresh, openFile, openExternalLink, workspaces,
  }
}

function recorded(item: QaFamilyRecord) {
  return { ok: true, value: { outcome: 'recorded', label: 'Q1.1', item } } as never
}

it('shows loading and load failures, keeps existing families during a refetch, and retries', () => {
  const b = bench({ status: 'loading', view: undefined })
  expect(screen.getByRole('status', { name: 'Loading Q&A…' }).children).toHaveLength(3)
  act(() => { b.bodies.set({ status: 'error', view: undefined }) })
  expect(screen.getByRole('alert').textContent).toContain('Could not load the Q&A of this thread.')
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(b.refresh).toHaveBeenCalledOnce()
  act(() => { b.bodies.set({ status: 'error', view: thread(qaFamily(1)) }) })
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(document.querySelector('[data-qa="Q1"]')).toBeTruthy()
  act(() => { b.bodies.set({ status: 'loading', view: thread(qaFamily(1)) }) })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(document.querySelector('[data-qa="Q1"]')).toBeTruthy()
})

it('shows the empty thread and a live-update warning only while the catalog is unavailable', () => {
  const b = bench(ready(thread()), 'error')
  expect(document.querySelector('[data-view-count="qa"]')).toBeNull()
  expect(screen.getByRole('heading', { level: 1, name: 'Atlas rollout: Q&A' })).toBeTruthy()
  expect(screen.getByText('None.')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('Live updates stopped.')
  act(() => { b.title.set('') })
  expect(screen.queryByRole('heading')).toBeNull()
  act(() => { b.catalog.set({ ...b.catalog.getSnapshot(), status: 'ready' }) })
  expect(screen.queryByRole('status')).toBeNull()
})

it('shows the live-family count as a plain body paragraph, excluding dropped families and follow-ups', () => {
  const b = bench(ready(thread(qaFamily(1), qaFamily(2))))
  expect(document.querySelector('[data-view-count="qa"]')?.textContent).toBe('Live questions: 0')
  act(() => {
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [
      summary(1, { kind: 'qa', state: 'live' }), summary(2, { kind: 'qa', state: 'dropped' }),
      summary(3, { kind: 'qa', state: 'live' }), summary(4, { label: 'D4.1' }),
    ]]]) })
  })
  expect(document.querySelector('[data-view-count="qa"]')?.textContent).toBe('Live questions: 2')
  act(() => { b.workspaces.set({ ...b.workspaces.getSnapshot(), archivedSessionIds: [SID] }) })
  expect(document.querySelector('[data-view-count="qa"]')?.textContent).toBe('Live questions: 0')
  act(() => {
    b.workspaces.set({ ...b.workspaces.getSnapshot(), archivedSessionIds: [] })
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, []]]) })
  })
  expect(document.querySelector('[data-view-count="qa"]')?.textContent).toBe('Live questions: 0')
})

it('lists families by number with answers, pending questions and dispatched follow-ups', () => {
  const first = qaFamily(1, {
    entries: [
      qaEntry(0, { question: 'What is **ISTIO**?', answer: 'A **service mesh**.', answeredAt: '2026-11-28T12:00:00.000Z' }),
      qaEntry(1, { dispatchedTo: 'Sandboxes On AMD Or ARM' }),
    ],
  })
  bench(ready(thread(qaFamily(2), first)))
  expect([...document.querySelectorAll('[data-qa]')].map(item => item.getAttribute('data-qa'))).toEqual(['Q1', 'Q2'])
  const one = document.querySelector<HTMLElement>('[data-qa="Q1"]')!
  const time = formatTime('2026-11-28T11:00:00.000Z')
  expect([...one.querySelectorAll('p')].map(paragraph => paragraph.textContent)).toEqual([
    `Q1 (${time}). What is **ISTIO**?`, 'A. A service mesh.',
    `Q1.1 (${time}). Follow-up 1?`, 'A. Dispatched to "Sandboxes On AMD Or ARM".',
  ])
  expect([...document.querySelectorAll('[data-qa="Q2"] p')].map(paragraph => paragraph.textContent), 'an unanswered question has no answer line')
    .toEqual([`Q2 (${time}). Question 0?`])
  expect(within(one).getByText(`Q1 (${time}).`).tagName).toBe('STRONG')
  expect(within(one).getByText('service mesh').tagName).toBe('STRONG')
  expect(one.querySelector('h1, h2, h3, h4')).toBeNull()
  expect(document.body.textContent).not.toMatch(/The thread is answering|Waiting on its Report/u)
  expect(document.querySelector('[data-qa-view] [aria-haspopup], [data-qa-view] [data-folded]')).toBeNull()
  expect(screen.getByRole('textbox', { name: 'Follow up on Q1…' })).toBeTruthy()
  expect(screen.queryByRole('textbox', { name: 'Ask a question…' })).toBeNull()
})

it('uses the thread question letter and shows a long answer in full', () => {
  const long = Array.from({ length: 40 }, (_, line) => `line ${line}`).join('\n\n')
  const item = qaFamily(3, { entries: [qaEntry(0, { answer: long, answeredAt: '2026-11-28T12:00:00.000Z' })] })
  bench(ready({ thread: threadSummary({ letters: { decision: 'D', qa: 'T', log: 'S' } }), items: [item] }))
  expect(document.querySelector('[data-qa="T3"]')).toBeTruthy()
  expect(screen.getByText('line 39')).toBeTruthy()
  expect(within(document.querySelector<HTMLElement>('[data-qa="T3"]')!).getAllByRole('button').map(button => button.getAttribute('aria-label')))
    .toEqual(['Send the follow-up on T3'])
})


it('sends a follow-up and clears its box only after it is recorded', async () => {
  const item = qaFamily(1)
  const updated = qaFamily(1, {
    entries: [...item.entries, qaEntry(1, { question: 'And on ARM?' })],
    updatedAt: '2026-11-28T13:00:00.000Z',
  })
  const b = bench(ready(thread(item)))
  b.followUp.mockResolvedValue(recorded(updated))
  const input = screen.getByRole('textbox', { name: 'Follow up on Q1…' })
  fireEvent.change(input, { target: { value: '  And on ARM?  ' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await vi.waitFor(() => { expect(b.followUp).toHaveBeenCalledExactlyOnceWith({ itemId: item.id, text: 'And on ARM?', from: 'view', clientTimeZone: browserTimeZone() }) })
  await vi.waitFor(() => { expect(input).toHaveProperty('value', '') })
  expect(screen.getByText(/And on ARM\?/)).toBeTruthy()
  b.followUp.mockResolvedValueOnce({ ok: true, value: { outcome: 'recorded', label: 'Q1.2', item: null } } as never)
  fireEvent.change(input, { target: { value: 'Second?' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await vi.waitFor(() => { expect(input).toHaveProperty('value', '') })
})

it('sends a follow-up with its saved images, and says when the thread\'s model cannot read them', async () => {
  const item = qaFamily(1)
  const image = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 1, width: 1, height: 1 }
  localStorage.setItem(`dsh.decisions.draft.v1.qa.followUp.${item.id}.images`, JSON.stringify([image]))
  const b = bench(ready(thread(item)), 'ready', { upload: vi.fn(), load: vi.fn(async () => 'blob:a') })
  b.followUp.mockResolvedValueOnce({ ok: false, error: { code: 'decisions/images-unreadable', message: 'no', details: { model: 'flash' } } } as never)
  const input = screen.getByRole('textbox', { name: 'Follow up on Q1…' })
  fireEvent.keyDown(input, { key: 'Enter' })
  await vi.waitFor(() => { expect(b.followUp).toHaveBeenCalledExactlyOnceWith({ itemId: item.id, text: '', images: [image], from: 'view', clientTimeZone: browserTimeZone() }) })
  expect((await screen.findByRole('alert')).textContent).toContain('flash')
  localStorage.clear()
})

it('keeps a failed follow-up and names an archived thread or a general failure', async () => {
  const item = qaFamily(1)
  const b = bench(ready(thread(item)))
  const input = screen.getByRole('textbox', { name: 'Follow up on Q1…' })
  b.followUp.mockResolvedValueOnce({ ok: true, value: { outcome: 'archived', item } } as never)
    .mockResolvedValueOnce({ ok: false, error: { code: 'gateway/unavailable', message: 'down' } } as never)
    .mockResolvedValueOnce({ ok: true, value: { outcome: 'not_open', item } } as never)
    .mockRejectedValueOnce(new Error('offline'))
  for (const expected of ['This thread is archived. Restore it to ask a question.', 'Could not send the question. Try again.',
    'Could not send the question. Try again.', 'Could not send the question. Try again.']) {
    fireEvent.change(input, { target: { value: 'Keep this draft' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect((await screen.findByRole('alert')).textContent).toBe(expected)
    expect(input).toHaveProperty('value', 'Keep this draft')
  }
})

it('marks answers seen once after a second, and again when another answer arrives', () => {
  vi.useFakeTimers()
  const item = qaFamily(1)
  const b = bench(ready(thread(item)))
  act(() => { vi.advanceTimersByTime(999) })
  expect(b.markSeen).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(1) })
  expect(b.markSeen).toHaveBeenCalledExactlyOnceWith(SID)
  act(() => {
    b.bodies.set(ready(thread(qaFamily(1, { entries: [qaEntry(0, { answer: 'Done', answeredAt: '2026-11-28T12:00:00.000Z' })] }))))
  })
  act(() => { vi.advanceTimersByTime(500) })
  expect(b.markSeen).toHaveBeenCalledOnce()
  act(() => { vi.advanceTimersByTime(500) })
  expect(b.markSeen).toHaveBeenCalledTimes(2)
  act(() => { b.bodies.set(ready({ thread: null, items: [qaFamily(2), decision(3)] })) })
  act(() => { vi.advanceTimersByTime(1000) })
  expect(b.markSeen).toHaveBeenCalledTimes(2)
  expect(document.querySelector('[data-qa="Q2"]')).toBeTruthy()
})

it('renders toolbar controls and panels, and nothing inside a family', () => {
  const b = bench(ready(thread(qaFamily(1))))
  const Control: ComponentType<ViewExtensionProps> = (props) => {
    const [clicks, setClicks] = useState(0)
    return <button type="button" onClick={() => { setClicks(value => value + 1) }}>{`filter ${props.view} ${props.sessionId} ${clicks}`}</button>
  }
  const Panel: ComponentType<ViewExtensionProps> = props => <aside>{`reports of ${props.sessionId} in ${props.view}`}</aside>
  const before = document.querySelector('[data-qa="Q1"]')!.innerHTML
  act(() => {
    b.extensions.toolbar.register('filter', 0, Control)
    b.extensions.panels.register('reports', 0, Panel)
  })
  fireEvent.click(screen.getByRole('button', { name: 'filter qa session-one 0' }))
  expect(screen.getByRole('button', { name: 'filter qa session-one 1' })).toBeTruthy()
  const First: ComponentType = () => <button type="button">first</button>
  act(() => { b.extensions.toolbar.register('aaa-first', -1, First) })
  expect(screen.getByRole('button', { name: 'filter qa session-one 1' })).toBeTruthy()
  expect(screen.getByText('reports of session-one in qa')).toBeTruthy()
  expect(document.querySelector('[data-qa="Q1"]')!.innerHTML).toBe(before)
  const toolbar = document.querySelector<HTMLElement>('[data-qa-view] [class*="toolbar"]')!
  const column = toolbar.parentElement!
  const title = column.querySelector<HTMLElement>('[class*="title"]')!
  fireEvent.pointerEnter(title)
  expect(column.getAttribute('data-title-hover')).toBe('true')
  fireEvent.pointerLeave(title)
  expect(column.getAttribute('data-title-hover')).toBeNull()
})


it('opens external and local links inside an answer', () => {
  const item = qaFamily(1, {
    entries: [qaEntry(0, { answer: 'See [the PR](https://example.com/pr/1) and [the plan](/work/plan.md#L24).' })],
  })
  const b = bench(ready(thread(item)))
  fireEvent.click(screen.getByRole('link', { name: 'the PR' }))
  expect(b.openExternalLink).toHaveBeenCalledExactlyOnceWith('https://example.com/pr/1')
  fireEvent.click(screen.getByText('the plan'))
  expect(b.openFile).toHaveBeenCalledExactlyOnceWith('/work/plan.md', { line: 24 })
})

it('keeps one fluid column with no fixed inline widths', () => {
  bench(ready(thread(qaFamily(1, { entries: [qaEntry(0), qaEntry(1)] }))))
  const root = document.querySelector<HTMLElement>('[data-qa-view]')!
  for (const element of root.querySelectorAll<HTMLElement>('*')) expect(element.style.width).toBe('')
})

it('has no drop control: a family or a follow-up dropped in chat leaves the view, with no marker and no filter', () => {
  const gone = { at: '2026-11-28T12:00:00.000Z', by: 'user' as const }
  const item = qaFamily(1, { entries: [qaEntry(0), qaEntry(1, { dropped: gone }), qaEntry(2)] })
  const b = bench(ready(thread(item, qaFamily(3, { state: 'dropped' }), qaFamily(4, { entries: [qaEntry(0, { dropped: gone })] }), qaFamily(5))))
  expect([...document.querySelectorAll('[data-qa]')].map(family => family.getAttribute('data-qa'))).toEqual(['Q1', 'Q5'])
  expect([...document.querySelectorAll('[data-qa-entry]')].map(entry => entry.getAttribute('data-qa-entry'))).toEqual(['Q1', 'Q1.2', 'Q5'])
  expect(screen.queryByRole('button', { name: /Drop|restore|More actions/u })).toBeNull()
  act(() => { b.bodies.set(ready(thread(item, qaFamily(5, { state: 'dropped' })))) })
  expect([...document.querySelectorAll('[data-qa]')].map(family => family.getAttribute('data-qa'))).toEqual(['Q1'])
  act(() => { b.bodies.set(ready(thread(qaFamily(5, { state: 'dropped' })))) })
  expect(screen.getByText('None.')).toBeTruthy()
})


it('is not a second main landmark', () => {
  bench(ready(thread()))
  expect(document.querySelector('main')).toBeNull()
  expect(document.querySelector('div[data-qa-view]')).toBeTruthy()
})

it('says where a relayed family and a relayed follow-up came from, in the question\'s label as the file does', () => {
  bench(ready(thread(
    qaFamily(1, { links: { origin: { thread: 'Atlas rollout', label: 'Q10' } }, entries: [qaEntry(0), qaEntry(1, { origin: { thread: 'Billing', label: 'Q2' } }), qaEntry(2)] }),
    qaFamily(2, { entries: [qaEntry(0, { origin: { thread: 'Billing', label: 'Q7' } })] }),
    qaFamily(3),
  )))
  const time = formatTime('2026-11-28T11:00:00.000Z')
  const label = (entry: string): string | null | undefined => document.querySelector(`[data-qa-entry="${entry}"] strong`)?.textContent
  expect(label('Q1')).toBe(`Q1 (${time}; relayed from Atlas rollout Q10).`)
  expect(label('Q1.1')).toBe(`Q1.1 (${time}; relayed from Billing Q2).`)
  expect(label('Q1.2')).toBe(`Q1.2 (${time}).`)
  expect(label('Q2')).toBe(`Q2 (${time}; relayed from Billing Q7).`)
  expect(label('Q3')).toBe(`Q3 (${time}).`)
})

it('renders a local Markdown image in a Q&A answer and falls back to its alt text on failure', async () => {
  bench(ready(thread(qaFamily(1, { entries: [qaEntry(0, { answer: IMAGE_MARKDOWN })] }))))
  await assertLocalImage(document.querySelector('[data-qa="Q1"]')!)
})

it('renders attached images on both a Q&A question and its answer', async () => {
  const shot = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 8, width: 4, height: 4, name: 'q.png' } as never
  const fig = { attachmentId: `sha256:${'b'.repeat(64)}`, mediaType: 'image/png', bytes: 8, width: 4, height: 4, name: 'a.png' } as never
  const load = vi.fn(async (_sessionId: unknown, image: { name?: string }) => `blob:${image.name}`)
  bench(ready(thread(qaFamily(1, {
    entries: [qaEntry(0, { images: [shot], answer: 'See figure.', answerImages: [fig] })],
  }))), 'ready', { load })
  await vi.waitFor(() => {
    expect(document.querySelectorAll('[data-qa="Q1"] [data-images] img')).toHaveLength(2)
  })
  const imgs = [...document.querySelectorAll<HTMLImageElement>('[data-qa="Q1"] [data-images] img')]
  expect(imgs.map(img => img.alt)).toEqual(['q.png', 'a.png'])
})

it('renders Mermaid in a Q&A answer with the installed observer', async () => {
  await startMermaidObserver()
  bench(ready(thread(qaFamily(1, { entries: [qaEntry(0, { answer: MERMAID_FENCE })] }))))
  const family = document.querySelector('[data-qa="Q1"]')!
  await vi.waitFor(() => { expect(diagramCount(family)).toBe(1) })
})

it('keeps unsent follow-up drafts across view unmounts and clears them after send', async () => {
  const item = qaFamily(1)
  const first = bench(ready(thread(item)))
  fireEvent.change(screen.getByRole('textbox', { name: 'Follow up on Q1…' }), { target: { value: 'Draft follow-up' } })
  first.view.unmount()
  const second = bench(ready(thread(item)))
  second.followUp.mockResolvedValue(recorded(item))
  const restored = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Follow up on Q1…' })
  expect(restored.value).toBe('Draft follow-up')
  fireEvent.keyDown(restored, { key: 'Enter' })
  await vi.waitFor(() => { expect(restored.value).toBe('') })
  second.view.unmount()
  bench(ready(thread(item)))
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Follow up on Q1…' }).value).toBe('')
})

it('renders a Q&A answer that starts with a table instead of stitching it onto the A. header', () => {
  const table = '| Column | Result |\n| --- | --- |\n| Alpha | Pass |'
  bench(ready(thread(qaFamily(1, {
    entries: [
      qaEntry(0, { answer: table }),
      qaEntry(1, { question: 'And without outer pipes?', answer: 'Col A | Col B\n--- | ---\n1 | 2' }),
    ],
  }))))
  const family = document.querySelector('[data-qa="Q1"]')!
  const tables = [...family.querySelectorAll('table')]
  expect(tables).toHaveLength(2)
  expect([...tables[0]!.querySelectorAll('th')].map(cell => cell.textContent)).toEqual(['Column', 'Result'])
  expect([...tables[0]!.querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['Alpha', 'Pass'])
  expect([...tables[1]!.querySelectorAll('th')].map(cell => cell.textContent)).toEqual(['Col A', 'Col B'])
  expect([...tables[1]!.querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['1', '2'])
})
