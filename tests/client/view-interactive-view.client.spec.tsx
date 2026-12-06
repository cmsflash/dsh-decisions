// @vitest-environment jsdom
/** The Decisions view as it acts: answering, the marker and its cancel, the record, follow-ups, and a focus request. */
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { ConversationFocus } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { DecisionRecord, ItemRecord } from '../../src/host/types.ts'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi, type Mock } from 'vitest'
import type { CatalogState, DecisionsActions, ThreadBodiesState } from '../../src/client/contract.ts'
import { DecisionsView, type DecisionsViewInjected, type DecisionsViewProps } from '../../src/client/decisions/DecisionsView.tsx'
import { formatTime } from '../../src/client/decisions/format.ts'
import { mountDecisionsArea } from '../../src/client/decisions/mount.ts'
import { createDecisionsViewStore } from '../../src/client/decisions/view-store.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { SWALLOW_MS } from '../../src/client/shared/swallowClicks.ts'
import { decision, followUp, SID, summary, threadSummary } from './view-read-fixtures.client.ts'
import { answer, ANSWERED_AT, delivery, FAILED, ok } from './view-interactive-fixtures.client.ts'
import { archiveDeps } from './archive-fixtures.client.ts'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const t = makeTranslate(dictionaries.en)
const ready = (...items: ItemRecord[]): ThreadBodiesState => ({ status: 'ready', view: { thread: threadSummary(), items } })
const answered = (number: number, overrides: Partial<DecisionRecord> = {}): DecisionRecord =>
  decision(number, { state: 'answered', answers: [answer({ delivery: delivery('sent', { sentAt: ANSWERED_AT }) })], ...overrides })
const article = (label: string): HTMLElement => document.querySelector<HTMLElement>(`[data-decision="${label}"]`)!
const option = (label: string, letter: string): HTMLElement => article(label).querySelector<HTMLElement>(`[data-option="${letter}"]`)!
const box = (label: string, name: string): HTMLTextAreaElement => within(article(label)).getByRole<HTMLTextAreaElement>('textbox', { name })
const settle = (): Promise<void> => act(async () => { await Promise.resolve() })
/** Clicks are ignored for half a second after an answer is sent; a test that clicks again waits it out. */
const afterSend = (): Promise<void> => act(async () => { await new Promise((resolve) => { setTimeout(resolve, SWALLOW_MS + 20) }) })

type BenchRequest = { view: string; focus: ConversationFocus }
interface MockActions {
  archiveSupported: boolean
  archivedSupported: boolean
  archive: Mock<DecisionsActions['archive']>
  archiveEntry: Mock<DecisionsActions['archiveEntry']>
  archived: Mock<DecisionsActions['archived']>
  archivedCount: Mock<DecisionsActions['archivedCount']>
  restore: Mock<DecisionsActions['restore']>
  answer: Mock<DecisionsActions['answer']>
  cancelAnswer: Mock<DecisionsActions['cancelAnswer']>
  followUp: Mock<DecisionsActions['followUp']>
  ask: Mock<DecisionsActions['ask']>
  markSeen: Mock<DecisionsActions['markSeen']>
  enable: Mock<DecisionsActions['enable']>
}

