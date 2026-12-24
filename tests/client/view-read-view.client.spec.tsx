// @vitest-environment jsdom
/** The Decisions view as it reads: every state of the list and of one decision, the extension lists, and the tab's registration. */
import { useState, type ComponentType } from 'react'
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionAnswer, ItemRecord, ThreadView } from '../../src/host/types.ts'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { CatalogState, DecisionsActions, ThreadBodiesState, ViewExtensionProps } from '../../src/client/contract.ts'
import { DecisionsView, type DecisionsViewInjected, type DecisionsViewProps } from '../../src/client/decisions/DecisionsView.tsx'
import css from '../../src/client/decisions/decisions.module.css'
import { formatTime, listedDecisions } from '../../src/client/decisions/format.ts'
import { standingAnswer } from '../../src/client/decisions/marker-state.ts'
import { mountDecisionsArea } from '../../src/client/decisions/mount.ts'
import { createDecisionsViewStore } from '../../src/client/decisions/view-store.ts'
import { createViewExtensions } from '../../src/client/extensions.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { decision, followUp, OTHER, SID, summary, threadSummary } from './view-read-fixtures.client.ts'
import { archiveDeps } from './archive-fixtures.client.ts'
import { assertLocalImage, IMAGE_MARKDOWN } from './markdown-images.fixture.ts'
import { diagramCount, FOLLOWUP_MERMAID_FENCE, MERMAID_FENCE, startMermaidObserver } from './mermaid-observer.fixture.ts'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const t = makeTranslate(dictionaries.en)
const ready = (view: ThreadView): ThreadBodiesState => ({ status: 'ready', view })
const thread = (...items: ItemRecord[]): ThreadView => ({ thread: threadSummary(), items })
/** The text of each heading, paragraph and bullet of an item, in document order: what the file viewer shows for the same Markdown. */
const blocks = (item: HTMLElement): string[] => [...item.querySelectorAll('h2, p')].map(block => block.textContent)
const answer = (overrides: object = {}) => ({
  id: 'dua_1' as never, at: '2026-11-28T12:00:00.000Z', words: 'A', options: ['A'], revision: 1, givenIn: 'view' as const, ...overrides,
})

function bench(initial: ThreadBodiesState, catalogStatus: CatalogState['status'] = 'ready') {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  const bodies = createSnapshotStore(initial)
  const catalog = createSnapshotStore<CatalogState>({ status: catalogStatus, threads: new Map(), itemsBySession: new Map() })
  const title = createSnapshotStore('Atlas rollout')
  const extensions = createViewExtensions()
  const enable = vi.fn<DecisionsActions['enable']>(async () => ({ ok: true, value: undefined }))
  const refresh = vi.fn()
  const store = createDecisionsViewStore().create()
  const openExternalLink = vi.fn()
  const openFile = vi.fn()
  const props = {
    t, sessionId: SID, refresh, openExternalLink, openFile, requests: { enable }, actions: store.actions,
    useStore: bindSnapshotSelector(store), useSessionStatus: bindSnapshotSelector(createSnapshotStore(new Map())),
    viewRequest: null, completeViewRequest: vi.fn(),
    useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useTitle: bindSnapshotSelector(title),
    useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
  }
  const view = render(<DecisionsView {...props as never as DecisionsViewProps} />)
  return { view, bodies, catalog, title, extensions, enable, refresh, openExternalLink, openFile }
}

it('formats a time with the zone, and the year only when it is not the current one', () => {
  const zone = { locale: 'en-US', timeZone: 'America/Los_Angeles' }
  expect(formatTime('2026-11-29T05:14:00.000Z', { ...zone, now: new Date('2026-12-01T00:00:00Z') })).toBe('Nov 28, 9:14 PM PST')
  expect(formatTime('2026-11-29T05:14:00.000Z', { ...zone, now: new Date('2027-03-01T00:00:00Z') })).toBe('Nov 28, 2026, 9:14 PM PST')
  expect(formatTime(new Date().toISOString())).not.toMatch(/\b20\d\d\b/u)
})

