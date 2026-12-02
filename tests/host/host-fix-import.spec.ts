/** The export's title line, where a relayed follow-up came from, and how an item imported without a date is marked. */
import { expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { exportMarkdown } from '../../src/host/export.ts'
import { validateImport } from '../../src/host/import.ts'
import { renderItem, renderList } from '../../src/host/render.ts'
import { summaryOf } from '../../src/host/summary.ts'
import type { DecisionContent, DecisionRecord, ImportRequest, QaFamilyRecord } from '../../src/host/index.ts'
import { deliveryFixture, thread } from './delivery.fixture.ts'
import { content, one, openStore, START } from './store.fixture.ts'

const TIME_ZONE = 'America/Los_Angeles'
const origin = { thread: 'Atlas rollout', label: 'Q24' }

function lettered(overrides: Partial<DecisionContent> = {}): DecisionContent {
  const { options, ...rest } = content()
  return { ...rest, options: options.map((option, index) => ({ ...option, letter: String.fromCharCode(65 + index) })), ...overrides }
}

function request(overrides: Partial<ImportRequest> = {}): ImportRequest {
  return {
    sessionId: one, next: { decision: 3, qa: 3, log: 1 },
    decisions: [
      { number: 1, ...lettered(), followUps: [{ index: 1, question: 'Why?', askedAt: '2026-11-26T21:26:00.000Z', answer: 'Because.', origin }] },
      { number: 2, ...lettered({ title: 'Dated' }), followUps: [], raisedAt: '2026-11-20T05:14:00.000Z' },
    ],
    questions: [
      {
        number: 1, origin: { thread: 'Sandboxes', label: 'D4' },
        entries: [
          { index: 0, question: 'What is ISTIO?', askedAt: '2026-11-21T05:00:00.000Z', answer: 'A service mesh.' },
          { index: 1, question: 'And on ARM?', askedAt: '2026-11-26T21:26:00.000Z', dispatchedTo: 'Sandboxes', origin },
        ],
      },
      { number: 2, entries: [{ index: 0, question: 'How old is this?' }] },
    ],
    legacy: { migratedAt: START },
    ...overrides,
  }
}

it('heads an export with the request\'s title, else the thread\'s current title, else the neutral heading', async () => {
  const f = await deliveryFixture()
  const read = vi.spyOn(f.ctx.sessionQuery, 'readTitleSnapshots')
  const titled = { status: 'fulfilled' as const, sessionId: thread, value: { session: {} as never, title: { title: 'Atlas' } as never } }
  read.mockResolvedValueOnce([titled])
  expect(await f.service.exportMarkdown({ sessionId: thread, what: 'decisions' })).toEqual({ markdown: '# Atlas: open decisions\n\nNone.\n' })
  read.mockResolvedValueOnce([titled])
  expect((await f.service.exportMarkdown({ sessionId: thread, what: 'qa' })).markdown).toBe('# Atlas: Q&A\n\nNone.\n')
  read.mockResolvedValueOnce([titled])
  expect((await f.service.exportMarkdown({ sessionId: thread, what: 'log' })).markdown).toMatch(/^# Atlas: decision log\n/u)
  expect(read).toHaveBeenCalledTimes(3)
  expect((await f.service.exportMarkdown({ sessionId: thread, title: 'Given', what: 'decisions' })).markdown).toBe('# Given: open decisions\n\nNone.\n')
  expect(read).toHaveBeenCalledTimes(3)
  read.mockRestore()
  expect((await f.service.exportMarkdown({ sessionId: thread, what: 'decisions' })).markdown).toBe('# Decisions: open decisions\n\nNone.\n')
  expect((await f.service.exportMarkdown({ sessionId: SessionId('no-such-thread'), what: 'qa' })).markdown).toBe('# Q&A: Q&A\n\nNone.\n')
  expect(f.ctx.agents.get(thread)).toBeUndefined()
})

it('keeps where an imported follow-up was relayed from, and shows it in the read text and the export', async () => {
  const { store } = await openStore()
  expect((await store.importThread(request())).outcome).toBe('imported')
  const record = store.threadOrDefault(one)
  const decision = store.resolve(one, 'D1')?.item as DecisionRecord
  const family = store.resolve(one, 'Q1')?.item as QaFamilyRecord
  expect(decision.followUps[0]).toMatchObject({ index: 1, origin })
  expect(family.entries[1]).toMatchObject({ index: 1, origin })
  expect(family.entries[0]).not.toHaveProperty('origin')
  expect(family.links.origin).toEqual({ thread: 'Sandboxes', label: 'D4' })
  expect(renderItem(decision, record, TIME_ZONE)).toContain('D1.1 (Nov 26, 1:26 PM PST; relayed from Atlas rollout Q24). Why?')
  expect(renderItem(family, record, TIME_ZONE)).toContain('Q1.1 (Nov 26, 1:26 PM PST; relayed from Atlas rollout Q24). And on ARM?')
  expect(renderItem(family, record, TIME_ZONE)).toContain('Q1 (Nov 20, 9:00 PM PST). What is ISTIO?')
  expect(exportMarkdown(store, { sessionId: one, what: 'item', itemId: decision.id }, TIME_ZONE))
    .toContain('**Q (Nov 26, 1:26 PM PST; relayed from Atlas rollout Q24).** Why?')
  expect(exportMarkdown(store, { sessionId: one, what: 'qa' }, TIME_ZONE)).toContain([
    '**Q1 (Nov 20, 9:00 PM PST; relayed from Sandboxes D4).** What is ISTIO?', '**A.** A service mesh.',
    '**Q1.1 (Nov 26, 1:26 PM PST; relayed from Atlas rollout Q24).** And on ARM?', '**A.** Dispatched to Sandboxes.',
  ].join('\n\n'))
})

it('keeps the origin of a relayed follow-up a thread records, and of a new family on its links only', async () => {
  const { store } = await openStore()
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'relay', origin })
  expect(family.links.origin).toEqual(origin)
  expect(family.entries[0]).not.toHaveProperty('origin')
  const { entry } = await store.addFollowUp(family.id, { question: 'And on ARM?', askedIn: 'relay', origin })
  expect(entry.origin).toEqual(origin)
  expect((await store.addFollowUp(family.id, { question: 'Plain?', askedIn: 'chat' })).entry).not.toHaveProperty('origin')
})