function bench(initial: ThreadBodiesState, options: { hover?: boolean; viewRequest?: BenchRequest | null } = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: options.hover === false, addEventListener: () => {}, removeEventListener: () => {} }))
  const bodies = createSnapshotStore(initial)
  const catalog = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const status = createSnapshotStore(new Map<string, { running: boolean | undefined }>())
  const extensions = createViewExtensions()
  const store = createDecisionsViewStore().create()
  const requests: MockActions = {
    archiveSupported: false, archivedSupported: false,
    archive: vi.fn<DecisionsActions['archive']>(), archiveEntry: vi.fn<DecisionsActions['archiveEntry']>(),
    archived: vi.fn<DecisionsActions['archived']>(),
    archivedCount: vi.fn<DecisionsActions['archivedCount']>(), restore: vi.fn<DecisionsActions['restore']>(),
    answer: vi.fn<DecisionsActions['answer']>(), cancelAnswer: vi.fn<DecisionsActions['cancelAnswer']>(),
    followUp: vi.fn<DecisionsActions['followUp']>(), ask: vi.fn<DecisionsActions['ask']>(),
    markSeen: vi.fn<DecisionsActions['markSeen']>(), enable: vi.fn<DecisionsActions['enable']>(),
  } satisfies MockActions
  const completeViewRequest = vi.fn()
  const props = {
    t, sessionId: SID, refresh: vi.fn(), openExternalLink: vi.fn(), openFile: vi.fn(), requests, actions: store.actions,
    useStore: bindSnapshotSelector(store), useSessionStatus: bindSnapshotSelector(status),
    viewRequest: options.viewRequest ?? null, completeViewRequest,
    useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useTitle: bindSnapshotSelector(createSnapshotStore('Atlas rollout')),
    useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
  } as never as DecisionsViewProps
  const view = render(<DecisionsView {...props} />)
  const run = (running: boolean | undefined): void => { act(() => { status.set(new Map([[SID, { running }]])) }) }
  return { view, props, bodies, catalog, store, requests, completeViewRequest, extensions, run }
}

it('sends the bare letter of a clicked option whatever is in the box, and shows the row pending until the request returns', async () => {
  const b = bench(ready(decision(7, { revision: 2 })))
  let resolve!: (value: Awaited<ReturnType<DecisionsActions['answer']>>) => void
  b.requests.answer.mockReturnValue(new Promise((done) => { resolve = done }))
  fireEvent.change(box('D7', 'Say something else…'), { target: { value: 'and restack' } })
  fireEvent.click(option('D7', 'A'))
  expect(b.requests.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId: 'dui_7', revision: 2, option: 'A', from: 'view' }))
  expect(b.requests.answer.mock.calls[0]![0]).not.toHaveProperty('text')
  expect(option('D7', 'A').getAttribute('aria-busy')).toBe('true')
  expect(option('D7', 'B').getAttribute('aria-busy')).toBe('false')
  expect(option('D7', 'B').getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(option('D7', 'B'))
  fireEvent.keyDown(box('D7', 'Say something else…'), { key: 'Enter' })
  fireEvent.keyDown(box('D7', 'Ask a follow-up…'), { key: 'Enter' })
  expect(b.requests.answer).toHaveBeenCalledOnce()
  expect(b.requests.followUp).not.toHaveBeenCalled()
  resolve(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: answered(7, { revision: 2 }) }))
  await settle()
  expect(article('D7').textContent).toBe('D7 · A')
  expect(article('D7').dataset.state).toBe('answered')
})

it('answers from the keyboard on an option row, and not from a link or a key inside it', () => {
  const b = bench(ready(decision(7, { options: [{ letter: 'A', text: 'See [the PR](https://example.com/pr)' }, { letter: 'B', text: 'No' }] })))
  b.requests.answer.mockReturnValue(new Promise(() => {}))
  fireEvent.click(within(option('D7', 'A')).getByRole('link', { name: 'the PR' }))
  fireEvent.keyDown(within(option('D7', 'A')).getByRole('link', { name: 'the PR' }), { key: 'Enter' })
  fireEvent.keyDown(option('D7', 'A'), { key: 'Tab' })
  expect(b.requests.answer).not.toHaveBeenCalled()
  fireEvent.keyDown(option('D7', 'B'), { key: ' ' })
  expect(b.requests.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ option: 'B' }))
  fireEvent.keyDown(option('D7', 'A'), { key: 'Enter' })
  expect(b.requests.answer).toHaveBeenCalledOnce()
})