it('lists open decisions and answered ones the user can still retract, most urgent first, then by number', () => {
  const given: DecisionAnswer = { id: 'dua_1' as never, at: 'x', words: 'A', options: ['A'], revision: 1, givenIn: 'view' }
  const items: ItemRecord[] = [
    decision(1), decision(2, { urgency: { tier: 'low' } }), decision(3, { urgency: { tier: 'now' } }),
    decision(4, { state: 'answered', answers: [given] }),
    decision(5, { state: 'answered', answers: [given], consequence: { status: 'acting', text: 'x', at: 'x' } }),
    decision(6, { state: 'answered', answers: [given], consequence: { status: 'done', text: 'x', at: 'x' } }),
    decision(10, { state: 'answered', answers: [{ ...given, cancel: { at: 'x', kind: 'too_late' } }] }),
    decision(7, { state: 'dropped' }), decision(8, { state: 'closed' }),
    { kind: 'log', id: 'dui_9' as never, sessionId: SID, number: 9, entryKind: 'call', title: 'x', text: 'x', at: 'x', loggedAt: 'x' },
  ]
  expect(listedDecisions(items).map(item => item.number)).toEqual([3, 2, 1, 4])
})

it('shows the thread\'s own open-decision count as a plain body paragraph and updates it live', () => {
  const b = bench(ready(thread(decision(1), decision(2))))
  expect(document.querySelector('[data-view-count="decisions"]')?.textContent).toBe('Open decisions: 0')
  const withItems = (items: ReturnType<typeof summary>[], reports: ReturnType<typeof summary>[] = []): void => {
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, items], [OTHER, reports]]) })
  }
  act(() => { withItems([summary(1), summary(2)], [summary(3, { sessionId: OTHER })]) })
  expect(document.querySelector('[data-view-count="decisions"]')?.textContent).toBe('Open decisions: 2')
  act(() => { withItems([summary(1)]) })
  expect(document.querySelector('[data-view-count="decisions"]')?.textContent).toBe('Open decisions: 1')
  act(() => { withItems([]) })
  expect(document.querySelector('[data-view-count="decisions"]')?.textContent).toBe('Open decisions: 0')
})

it('counts listed open decisions even when the thread owes a follow-up, excluding markers and Reports', () => {
  const b = bench(ready(thread(decision(1), decision(2), decision(3))))
  const withItems = (items: ReturnType<typeof summary>[], reports: ReturnType<typeof summary>[] = []): void => {
    b.catalog.set({ status: 'ready', threads: new Map(), itemsBySession: new Map([[SID, items], [OTHER, reports]]) })
  }
  act(() => { withItems([summary(1), summary(2, { move: 'thread' })], [summary(3, { sessionId: OTHER })]) })
  expect(document.querySelector('[data-view-count="decisions"]')?.textContent).toBe('Open decisions: 2')
  act(() => { withItems([summary(1, { state: 'answered' }), summary(2, { move: 'thread' })]) })
  act(() => { withItems([summary(1), summary(2, { move: 'thread' })]) })
  expect(document.querySelector('[data-view-count="decisions"]')?.textContent).toBe('Open decisions: 2')
})

it('finds the answer in force', () => {
  expect(standingAnswer(decision(1))).toBeUndefined()
  const answers = [
    answer({ words: 'first' }), answer({ words: 'late', cancel: { at: 'x', kind: 'too_late' } }),
    answer({ words: 'undone', cancel: { at: 'x', kind: 'undone' } }), answer({ words: 'stopped', cancel: { at: 'x', kind: 'stop' } }),
  ]
  expect(standingAnswer(decision(1, { answers }))!.words).toBe('late')
})

it('shows skeleton rows while the first fetch runs, and an in-place notice with Retry when it fails', () => {
  const b = bench({ status: 'loading', view: undefined })
  expect(screen.getByRole('status', { name: 'Loading decisions…' }).children).toHaveLength(3)
  act(() => { b.bodies.set({ status: 'error', view: undefined }) })
  expect(screen.getByRole('alert').textContent).toContain('Could not load the decisions of this thread.')
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(b.refresh).toHaveBeenCalledOnce()
})

it('keeps the items on screen when a later fetch fails or runs', () => {
  const b = bench({ status: 'error', view: thread(decision(1)) })
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(screen.getByRole('heading', { level: 2, name: 'D1. Decision 1' })).toBeTruthy()
  act(() => { b.bodies.set({ status: 'loading', view: thread(decision(1)) }) })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('heading', { level: 2, name: 'D1. Decision 1' })).toBeTruthy()
})

