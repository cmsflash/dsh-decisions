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
  })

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