it('sends only its own text from the option box on Enter or the button, and clears it once recorded', async () => {
  const b = bench(ready(decision(7)))
  const area = box('D7', 'Say something else…')
  const send = within(article('D7')).getAllByRole<HTMLButtonElement>('button', { name: 'Send' })[0]!
  expect(send.disabled).toBe(true)
  fireEvent.keyDown(area, { key: 'Enter' })
  fireEvent.change(area, { target: { value: '  B, and\nrestack  ' } })
  expect(area.rows).toBe(1)
  fireEvent.keyDown(area, { key: 'Enter', shiftKey: true })
  fireEvent.keyDown(area, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(area, { key: 'Enter', keyCode: 229 })
  fireEvent.keyDown(area, { key: 'a' })
  expect(b.requests.answer).not.toHaveBeenCalled()
  b.requests.answer.mockResolvedValueOnce(FAILED)
  fireEvent.keyDown(area, { key: 'Enter' })
  expect(b.requests.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId: 'dui_7', revision: 1, text: 'B, and\nrestack', from: 'view' }))
  expect(b.requests.answer.mock.calls[0]![0]).not.toHaveProperty('option')
  await settle()
  expect(within(article('D7')).getByRole('alert').textContent).toBe('Could not send this. Try again.')
  expect(box('D7', 'Say something else…').value).toBe('  B, and\nrestack  ')
  const typed = answer({ words: 'B, and\nrestack', options: [], delivery: delivery('read', { readAt: ANSWERED_AT }) })
  b.requests.answer.mockResolvedValueOnce(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: answered(7, { answers: [typed] }) }))
  await afterSend()
  fireEvent.click(send)
  await settle()
  expect(article('D7').textContent).toBe('D7 · "B, and\nrestack"')
  expect(within(article('D7')).queryByRole('alert')).toBeNull()
  b.requests.cancelAnswer.mockResolvedValue(ok({ outcome: 'undone', item: decision(7, { updatedAt: '2026-11-28T13:00:00.000Z' }) }))
  await afterSend()
  fireEvent.click(within(article('D7')).getByRole('button'))
  await settle()
  expect(box('D7', 'Say something else…').value).toBe('')
})


it('says so in place when the thread rewrote the item or is archived, and keeps the typed text', async () => {
  const b = bench(ready(decision(7)))
  const rewritten = decision(7, { revision: 2, title: 'Rewritten', updatedAt: '2026-11-28T13:00:00.000Z' })
  b.requests.answer.mockResolvedValueOnce(ok({ outcome: 'stale', item: rewritten }))
  fireEvent.change(box('D7', 'Say something else…'), { target: { value: 'x' } })
  fireEvent.keyDown(box('D7', 'Say something else…'), { key: 'Enter' })
  await settle()
  expect(within(article('D7')).getByRole('heading', { level: 2, name: 'D7. Rewritten' })).toBeTruthy()
  expect(within(article('D7')).getByRole('alert').textContent).toBe('The thread changed this item. Check it and answer again.')
  expect(box('D7', 'Say something else…').value).toBe('x')
  b.requests.answer.mockResolvedValueOnce(ok({ outcome: 'archived', item: rewritten }))
  await afterSend()
  fireEvent.click(option('D7', 'A'))
  expect(within(article('D7')).queryByRole('alert')).toBeNull()
  expect(b.requests.answer).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 2 }))
  await settle()
  expect(within(article('D7')).getByRole('alert').textContent).toBe('This thread is archived. Restore it to answer.')
})

it('asks a follow-up from its box and shows the question at once, with no answer line yet', async () => {
  const b = bench(ready(decision(7)))
  const asked = decision(7, { followUps: [followUp(1, { question: 'Why now?' })], updatedAt: '2026-11-28T13:00:00.000Z' })
  b.requests.followUp.mockResolvedValueOnce(FAILED).mockResolvedValueOnce(ok({ outcome: 'recorded', label: 'D7.1', item: asked }))
  fireEvent.change(box('D7', 'Ask a follow-up…'), { target: { value: 'Why now?' } })
  fireEvent.keyDown(box('D7', 'Ask a follow-up…'), { key: 'Enter' })
  expect(b.requests.followUp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId: 'dui_7', text: 'Why now?', from: 'view' }))
  expect(b.requests.answer).not.toHaveBeenCalled()
  await settle()
  expect(box('D7', 'Ask a follow-up…').value).toBe('Why now?')
  fireEvent.keyDown(box('D7', 'Ask a follow-up…'), { key: 'Enter' })
  await settle()
  expect(article('D7').querySelector('[data-follow-up="1"]')!.textContent).toBe(`Q (${formatTime('2026-11-28T11:00:00.000Z')}). Why now?`)
  expect(box('D7', 'Ask a follow-up…').value).toBe('')
  expect(article('D7').dataset.state).toBe('open')
})