it('says so when the thread does not use the store, and switches it on from the button', async () => {
  const b = bench(ready({ thread: null, items: [] }))
  expect(screen.getByText('This thread keeps no decisions here.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Keep decisions here' }))
  expect(b.enable).toHaveBeenCalledExactlyOnceWith(SID)
  await vi.waitFor(() => { expect(b.enable.mock.results[0]!.type).toBe('return') })
  expect(screen.queryByRole('alert')).toBeNull()
  b.enable.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/unavailable', message: 'down' } } as never)
  fireEvent.click(screen.getByRole('button', { name: 'Keep decisions here' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Could not switch this on. Try again.')
  act(() => { b.bodies.set(ready({ thread: threadSummary({ enabled: false }), items: [] })) })
  expect(screen.getByText('This thread keeps no decisions here.')).toBeTruthy()
})

it('treats top-level threads and detached Reports as auto-enabled while keeping attached Reports opt-in', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  const bodies = createSnapshotStore<ThreadBodiesState>(ready({ thread: null, items: [] }))
  const catalog = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const title = createSnapshotStore('Atlas rollout')
  const extensions = createViewExtensions()
  const workspaces = createSnapshotStore<{
    archivedSessionIds: typeof SID[]
    sessionParents?: Record<typeof SID, typeof SID>
    detachedSessionIds?: typeof SID[]
  }>({ archivedSessionIds: [] })
  const store = createDecisionsViewStore().create()
  render(
    <DecisionsView {...{
      t, sessionId: SID, refresh: vi.fn(), openExternalLink: vi.fn(), openFile: vi.fn(),
      requests: { enable: vi.fn() }, actions: store.actions,
      useStore: bindSnapshotSelector(store), useSessionStatus: bindSnapshotSelector(createSnapshotStore(new Map())),
      useWorkspaces: bindSnapshotSelector(workspaces),
      viewRequest: null, completeViewRequest: vi.fn(),
      useBodies: bindSnapshotSelector(bodies), useCatalog: bindSnapshotSelector(catalog), useTitle: bindSnapshotSelector(title),
      useToolbar: bindSnapshotSelector(extensions.toolbar.entries), usePanels: bindSnapshotSelector(extensions.panels.entries),
    } as never as DecisionsViewProps} />,
  )
  expect(screen.getByText('None.')).toBeTruthy()
  act(() => { workspaces.set({ archivedSessionIds: [], sessionParents: {} }) })
  expect(screen.getByText('None.')).toBeTruthy()
  act(() => { workspaces.set({ archivedSessionIds: [], sessionParents: { [SID]: OTHER } }) })
  expect(screen.getByText('This thread keeps no decisions here.')).toBeTruthy()
  act(() => { workspaces.set({ archivedSessionIds: [], sessionParents: { [SID]: OTHER }, detachedSessionIds: [] }) })
  expect(screen.getByText('This thread keeps no decisions here.')).toBeTruthy()
  act(() => { workspaces.set({ archivedSessionIds: [], sessionParents: { [SID]: OTHER }, detachedSessionIds: [SID] }) })
  expect(screen.getByText('None.')).toBeTruthy()
})

it('shows the thread title and "None." for a thread with no open decision', () => {
  const b = bench(ready(thread()))
  expect(document.querySelector('[data-view-count="decisions"]')).toBeNull()
  expect(screen.getByRole('heading', { level: 1, name: 'Atlas rollout: open decisions' })).toBeTruthy()
  expect(screen.getByText('None.')).toBeTruthy()
  act(() => { b.title.set('') })
  expect(screen.queryByRole('heading')).toBeNull()
  act(() => { b.bodies.set(ready({ thread: threadSummary({ enabled: false }), items: [decision(1, { state: 'closed' })] })) })
  expect(screen.getByText('None.')).toBeTruthy()
})

it('draws an open decision in the order of the file, with the thread\'s letter', () => {
  const item = decision(8, {
    title: 'Which registry?',
    comment: { author: 'Rin', date: 'Nov 27', url: 'https://example.com/c/1', text: 'Please **decide**.' },
    context: 'We need a registry.',
    options: [{ letter: 'A', text: 'GitHub', draftReply: 'Will use GitHub.' }, { letter: 'B', text: 'Artifact Registry' }],
    recommendation: { option: 'A', reason: 'It is already set up.' },
    followUps: [
      followUp(1, { question: 'Cost?', answer: 'About the same.', answeredAt: '2026-11-28T11:30:00.000Z' }),
      followUp(2, { question: 'Dropped?', dropped: { at: 'x', by: 'user' } }),
    ],
  })
  bench(ready({ thread: threadSummary({ letters: { decision: 'P', qa: 'Q', log: 'S' } }), items: [item] }))
  const article = document.querySelector<HTMLElement>('[data-decision="P8"]')!
  expect(article.dataset.state).toBe('open')
  expect(within(article).getByRole('heading', { level: 2, name: 'P8. Which registry?' })).toBeTruthy()
  const time = formatTime('2026-11-28T11:00:00.000Z')
  expect(blocks(article)).toEqual([
    'P8. Which registry?',
    'Comment. Rin, Nov 27: Please decide.',
    'Context. We need a registry.',
    'Options.', 'GitHub', 'Artifact Registry',
    'Draft reply. (A) Will use GitHub.',
    'Follow-ups.', `Q (${time}). Cost?`, 'A. About the same.',
    'Recommendation. (A): It is already set up.',
  ])
  expect(within(article).getByRole('link', { name: 'Rin, Nov 27' }).getAttribute('href')).toBe('https://example.com/c/1')
  expect(within(article).getByText('decide').tagName).toBe('STRONG')
  expect(within(article).getByText('Context.').tagName).toBe('STRONG')
  expect(within(article).queryByText('Dropped?')).toBeNull()
  expect([...article.querySelectorAll('[data-option]')].map(row => row.textContent)).toEqual(['(A)GitHub', '(B)Artifact Registry'])
  const list = article.querySelector('[data-option]')!.closest('ul')!
  expect(list.previousElementSibling!.textContent, 'the bordered list stands under the Options. label').toMatch(/Options\.$/u)
  expect(within(list.lastElementChild as HTMLElement).getByRole('textbox', { name: 'Say something else…' })).toBeTruthy()
  expect(within(article).getAllByRole('button').map(button => button.getAttribute('aria-label') ?? button.textContent))
    .toEqual(['(A)GitHub', '(B)Artifact Registry', 'Send', 'Send'])
  expect(article.textContent).not.toMatch(/Recommended|Use as text|Mentions|Show all|The thread is answering|Waiting on its Report/u)
})

it('starts with the file\'s title line, written as typed, and lays the view\'s controls over it', () => {
  const b = bench(ready(thread(decision(1))))
  act(() => { b.title.set('GKE *Sandbox* Switch') })
  const title = screen.getByRole('heading', { level: 1 })
  expect(title.textContent).toBe('GKE *Sandbox* Switch: open decisions')
  const documentBox = document.querySelector('[data-item-document]')!
  expect(documentBox.firstElementChild!.contains(title)).toBe(true)
  expect(documentBox.querySelector('[data-decision]')!.getAttribute('data-decision')).toBe('D1')
  expect(documentBox.parentElement!.hasAttribute('data-titled')).toBe(true)
  act(() => { b.title.set('') })
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  expect(documentBox.parentElement!.hasAttribute('data-titled')).toBe(false)
})

it('leaves out the fields a decision does not have: no comment, no draft and, without a follow-up, no follow-ups label', () => {
  bench(ready(thread(decision(1))))
  expect(blocks(document.querySelector<HTMLElement>('[data-decision="D1"]')!)).toEqual([
    'D1. Decision 1', 'Context. Context of 1.', 'Options.', 'First option', 'Second option',
    'Recommendation. (B): It is cheaper.',
  ])
  expect(screen.getByRole('textbox', { name: 'Ask a follow-up…' })).toBeTruthy()
})

it('writes no answer line for a follow-up the thread has not answered, the file\'s line for a dispatched one, and no note on the heading', () => {
  bench(ready(thread(
    decision(1, { followUps: [followUp(1)] }),
    decision(2, { followUps: [followUp(1, { dispatchedTo: 'Billing' })], links: { origin: { thread: 'Atlas rollout', label: 'D4' } } }),
    decision(3, { waitingOn: 'Launch' }),
  )))
  const item = (label: string): HTMLElement => document.querySelector<HTMLElement>(`[data-decision="${label}"]`)!
  const time = formatTime('2026-11-28T11:00:00.000Z')
  expect(blocks(item('D1')).filter(text => /^(Q|A)[ .]/u.test(text))).toEqual([`Q (${time}). Question 1?`])
  expect(blocks(item('D2')).filter(text => /^(Q|A)[ .]/u.test(text))).toEqual([`Q (${time}). Question 1?`, 'A. Dispatched to "Billing".'])
  expect([1, 2, 3].map(number => item(`D${number}`).querySelector('h2')!.textContent)).toEqual(['D1. Decision 1', 'D2. Decision 2', 'D3. Decision 3'])
  expect(document.body.textContent).not.toMatch(/Waiting on its Report|The thread is answering|from Atlas rollout/u)
})

it('shrinks an answered decision to one line', () => {
  const long = 'Use GitHub directly and restack everything afterwards'
  bench(ready(thread(
    decision(7, { state: 'answered', answers: [answer()] }),
    decision(8, { state: 'answered', answers: [answer({ words: 'A + B', options: ['A', 'B'] })] }),
    decision(9, { state: 'answered', answers: [answer({ words: 'Use GitHub', options: [] })] }),
    decision(10, { state: 'answered', answers: [answer({ words: long, options: [] })] }),
  )))
  const line = (label: string): HTMLElement => document.querySelector<HTMLElement>(`[data-decision="${label}"]`)!
  expect(line('D7').textContent).toBe('D7 · A')
  expect(within(line('D7')).getByRole('button', { name: 'Retract the answer A to D7' })).toBeTruthy()
  expect(line('D7').dataset.state).toBe('answered')
  expect(line('D7').querySelector('a, h2, p')).toBeNull()
  expect(line('D8').textContent).toBe('D8 · A, B')
  expect(line('D9').textContent).toBe('D9 · "Use GitHub"')
  expect(line('D10').textContent).toBe(`D10 · "${long.slice(0, 40)}…"`)
})

it('shows every item in full: a plain heading that is no button, no fold, and no placeholder for items further down', () => {
  const long = Array.from({ length: 40 }, (_, line) => `line ${line}`).join('\n\n')
  const first = decision(1, { context: long, followUps: [followUp(1, { answer: long })] })
  bench(ready(thread(first, decision(2), decision(3), decision(4), decision(5))))
  expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent))
    .toEqual([1, 2, 3, 4, 5].map(number => `D${number}. Decision ${number}`))
  expect(screen.queryByRole('button', { name: /^D\d\. /u })).toBeNull()
  expect(screen.getAllByText('line 39')).toHaveLength(2)
  expect(document.querySelectorAll('[data-option]')).toHaveLength(10)
  expect(document.querySelector('[data-folded], [aria-expanded], [aria-haspopup]')).toBeNull()
  expect(localStorage.getItem('dsh.decisions.fold')).toBeNull()
})