it('refuses an import whose origin lacks the thread or the label', () => {
  const blank = { thread: ' ', label: 'Q24' }
  const base = request()
  expect(validateImport(base, [])).toEqual([])
  expect(validateImport({
    ...base,
    decisions: [{ ...base.decisions[0]!, origin: { thread: 'Atlas rollout', label: '' }, followUps: [{ index: 1, question: 'Why?', origin: blank }] }],
    questions: [{ number: 1, origin: blank, entries: [{ index: 0, question: 'What?', origin: blank }] }],
  }, [])).toEqual([
    'D1: origin needs the thread and the label it came from.',
    'D1.1: origin needs the thread and the label it came from.',
    'Q1: origin needs the thread and the label it came from.',
    'Q1: origin needs the thread and the label it came from.',
  ])
})

it('marks an item imported without a date, so a list says when it was imported instead of an age', async () => {
  const { store, clock } = await openStore()
  await store.importThread(request())
  clock.advance(3 * 86_400_000)
  const record = store.threadOrDefault(one)
  const [undated, dated] = [store.resolve(one, 'D1')!.item, store.resolve(one, 'D2')!.item]
  const [family, bare] = [store.resolve(one, 'Q1')!.item, store.resolve(one, 'Q2')!.item]
  expect(undated).toMatchObject({ raisedAt: START, history: [{ at: START, by: 'host', what: 'imported' }] })
  expect(summaryOf(undated, record)).toMatchObject({ raisedAt: START, importedAt: START })
  expect(summaryOf(bare, record)).toMatchObject({ importedAt: START })
  expect(summaryOf(dated, record)).not.toHaveProperty('importedAt')
  expect(summaryOf(family, record)).not.toHaveProperty('importedAt')
  const raised = await store.raiseDecision(one, content(), {})
  expect(summaryOf(raised, record)).not.toHaveProperty('importedAt')
  const lines = renderList([undated, dated, bare], record, TIME_ZONE, clock.now()).split('\n')
  expect(lines[0]).toBe('D1 | Where the arm64 base images are stored | open | the user\'s move | imported Nov 29, 1:00 AM PST')
  expect(lines[1]).toBe('D2 | Dated | open | the user\'s move | raised Nov 19, 9:14 PM PST (12d ago)')
  expect(lines[2]).toBe('Q2 | How old is this? | live | your move | imported Nov 29, 1:00 AM PST | unanswered: Q2')
})