it('retracts an answer from its marker and brings the item back as it was, with its options clickable again', async () => {
  const b = bench(ready(decision(7)))
  const before = article('D7').innerHTML
  act(() => { b.bodies.set(ready(answered(7))) })
  let resolve!: (value: Awaited<ReturnType<DecisionsActions['cancelAnswer']>>) => void
  b.requests.cancelAnswer.mockReturnValue(new Promise((done) => { resolve = done }))
  const marker = within(article('D7')).getByRole<HTMLButtonElement>('button', { name: 'Retract the answer A to D7' })
  expect(marker.textContent).toBe('D7 · A')
  expect(marker.firstElementChild!.tagName, 'the undo arrow leads the line').toBe('svg')
  expect(marker.firstElementChild!.getAttribute('aria-hidden')).toBe('true')
  expect([marker.firstElementChild!.getAttribute('width'), marker.firstElementChild!.getAttribute('height')]).toEqual(['14', '14'])
  expect(marker.firstElementChild!.getAttribute('viewBox')).toBe('0 0 16 16')
  expect([...marker.firstElementChild!.querySelectorAll('path')].map(path => path.getAttribute('d'))).toEqual([
    'M6 9.5L2.5 6L6 2.5', 'M2.5 6H10C12.0711 6 13.75 7.67893 13.75 9.75C13.75 11.8211 12.0711 13.5 10 13.5H7',
  ])
  expect(marker.firstElementChild!.querySelector('title, use')).toBeNull()
  expect(marker.firstElementChild!.getAttribute('stroke-width')).toBe('1')
  expect(marker.firstElementChild!.getAttribute('stroke-linecap')).toBe('round')
  expect(marker.firstElementChild!.getAttribute('stroke-linejoin')).toBe('round')
  expect([...marker.firstElementChild!.querySelectorAll('path')].every(path =>
    path.getAttribute('stroke') === 'currentColor' && path.getAttribute('vector-effect') === 'non-scaling-stroke')).toBe(true)
  fireEvent.click(marker)
  expect(b.requests.cancelAnswer).toHaveBeenCalledExactlyOnceWith({ itemId: 'dui_7', answerId: 'dua_1' })
  expect(marker.disabled).toBe(true)
  expect(marker.getAttribute('aria-busy')).toBe('true')
  const undone = decision(7, { answers: [answer({ cancel: { at: ANSWERED_AT, kind: 'undone' } })], updatedAt: '2026-11-28T13:00:00.000Z' })
  resolve(ok({ outcome: 'undone', item: undone }))
  await settle()
  expect(article('D7').dataset.state).toBe('open')
  expect(article('D7').innerHTML).toBe(before)
  b.requests.answer.mockReturnValue(new Promise(() => {}))
  fireEvent.click(option('D7', 'B'))
  expect(b.requests.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ option: 'B' }))
})


it('shows the open item at once when the retracted answer had been read, with no stopping line, whatever the thread then does', async () => {
  const read = answer({ delivery: delivery('read', { readAt: ANSWERED_AT }) })
  const b = bench(ready(answered(7, { answers: [read] })))
  b.run(true)
  expect(article('D7').textContent).toBe('D7 · A')
  const stopped = decision(7, {
    answers: [{ ...read, cancel: { at: ANSWERED_AT, kind: 'stop', delivery: delivery('sent') } }], updatedAt: '2026-11-28T13:00:00.000Z',
  })
  b.requests.cancelAnswer.mockResolvedValue(ok({ outcome: 'stop_sent', item: stopped }))
  fireEvent.click(within(article('D7')).getByRole('button'))
  await settle()
  expect(article('D7').dataset.state).toBe('open')
  expect(option('D7', 'A').getAttribute('aria-disabled')).toBe('false')
  expect(article('D7').textContent).not.toMatch(/cancel|stopping/u)
  expect(within(article('D7')).queryByRole('alert')).toBeNull()
  b.run(undefined)
  const settled = { ...stopped, answers: [{ ...stopped.answers[0]!, cancel: { ...stopped.answers[0]!.cancel!, stoppedAt: ANSWERED_AT } }], updatedAt: '2026-11-28T14:00:00.000Z' }
  const drawn = article('D7').innerHTML
  act(() => { b.bodies.set(ready(settled)) })
  expect(article('D7').innerHTML).toBe(drawn)
})