it('says when live updates stopped', () => {
  const b = bench(ready(thread(decision(1))), 'error')
  expect(screen.getByRole('status').textContent).toBe('Live updates stopped. Reconnecting…')
  act(() => { b.catalog.set({ ...b.catalog.getSnapshot(), status: 'ready' }) })
  expect(screen.queryByRole('status')).toBeNull()
})

it('renders what other areas add: toolbar controls and panels, and nothing inside an item', () => {
  const b = bench(ready(thread(decision(1))))
  expect(document.querySelector(`.${css.toolbar}`)).toBeNull()
  const Control: ComponentType<ViewExtensionProps> = (props) => {
    const [clicks, setClicks] = useState(0)
    return <button type="button" onClick={() => { setClicks(value => value + 1) }}>{`filter ${props.view} ${props.sessionId} ${clicks}`}</button>
  }
  const Panel: ComponentType<ViewExtensionProps> = props => <aside>{`reports of ${props.sessionId} in ${props.view}`}</aside>
  const before = document.querySelector('[data-decision="D1"]')!.innerHTML
  let disposers: (() => void)[] = []
  act(() => { disposers = [b.extensions.toolbar.register('filter', 0, Control), b.extensions.panels.register('reports', 0, Panel)] })
  const toolbar = document.querySelector<HTMLElement>(`.${css.toolbar}`)!
  expect(within(toolbar).getByRole('button', { name: 'filter decisions session-one 0' })).toBeTruthy()
  expect(screen.getByText('reports of session-one in decisions')).toBeTruthy()
  expect(document.querySelector('[data-decision="D1"]')!.innerHTML).toBe(before)
  const column = toolbar.parentElement!
  expect(column.firstElementChild).toBe(toolbar)
  expect(column.lastElementChild!.firstElementChild!.tagName).toBe('ASIDE')
  fireEvent.click(within(toolbar).getByRole('button', { name: 'filter decisions session-one 0' }))
  expect(within(toolbar).getByRole('button', { name: 'filter decisions session-one 1' })).toBeTruthy()
  const First: ComponentType = () => <button type="button">first</button>
  act(() => { disposers.push(b.extensions.toolbar.register('aaa-first', -1, First)) })
  expect(within(toolbar).getByRole('button', { name: 'filter decisions session-one 1' })).toBeTruthy()
  const title = column.querySelector<HTMLElement>(`.${css.title}`)!
  fireEvent.pointerEnter(title)
  expect(column.getAttribute('data-title-hover')).toBe('true')
  fireEvent.pointerLeave(title)
  expect(column.getAttribute('data-title-hover')).toBeNull()
  act(() => { for (const dispose of disposers) dispose() })
  expect(document.querySelector(`.${css.toolbar}`)).toBeNull()
})