it('stores an imported time written with an offset as the same instant as its Z form', async () => {
  const { store } = await openStore()
  const base = request()
  expect((await store.importThread({
    ...base,
    decisions: [{ ...base.decisions[0]!, raisedAt: '2026-11-19T21:14:00-08:00', followUps: [{ index: 1, question: 'Why?', askedAt: '2026-11-26T13:26:00-08:00' }] }],
    questions: [{ number: 1, entries: [{ index: 0, question: 'What is ISTIO?', askedAt: '2026-11-20T21:00:00-08:00[America/Los_Angeles]' }] }],
    legacy: { migratedAt: '2026-11-29T01:00:00-08:00' },
  })).outcome).toBe('imported')
  const decision = store.resolve(one, 'D1')?.item as DecisionRecord
  const family = store.resolve(one, 'Q1')?.item as QaFamilyRecord
  expect(decision.raisedAt).toBe('2026-11-20T05:14:00.000Z')
  expect(decision.followUps[0]!.askedAt).toBe('2026-11-26T21:26:00.000Z')
  expect(family).toMatchObject({ raisedAt: '2026-11-21T05:00:00.000Z', entries: [{ askedAt: '2026-11-21T05:00:00.000Z' }] })
  expect(store.threadOrDefault(one).legacy).toEqual({ migratedAt: '2026-11-29T09:00:00.000Z' })
})

it('writes a heading inside an item\'s text as a bold line in the old layout, keeps a bullet\'s later lines in the bullet, and writes a shared draft once', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content({
    context: '## Background\n\nThe fix is pushed.\n\n```sh\n# not a heading\n```\n\n   ### **Risk** ##\n\n## \n\n#hashtag stays',
    options: [{ text: 'Post the reply.\n\n# Why', draftReply: '#### Draft\n\nDone.' }, { text: 'Leave it.', draftReply: '#### Draft\n\nDone.' }, { text: 'Wait.', draftReply: 'Later.' },
      { text: 'Ask.', draftReply: '(D) and (E), root: Hello.' }, { text: 'Ask twice.', draftReply: '(D) and (E), root: Hello.' }],
    recommendation: { option: 'A', reason: '## D9. Verified' },
    comment: { author: 'reviewer', date: 'Nov 28', url: 'https://example.com/c/1', text: '# Review\n\nPlease fix.' },
  }), {})
  await store.addFollowUp(decision.id, { question: '## Why?', askedIn: 'chat' })
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  await store.answerEntry(family.id, 0, { answer: '## Short answer\n\nA service mesh.\n\n~~~\n## kept\n~~~' })
  const decisions = exportMarkdown(store, { sessionId: one, title: 'Atlas', what: 'decisions' }, TIME_ZONE)
  const qa = exportMarkdown(store, { sessionId: one, title: 'Atlas', what: 'qa' }, TIME_ZONE)
  expect(decisions.split('\n').filter(line => /^ {0,3}#{1,6}\s/u.test(line))).toEqual([
    '# Atlas: open decisions', '## D1. Where the arm64 base images are stored', '# not a heading',
  ])
  expect(decisions).toContain('**Context.** **Background**\n\nThe fix is pushed.\n\n```sh\n# not a heading\n```\n\n**Risk**\n\n\n\n#hashtag stays')
  expect(decisions).toContain('- (A) Post the reply.\n\n  **Why**\n- (B) Leave it.')
  expect(decisions).toContain('**Draft reply.**\n- (A) and (B): **Draft**\n\n  Done.\n- (C) Later.\n- (D) and (E), root: Hello.')
  expect(decisions).toContain('https://example.com/c/1>): **Review**\n\nPlease fix.')
  expect(decisions).toContain(').** \\## Why?')
  expect(decisions).toContain('**Recommendation.** (A): **D9. Verified**')
  expect(qa).toContain('**A.** **Short answer**\n\nA service mesh.\n\n~~~\n## kept\n~~~')
})