it('draws a plain line once the thread carried the answer out, and shows nothing more when a retraction is refused', async () => {
  const b = bench(ready(answered(7), answered(8), answered(9, { consequence: { status: 'acting', text: 'posting', at: ANSWERED_AT } })))
  expect(article('D9').textContent).toBe('D9 · A · posting')
  expect(article('D9').querySelector('button, [role="button"], [tabindex]')).toBeNull()
  expect(article('D9').querySelector('svg'), 'a line that cannot be taken back has no undo arrow').toBeNull()
  fireEvent.click(article('D9').querySelector('[data-marker="carried_out"]')!)
  expect(b.requests.cancelAnswer).not.toHaveBeenCalled()
  const done = { status: 'done' as const, text: 'posted on #7913', at: ANSWERED_AT }
  b.requests.cancelAnswer.mockResolvedValueOnce(ok({ outcome: 'too_late', item: answered(7, { consequence: done, updatedAt: '2026-11-28T13:00:00.000Z' }) }))
  fireEvent.click(within(article('D7')).getByRole('button'))
  await settle()
  expect(article('D7').textContent).toBe('D7 · A · posted on #7913')
  expect(article('D7').querySelector('button')).toBeNull()
  b.requests.cancelAnswer.mockResolvedValueOnce(ok({ outcome: 'not_cancellable', item: answered(8) }))
  fireEvent.click(within(article('D8')).getByRole('button'))
  await settle()
  expect(article('D8').textContent).toBe('D8 · A')
  expect(within(article('D8')).queryByRole('alert')).toBeNull()
  b.requests.cancelAnswer.mockResolvedValueOnce(FAILED)
  fireEvent.click(within(article('D8')).getByRole('button'))
  await settle()
  expect(within(article('D8')).getByRole('button').textContent).toBe('D8 · A')
  expect(within(article('D8')).getByRole('alert').textContent).toBe('Could not send this. Try again.')
})



it('has no drop control: an item dropped in chat leaves the view at the next frame, and comes back when the thread restores it', () => {
  const log: ItemRecord = { kind: 'log', id: 'dui_9' as never, sessionId: SID, number: 9, entryKind: 'call', title: 'x', text: 'x', at: 'x', loggedAt: 'x' }
  const b = bench(ready(log, decision(7), decision(8)))
  expect(screen.queryByRole('button', { name: /Drop|More actions|History|Copy/u })).toBeNull()
  act(() => { b.bodies.set(ready(decision(7, { state: 'dropped', updatedAt: '2026-11-28T13:00:00.000Z' }), decision(8))) })
  expect([...document.querySelectorAll('[data-decision]')].map(item => item.getAttribute('data-decision'))).toEqual(['D8'])
  expect(document.body.textContent).not.toMatch(/dropped|restore/u)
  act(() => { b.bodies.set(ready(decision(7, { updatedAt: '2026-11-28T14:00:00.000Z' }), decision(8))) })
  expect([...document.querySelectorAll('[data-decision]')].map(item => item.getAttribute('data-decision'))).toEqual(['D7', 'D8'])
  expect(Object.keys(b.requests)).not.toEqual(expect.arrayContaining(['drop', 'restore']))
})



it('turns five answers in a row into five markers in the same rows, and ignores a click within half a second of an answer', async () => {
  const numbers = [1, 2, 3, 4, 5]
  const b = bench(ready(...numbers.map(number => decision(number))))
  const rows = numbers.map(number => article(`D${number}`))
  b.requests.answer.mockImplementation(async request => ok({
    outcome: 'recorded' as const, answerId: 'dua_1' as never, item: answered(Number(request.itemId.slice(4))),
  }))
  fireEvent.click(option('D1', 'A'))
  fireEvent.click(option('D2', 'A'))
  expect(b.requests.answer).toHaveBeenCalledTimes(1)
  for (const number of numbers.slice(1)) {
    await afterSend()
    fireEvent.click(option(`D${number}`, 'A'))
  }
  expect(b.requests.answer).toHaveBeenCalledTimes(5)
  await settle()
  expect(numbers.map(number => article(`D${number}`))).toEqual(rows)
  expect(rows.map(row => row.textContent)).toEqual(numbers.map(number => `D${number} · A`))
})