it('hands an HTTP link and a local file link of an item to the injected openers', () => {
  const b = bench(ready(thread(decision(1, { context: 'See [the PR](https://example.com/pr/1) and [the plan](/work/plan.md#L24).' }))))
  fireEvent.click(screen.getByRole('link', { name: 'the PR' }))
  expect(b.openExternalLink).toHaveBeenCalledExactlyOnceWith('https://example.com/pr/1')
  fireEvent.click(screen.getByText('the plan'))
  expect(b.openFile).toHaveBeenCalledExactlyOnceWith('/work/plan.md', { line: 24 })
})

it('lays out in one fluid column: no inline width anywhere, and the column class bounds it', () => {
  bench(ready(thread(decision(1, { followUps: [followUp(1)] }), decision(2, { state: 'answered', answers: [answer()] }))))
  const root = document.querySelector<HTMLElement>('[data-decisions-view]')!
  expect(root.className).toBe(css.root)
  expect(root.firstElementChild!.className).toBe(css.scroll)
  expect(root.firstElementChild!.firstElementChild!.className).toBe(css.column)
  for (const element of root.querySelectorAll<HTMLElement>('*')) expect(element.style.width).toBe('')
})

async function mounted() {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({ name: 'root', children: { 'conversation.view': { kind: 'list', scope: 'session' } } } as never, () => null)
  const sessions = createSnapshotStore<{ byId: Record<string, { title?: string }> }>({ byId: { [SID]: { title: 'Atlas rollout' } } })
  ctx.provide('sessions', { list: sessions } as never)
  ctx.provide('locale', { bind: () => t } as never)
  const stop = vi.fn()
  const catalogState = createSnapshotStore<CatalogState>({ status: 'ready', threads: new Map(), itemsBySession: new Map() })
  const bodiesSource = createSnapshotStore<ThreadBodiesState>({ status: 'loading', view: undefined })
  const archive = archiveDeps()
  const deps = {
    catalog: { state: catalogState, start: vi.fn(() => stop) },
    bodies: { of: vi.fn(() => bodiesSource), refresh: vi.fn() },
    archives: archive.source,
    actions: { enable: vi.fn() },
    extensions: createViewExtensions(),
    openItem: vi.fn(),
  }
  const fiber = ctx.plugin({ inject: ['slots', 'sessions', 'locale'], apply: (inner: Context) => { mountDecisionsArea(inner, deps as never) } })
  await fiber.await()
  return { ctx, fiber, deps, stop, sessions, catalogState, bodiesSource }
}

