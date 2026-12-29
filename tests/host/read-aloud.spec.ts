/** Spoken text resolution and optional Host registration with `dsh-read-aloud`. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import {
  READ_ALOUD_SOURCE, registerDecisionsReadAloud, resolveDecisionSpeech,
  type ReadAloudHostService, type SpokenContent,
} from '../../src/host/read-aloud.ts'
import { content, one, openStore, START, two } from './store.fixture.ts'

it('resolves core decision speech including comment, single/shared/multiple draft replies, and recommendation', async () => {
  const { store } = await openStore()
  const simple = await store.raiseDecision(one, content({
    title: 'Ship refresh?',
    comment: { author: 'Rin', date: 'Nov 4', url: 'https://example.com/pr/1#r1', text: '## Note\nLooks risky.' },
    context: '### Summary\nZero errors in staging.',
    options: [
      { text: 'Ship today.', draftReply: 'Shipping now.' },
      { text: 'Hold until Monday.' },
    ],
    recommendation: { option: 'A', reason: 'Rollback is lossless.' },
  }), {})

  const spoken = resolveDecisionSpeech(store, { sessionId: one, key: `${simple.id}:core` })
  expect(spoken).toEqual({
    kind: 'markdown',
    text: [
      'D1. Ship refresh?',
      'Comment by Rin.\n\n**Note**\nLooks risky.',
      'Context.\n\n**Summary**\nZero errors in staging.',
      'Options.\n- Option A. Ship today.\n- Option B. Hold until Monday.',
      'Draft reply for Option A.\n\nShipping now.',
      'Recommendation. Option A. Rollback is lossless.',
    ].join('\n\n'),
    parts: [
      {
        label: 'intro',
        text: [
          'D1. Ship refresh?',
          'Comment by Rin.\n\n**Note**\nLooks risky.',
          'Context.\n\n**Summary**\nZero errors in staging.',
          'Options.',
        ].join('\n\n'),
      },
      { label: 'option:A', text: 'Option A. Ship today.' },
      { label: 'option:B', text: 'Option B. Hold until Monday.' },
      {
        label: 'recommendation',
        text: 'Draft reply for Option A.\n\nShipping now.\n\nRecommendation. Option A. Rollback is lossless.',
      },
    ],
  })

  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${simple.id}:option:A` })).toEqual({
    kind: 'markdown',
    text: 'Option A. Ship today.',
  })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${simple.id}:option:Z` })).toBeUndefined()

  const multi = await store.raiseDecision(one, content({
    title: 'Reply choices',
    options: [
      { text: 'Merge and reply.', draftReply: 'Done.' },
      { text: 'Wait and reply.', draftReply: 'Done.' },
      { text: 'Push back.', draftReply: 'Keeping current design.' },
    ],
    recommendation: { option: 'A', reason: 'Fastest.' },
  }), {})
  const multiSpoken = resolveDecisionSpeech(store, { sessionId: one, key: `${multi.id}:core` })
  expect(multiSpoken?.text).toContain('Draft replies.\n- For Option A and Option B. Done.\n- For Option C. Keeping current design.')
  expect(multiSpoken?.parts?.at(-1)?.text).toContain('Draft replies.\n- For Option A and Option B. Done.\n- For Option C. Keeping current design.')

  const noDraft = await store.raiseDecision(one, content({ title: 'Plain choice', options: [{ text: 'Yes.' }, { text: 'No.' }] }), {})
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${noDraft.id}:core` })?.text).not.toContain('Draft')
})

it('resolves answered decision follow-ups, Q&A entries, archived items, and refuses invalid/unanswered/wrong-session keys', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content({ title: 'Keep cache?' }), {})
  await store.addFollowUp(decision.id, { question: 'What is TTL?', askedIn: 'view', askedAt: START })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${decision.id}:entry:1` })).toBeUndefined()
  await store.answerEntry(decision.id, 1, { answer: '24 hours.' })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${decision.id}:entry:1` })).toEqual({
    kind: 'markdown',
    text: 'Question. What is TTL?\n\nAnswer.\n\n24 hours.',
  })
  await store.addFollowUp(decision.id, { question: 'Drop me', askedIn: 'view', askedAt: START, answer: 'Ignored.' })
  await store.drop(decision.id, 'user', 2, { words: 'Drop D1.2', at: START })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${decision.id}:entry:2` })).toBeUndefined()
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${decision.id}:entry:9` })).toBeUndefined()

  const qa = await store.askQuestion(one, { question: 'Why OOM?', askedIn: 'chat', askedAt: START, answer: 'Shm cache.' })
  await store.addFollowUp(qa.id, { question: 'Streaming fixes it?', askedIn: 'view', askedAt: START, answer: 'Yes, 2.1 GiB.' })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${qa.id}:core` })).toBeUndefined()
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${qa.id}:option:A` })).toBeUndefined()
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${qa.id}:entry:0` })).toEqual({
    kind: 'markdown',
    text: 'Q1. Why OOM?\n\nAnswer.\n\nShm cache.',
  })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${qa.id}:entry:1` })).toEqual({
    kind: 'markdown',
    text: 'Q1.1. Streaming fixes it?\n\nAnswer.\n\nYes, 2.1 GiB.',
  })

  await store.archive(decision.id)
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${decision.id}:core` })?.text).toContain('D1. Keep cache?')

  const log = await store.log(one, { entryKind: 'call', title: 'Pinned', text: 'Did it.', at: START })
  expect(resolveDecisionSpeech(store, { sessionId: one, key: `${log.id}:entry:0` })).toBeUndefined()

  expect(resolveDecisionSpeech(store, { sessionId: two, key: `${qa.id}:entry:0` })).toBeUndefined()
  expect(resolveDecisionSpeech(store, { sessionId: one, key: 'not-a-valid-key' })).toBeUndefined()
  expect(resolveDecisionSpeech(store, { sessionId: one, key: 'missing:core' })).toBeUndefined()

  const noThread = resolveDecisionSpeech(
    { item: id => store.item(id), archivedItem: id => store.archivedItem(id), thread: () => undefined },
    { sessionId: one, key: `${qa.id}:entry:0` },
  )
  expect(noThread?.text).toContain('Q1. Why OOM?')
})

it('optionally registers the decisions source on ctx.readAloud and disposes cleanly', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content({ title: 'Audio hook' }), {})

  const ctx = new Context()
  registerDecisionsReadAloud(ctx, store)

  ctx.provide('readAloud' as never, {} as ReadAloudHostService)
  await Promise.resolve()

  const disposed = vi.fn()
  let registered: ((req: { readonly sessionId: typeof one; readonly key: string }, signal: AbortSignal) => Promise<SpokenContent | undefined>) | undefined
  const ctx2 = new Context()
  const registerSource = vi.fn((name: string, resolver: NonNullable<typeof registered>) => {
    expect(name).toBe(READ_ALOUD_SOURCE)
    registered = resolver
    return disposed
  })
  registerDecisionsReadAloud(ctx2, store)
  ctx2.provide('readAloud' as never, { registerSource } satisfies ReadAloudHostService)
  await new Promise(resolve => setTimeout(resolve, 0))

  expect(registerSource).toHaveBeenCalledTimes(1)
  const resolved = await registered!({ sessionId: one, key: `${decision.id}:core` }, new AbortController().signal)
  expect(resolved?.text).toContain('D1. Audio hook')

  await ctx2.fiber.dispose()
  expect(disposed).toHaveBeenCalledTimes(1)
  await ctx.fiber.dispose()
})

it('triggers pregenerateSource on open decision raises/rewrites and answered follow-ups/Q&As, skipping closed, unanswered, dropped, archived, and log items', async () => {
  const { store } = await openStore()
  const ctx = new Context()
  const pregenerateSource = vi.fn()
  const registerSource = vi.fn(() => vi.fn())
  registerDecisionsReadAloud(ctx, store)
  ctx.provide('readAloud' as never, { registerSource, pregenerateSource } satisfies ReadAloudHostService)
  await new Promise(resolve => setTimeout(resolve, 0))

  // Raising an open decision triggers :core pregeneration.
  const decision = await store.raiseDecision(one, content({ title: 'Ship Voxtral?' }), {})
  expect(pregenerateSource).toHaveBeenCalledWith({
    sessionId: one, source: READ_ALOUD_SOURCE, key: `${decision.id}:core`,
  })
  pregenerateSource.mockClear()

  // Rewriting an open decision triggers :core again.
  await store.rewriteDecision(decision.id, { title: 'Ship Voxtral 3.1?' }, {})
  expect(pregenerateSource).toHaveBeenCalledWith({
    sessionId: one, source: READ_ALOUD_SOURCE, key: `${decision.id}:core`,
  })
  pregenerateSource.mockClear()

  // Unanswered follow-up does not pregenerate that follow-up entry; answering it does.
  await store.addFollowUp(decision.id, { question: 'Why Voxtral?', askedIn: 'view', askedAt: START })
  expect(pregenerateSource).not.toHaveBeenCalledWith(expect.objectContaining({ key: `${decision.id}:entry:1` }))
  pregenerateSource.mockClear()

  await store.answerEntry(decision.id, 1, { answer: 'Number two on Speech Arena.' })
  expect(pregenerateSource).toHaveBeenCalledWith({
    sessionId: one, source: READ_ALOUD_SOURCE, key: `${decision.id}:entry:1`,
  })
  pregenerateSource.mockClear()

  // Archiving a decision follow-up excludes it from pregeneration.
  await store.archiveEntry(decision.id, 1)
  expect(pregenerateSource).not.toHaveBeenCalledWith(expect.objectContaining({ key: `${decision.id}:entry:1` }))
  pregenerateSource.mockClear()

  // Answering the decision stops :core pregeneration while keeping live item in store.
  await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view', at: START })
  expect(pregenerateSource).not.toHaveBeenCalledWith(expect.objectContaining({ key: `${decision.id}:core` }))
  pregenerateSource.mockClear()

  // Q&A asked with an answer pregenerates entry:0; unanswered follow-up does not; answered follow-up does.
  const qa = await store.askQuestion(one, { question: 'Cost?', askedIn: 'chat', askedAt: START, answer: '$13 per million.' })
  expect(pregenerateSource).toHaveBeenCalledWith({
    sessionId: one, source: READ_ALOUD_SOURCE, key: `${qa.id}:entry:0`,
  })
  pregenerateSource.mockClear()

  await store.addFollowUp(qa.id, { question: 'Opus?', askedIn: 'view', askedAt: START })
  expect(pregenerateSource).not.toHaveBeenCalledWith(expect.objectContaining({ key: `${qa.id}:entry:1` }))
  pregenerateSource.mockClear()

  await store.answerEntry(qa.id, 1, { answer: 'Yes.' })
  expect(pregenerateSource).toHaveBeenCalledWith({
    sessionId: one, source: READ_ALOUD_SOURCE, key: `${qa.id}:entry:1`,
  })
  pregenerateSource.mockClear()

  // Dropping a follow-up excludes it from pregeneration; archiving entry:0's answer excludes entry:0.
  await store.drop(qa.id, 'user', 1, { words: 'Drop Q1.1', at: START })
  expect(pregenerateSource).not.toHaveBeenCalledWith(expect.objectContaining({ key: `${qa.id}:entry:1` }))
  pregenerateSource.mockClear()

  await store.archiveEntry(qa.id, 0, qa.entries[0]!.answeredAt)
  expect(pregenerateSource).not.toHaveBeenCalledWith(expect.objectContaining({ key: `${qa.id}:entry:0` }))
  pregenerateSource.mockClear()

  // Log entries and whole-item archives do not pregenerate.
  await store.log(one, { entryKind: 'call', title: 'Logged', text: 'Done.', at: START })
  await store.archive(decision.id)
  expect(pregenerateSource).not.toHaveBeenCalled()

  // Disposing unsubscribes from store.onChange.
  await ctx.fiber.dispose()
  await store.raiseDecision(one, content({ title: 'After dispose' }), {})
  expect(pregenerateSource).not.toHaveBeenCalled()
})