it('sends a click on an option at once, with no wait', () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const b = bench(ready(decision(7)))
  b.requests.answer.mockReturnValue(new Promise(() => {}))
  fireEvent.click(option('D7', 'A'), { detail: 1 })
  expect(b.requests.answer, 'in the click itself: no timer has run').toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ option: 'A' }))
  expect(option('D7', 'A').getAttribute('aria-busy')).toBe('true')
  expect(vi.getTimerCount(), 'only the half second in which further clicks are ignored').toBe(1)
})

it('sends exactly one answer on a double-click, and its second click presses nothing else', () => {
  const b = bench(ready(decision(7), decision(8)))
  b.requests.answer.mockReturnValue(new Promise(() => {}))
  fireEvent.click(option('D7', 'A'), { detail: 1 })
  fireEvent.click(option('D7', 'A'), { detail: 2 })
  expect(b.requests.answer).toHaveBeenCalledTimes(1)
  fireEvent.click(option('D8', 'B'), { detail: 2 })
  fireEvent.click(option('D8', 'B'), { detail: 1 })
  expect(b.requests.answer, 'the list moved and the second click landed on another item').toHaveBeenCalledTimes(1)
})

it('ignores the second click of a double-click even once clicks count again', async () => {
  const b = bench(ready(decision(7)))
  fireEvent.click(option('D7', 'A'), { detail: 2 })
  fireEvent.click(option('D7', 'A'), { detail: 3 })
  expect(b.requests.answer).not.toHaveBeenCalled()
  await settle()
})

it('sends a tap and a key press on an option at once', () => {
  const b = bench(ready(decision(7), decision(8)))
  b.requests.answer.mockReturnValue(new Promise(() => {}))
  fireEvent.click(option('D7', 'A'), { detail: 1 })
  expect(b.requests.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId: 'dui_7', option: 'A' }))
  fireEvent.keyDown(option('D8', 'B'), { key: 'Enter' })
  expect(b.requests.answer).toHaveBeenLastCalledWith(expect.objectContaining({ itemId: 'dui_8', option: 'B' }))
})

it('keeps an answer the thread finished in its row for the rest of the visit', () => {
  const b = bench(ready(answered(7), decision(8)))
  const done = answered(7, { consequence: { status: 'done', text: 'merged', at: ANSWERED_AT }, updatedAt: '2026-11-28T13:00:00.000Z' })
  act(() => { b.bodies.set(ready(done, decision(8))) })
  expect(article('D7').textContent).toBe('D7 · A · merged')
  b.view.unmount()
  bench(ready(done, decision(8)))
  expect(document.querySelector('[data-decision="D7"]')).toBeNull()
})

it('removes an archived decision locally and renders it again when the stream restores the same id', async () => {
  const b = bench(ready(decision(7)))
  b.requests.archiveSupported = true
  b.requests.archive = vi.fn(async () => ok({ ...decision(7), archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'user' as const }))
  b.view.rerender(<DecisionsView {...b.props} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archive D7' }))
  await vi.waitFor(() => { expect(document.querySelector('[data-decision="D7"]')).toBeNull() })
  act(() => {
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
    b.bodies.set(ready())
  })
  expect(document.querySelector('[data-decision="D7"]')).toBeNull()
  act(() => {
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, [summary(7)]]]) })
    b.bodies.set(ready(decision(7)))
  })
  expect(await screen.findByRole('heading', { level: 2, name: 'D7. Decision 7' })).toBeTruthy()
})