it('registers the Decisions tab between Chat and Trajectory, starts the catalog, and removes both with the plugin', async () => {
  const b = await mounted()
  expect(b.deps.catalog.start).toHaveBeenCalledOnce()
  const entries = b.ctx.slots.entries('conversation.view')
  expect(entries).toHaveLength(1)
  expect(entries[0]!.component).toBe(DecisionsView)
  expect(entries[0]!.options).toMatchObject({ id: 'decisions', order: 4 })
  expect(entries[0]!.locale).toBe('decisions')
  expect(resolveSlotLabel(entries[0]!.options.label)).toBe('Decisions')
  expect(b.stop).not.toHaveBeenCalled()
  await b.fiber.dispose()
  expect(b.ctx.slots.entries('conversation.view')).toEqual([])
  expect(b.stop).toHaveBeenCalledOnce()
})

it('injects one thread\'s sources, its title, the requests, a refresh and a link opener', async () => {
  const b = await mounted()
  const inject = b.ctx.slots.entries('conversation.view')[0]!.inject as never as (sessionId: typeof SID) => DecisionsViewInjected
  const face = inject(SID)
  expect(b.deps.bodies.of).toHaveBeenCalledExactlyOnceWith(SID)
  expect(face.hooks.bodies).toBe(b.bodiesSource)
  expect(face.hooks.catalog).toBe(b.catalogState)
  expect(face.hooks.toolbar).toBe(b.deps.extensions.toolbar.entries)
  expect(face.hooks.panels).toBe(b.deps.extensions.panels.entries)
  expect(face.requests).toBe(b.deps.actions)
  expect(face.openFile).toEqual(expect.any(Function))
  expect(face.hooks.title.getSnapshot()).toBe('Atlas rollout')
  const listener = vi.fn()
  const unsubscribe = face.hooks.title.subscribe(listener)
  b.sessions.set({ byId: {} })
  expect(listener).toHaveBeenCalledOnce()
  expect(face.hooks.title.getSnapshot()).toBe('')
  unsubscribe()
  face.refresh()
  expect(b.deps.bodies.refresh).toHaveBeenCalledExactlyOnceWith(SID)
  face.openArchive()
  face.closeArchive()
  face.moreArchive()
  await face.restoreArchive('dui_1' as never)
  expect(b.deps.archives.open).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: SID })
  expect(b.deps.archives.close).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: SID })
  expect(b.deps.archives.more).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: SID })
  expect(b.deps.archives.restore).toHaveBeenCalledExactlyOnceWith({ kind: 'decision', sessionId: SID }, 'dui_1')
  const open = vi.fn()
  vi.stubGlobal('open', open)
  face.openExternalLink('https://example.com/')
  expect(open).toHaveBeenCalledExactlyOnceWith('https://example.com/', '_blank', 'noopener,noreferrer')
})