it('declares the view store on the tab registration and injects the requests', async () => {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({ name: 'root', children: { 'conversation.view': { kind: 'list', scope: 'session' } } } as never, () => null)
  ctx.provide('sessions', { list: createSnapshotStore({ byId: {} }) } as never)
  ctx.provide('locale', { bind: () => t } as never)
  const archive = archiveDeps()
  const deps = {
    catalog: { state: createSnapshotStore({}), start: () => () => {} }, bodies: { of: () => createSnapshotStore({}), refresh: () => {} },
    actions: { answer: vi.fn() }, archives: archive.source, extensions: createViewExtensions(), openItem: vi.fn(),
  }
  await ctx.plugin({ inject: ['slots', 'sessions', 'locale'], apply: (inner: Context) => { mountDecisionsArea(inner, deps as never) } }).await()
  const entry = ctx.slots.entries('conversation.view')[0]!
  expect(Object.keys((entry as never as { store: { spec: { actions: object } } }).store.spec.actions)).toEqual(['setItem'])
  const inject = entry.inject as never as (sessionId: typeof SID) => DecisionsViewInjected
  expect(inject(SID).requests).toBe(deps.actions)
})

it('answers a click on an option whatever text is selected elsewhere: an option is a button, and its own text cannot be selected', () => {
  const b = bench(ready(decision(7)))
  b.requests.answer.mockReturnValue(new Promise(() => {}))
  const context = within(article('D7')).getByText('Context of 7.', { exact: false }).lastChild!
  window.getSelection()!.setBaseAndExtent(context, 1, context, 8)
  expect(window.getSelection()!.isCollapsed).toBe(false)
  fireEvent.click(option('D7', 'A'))
  expect(b.requests.answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ option: 'A' }))
  window.getSelection()!.removeAllRanges()
})

it.each([
  ['https://example.test/c/1', true], ['http://example.test/c/1', true], ['mailto:reviewer@example.test', true],
  ['javascript:alert(1)', false], ['JaVaScRiPt:alert(1)', false], ['data:text/html,x', false], ['file:///etc/passwd', false],
  ['//example.test/x', false], ['/c/1', false], ['', false],
])('links a comment URL only when its scheme is http, https or mailto: %s', (url, linked) => {
  bench(ready(decision(7, { comment: { author: 'Reviewer', date: 'Nov 29', url, text: 'Review this.' } })))
  const link = within(article('D7')).queryByRole('link', { name: 'Reviewer, Nov 29' })
  expect(link !== null).toBe(linked)
  if (linked) expect(link?.getAttribute('href')).toBe(url)
  else {
    expect(article('D7').querySelector('a[href]')).toBeNull()
    expect(article('D7').textContent).toContain(`Comment. Reviewer, Nov 29 (${url}): Review this.`)
  }
})

it('keeps keyboard focus on the item when it becomes a marker and when it opens again', async () => {
  const b = bench(ready(decision(7), decision(8)))
  b.requests.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: answered(7, { updatedAt: '2026-11-28T13:00:00.000Z' }) }))
  option('D7', 'A').focus()
  fireEvent.click(option('D7', 'A'))
  await settle()
  const marker = within(article('D7')).getByRole('button')
  expect(marker.dataset.marker).toBe('answered')
  expect(document.activeElement).toBe(marker)
  const undone = decision(7, { answers: [answer({ cancel: { at: ANSWERED_AT, kind: 'undone' } })], updatedAt: '2026-11-28T14:00:00.000Z' })
  b.requests.cancelAnswer.mockResolvedValue(ok({ outcome: 'undone', item: undone }))
  await afterSend()
  fireEvent.click(marker)
  await settle()
  expect(document.activeElement).toBe(option('D7', 'A'))
})

it('does not take focus for a change the user did not make, a request that failed, or after the user moved on', async () => {
  const b = bench(ready(decision(7), decision(8)))
  act(() => { b.bodies.set(ready(answered(7, { updatedAt: '2026-11-28T13:00:00.000Z' }), decision(8))) })
  expect(document.activeElement).toBe(document.body)
  b.requests.answer.mockResolvedValueOnce(FAILED)
  fireEvent.click(option('D8', 'A'))
  await settle()
  act(() => { b.bodies.set(ready(answered(7, { updatedAt: '2026-11-28T13:00:00.000Z' }), answered(8, { updatedAt: '2026-11-28T13:00:00.000Z' }))) })
  expect(document.activeElement).toBe(document.body)
  cleanup()
  const c = bench(ready(decision(7), decision(8)))
  let resolve!: (value: Awaited<ReturnType<DecisionsActions['answer']>>) => void
  c.requests.answer.mockReturnValue(new Promise((done) => { resolve = done }))
  fireEvent.click(option('D7', 'A'))
  const elsewhere = box('D8', 'Ask a follow-up…')
  elsewhere.focus()
  resolve(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: answered(7, { updatedAt: '2026-11-28T13:00:00.000Z' }) }))
  await settle()
  expect(article('D7').dataset.state).toBe('answered')
  expect(document.activeElement).toBe(elsewhere)
})