it('renders a local Markdown image in a decision and falls back to its alt text on failure', async () => {
  bench(ready(thread(decision(1, { context: IMAGE_MARKDOWN }))))
  await assertLocalImage(document.querySelector('[data-decision="D1"]')!)
})

it('renders Mermaid in a decision and a follow-up with the installed observer', async () => {
  const observer = await startMermaidObserver()
  bench(ready(thread(decision(1, {
    context: MERMAID_FENCE,
    followUps: [followUp(1, { answer: FOLLOWUP_MERMAID_FENCE, answeredAt: '2026-11-28T12:00:00.000Z' })],
  }))))
  const row = document.querySelector('[data-decision="D1"]')!
  await vi.waitFor(() => { expect(diagramCount(row)).toBe(2) })
  expect(observer.render).toHaveBeenCalledTimes(2)
})

it('keeps a fenced option literal and outside Mermaid enhancement', async () => {
  const observer = await startMermaidObserver()
  bench(ready(thread(decision(1, { options: [{ letter: 'A', text: MERMAID_FENCE }] }))))
  const option = document.querySelector('[data-option="A"]')!
  expect(option.textContent).toContain('```mermaid')
  expect(option.textContent).toContain('graph LR')
  expect(option.querySelector('.md-code-block')).toBeNull()
  expect(diagramCount(option)).toBe(0)
  expect(observer.render).not.toHaveBeenCalled()
})

it('renders tables and lists that start a decision context, comment, draft, follow-up answer, or recommendation', () => {
  const table = '| Metric | Value |\n| --- | --- |\n| Latency | 12ms |'
  bench(ready(thread(decision(1, {
    comment: { author: 'Rin', date: 'Nov 27', url: 'https://example.com/c/1', text: table },
    context: table,
    options: [{ letter: 'A', text: 'Ship', draftReply: table }],
    followUps: [followUp(1, { answer: table, answeredAt: '2026-11-28T12:00:00.000Z' })],
    recommendation: { option: 'A', reason: '- Fast\n- Safe' },
  }))))
  const row = document.querySelector('[data-decision="D1"]')!
  const tables = [...row.querySelectorAll('table')]
  expect(tables).toHaveLength(4)
  for (const rendered of tables) {
    expect([...rendered.querySelectorAll('th')].map(cell => cell.textContent)).toEqual(['Metric', 'Value'])
    expect([...rendered.querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['Latency', '12ms'])
  }
  const listItems = [...row.querySelectorAll('ul:not([class*="options"]) li')].map(item => item.textContent)
  expect(listItems).toEqual(['Fast', 'Safe'])
})