it('grows a box with its text, wrapped lines included, and shrinks it again', () => {
  bench(ready(decision(7)))
  const area = box('D7', 'Say something else…')
  let measured = 68
  Object.defineProperty(area, 'scrollHeight', { configurable: true, get: () => measured })
  fireEvent.change(area, { target: { value: 'one long line that wraps without a line break in it' } })
  expect(area.style.height).toBe('68px')
  measured = 28
  fireEvent.change(area, { target: { value: 'short' } })
  expect(area.style.height).toBe('28px')
})

it('writes a comment\'s ISO time as other times are written, and leaves the thread\'s own words alone', () => {
  const iso = '2026-11-28T16:42:00-08:00'
  bench(ready(
    decision(7, { comment: { author: 'Rin', date: iso, url: 'https://example.test/c/1', text: 'Review this.' } }),
    decision(8, { comment: { author: 'Rin', date: 'Jan 14', url: 'https://example.test/c/2', text: 'Pick one.' } }),
    decision(9, { comment: { author: 'Rin', date: '2026-13-45T99:00:00Z', url: 'https://example.test/c/3', text: 'Odd.' } }),
  ))
  expect(article('D7').textContent).toContain(`Rin, ${formatTime(iso)}`)
  expect(article('D7').textContent).not.toContain(iso)
  expect(article('D8').textContent).toContain('Rin, Jan 14')
  expect(article('D9').textContent).toContain('Rin, 2026-13-45T99:00:00Z')
})

it('says where a relayed follow-up came from inside its label, as the file does, and nothing on the heading', () => {
  bench(ready(
    decision(7, { links: { origin: { thread: 'Atlas rollout', label: 'D4' } }, followUps: [followUp(1, { origin: { thread: 'Atlas rollout', label: 'Q10' } }), followUp(2)] }),
  ))
  const time = formatTime('2026-11-28T11:00:00.000Z')
  expect(article('D7').querySelector('h2')!.textContent).toBe('D7. Decision 7')
  expect(article('D7').textContent).toContain(`Q (${time}; relayed from Atlas rollout Q10). Question 1?`)
  expect(article('D7').textContent).toContain(`Q (${time}). Question 2?`)
  expect(article('D7').textContent).not.toContain('Atlas rollout D4')
})

it('keeps unsent decision answer and follow-up drafts across view unmounts and clears them once recorded', async () => {
  const item = decision(7)
  const first = bench(ready(item))
  fireEvent.change(box('D7', 'Say something else…'), { target: { value: 'Custom answer draft' } })
  fireEvent.change(box('D7', 'Ask a follow-up…'), { target: { value: 'Follow-up draft' } })
  first.view.unmount()
  const second = bench(ready(item))
  expect(box('D7', 'Say something else…').value).toBe('Custom answer draft')
  expect(box('D7', 'Ask a follow-up…').value).toBe('Follow-up draft')
  second.requests.followUp.mockResolvedValue(ok({ outcome: 'recorded', label: 'D7.1', item }))
  fireEvent.keyDown(box('D7', 'Ask a follow-up…'), { key: 'Enter' })
  await vi.waitFor(() => { expect(box('D7', 'Ask a follow-up…').value).toBe('') })
  second.requests.answer.mockResolvedValue(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: answered(7) }))
  fireEvent.keyDown(box('D7', 'Say something else…'), { key: 'Enter' })
  await settle()
  second.view.unmount()
  bench(ready(item))
  expect(box('D7', 'Say something else…').value).toBe('')
  expect(box('D7', 'Ask a follow-up…').value).toBe('')
})
