/** Concrete result codecs validate successful values directly, without Remote envelopes or Host-only schema imports. */
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { expect, it, onTestFinished } from 'vitest'
import { remoteResultSchemas, resultJsonSchema } from '../../src/host/remote-results.ts'

const at = '2026-11-29T09:02:54.000Z'
const id = `dui_${'0123456789abcdef'.repeat(2)}`
const answerId = `dua_${'0123456789abcdef'.repeat(2)}`
const delivery = { requestId: 'dui-7c1f', stage: 'read', sentAt: at, readAt: at }
const content = {
  title: 'Where the arm64 base images are stored',
  comment: { author: 'Rin', date: 'Nov 4', url: 'https://example.com/pull/7913#r1', text: 'is not effective' },
  context: 'The fix is pushed.',
  options: [
    { letter: 'A', text: 'Post the reply.', draftReply: 'Done.', irreversible: true },
    { letter: 'B', text: 'Leave it.' },
  ],
  recommendation: { option: 'A', reason: 'The fix is verified.' },
}
const qaEntry = {
  index: 1, question: 'Why is it a problem?', askedAt: at, askedIn: 'view', answer: 'Only when the policy collapses.',
  answeredAt: at, dispatchedTo: 'Investigation', dropped: { at, by: 'user' },
  origin: { thread: 'Atlas rollout', label: 'Q10.1' }, delivery,
}
const decision = {
  kind: 'decision', id, sessionId: 'session-one', number: 12, ...content, revision: 2,
  followUps: [qaEntry, { index: 2, question: 'And on ARM?', askedAt: at, askedIn: 'chat' }],
  waitingOn: 'Atlas rollout', state: 'answered', droppedFrom: 'open', closeReason: 'moot', stateNote: 'No longer needed.',
  answers: [{
    id: answerId, at, words: 'B, and restack', options: ['B'], revision: 2, givenIn: 'relay',
    relayedFrom: 'Billing example', delivery,
    cancel: { at, kind: 'stop', delivery: { requestId: 'dui-7c1f:cancel', stage: 'sent', sentAt: at }, stoppedAt: at },
  }],
  consequence: { status: 'acting', text: 'Restacking.', at },
  urgency: { tier: 'soon', reason: 'Review is waiting.' },
  links: { origin: { thread: 'Atlas rollout', label: 'Q10' }, supersedes: [3, 4], supersededBy: 13 },
  raisedAt: at, updatedAt: at, closedAt: at,
  history: [{ at, by: 'thread', what: 'rewritten', note: 'D12', entryIndex: 1, previous: content }],
}
const archivedDecision = { ...decision, archivedAt: at, archivedReason: 'done' }
const family = {
  kind: 'qa', id, sessionId: 'session-one', number: 3,
  entries: [{ index: 0, question: 'What is ISTIO?', askedAt: at, askedIn: 'page' }, qaEntry],
  about: '#10342', state: 'live', links: {}, raisedAt: at, updatedAt: at, history: [{ at, by: 'user', what: 'raised' }],
}
const log = {
  kind: 'log', id, sessionId: 'session-one', number: 14, entryKind: 'call', title: 'Rebased on main', text: 'Rebased.',
  reason: 'The base moved.', at, replaces: 9, loggedAt: at,
}
const legacyThreadSummary = {
  sessionId: 'session-one', enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' }, qaSeenAt: at,
  legacy: { migratedAt: at, decisionsPath: '/w/decisions.md', qaPath: '/w/qa.md', logPath: '/w/decision_log.md' },
}
const threadSummary = legacyThreadSummary
const itemSummary = {
  id, sessionId: 'session-one', kind: 'decision', number: 12, label: 'D12', title: content.title,
  state: 'open', move: 'user', urgency: 'now', unseenAnswer: false, raisedAt: at, importedAt: at, updatedAt: at,
}

it('parses a baseline and every change frame', () => {
  const frames = [
    { type: 'baseline', threads: [threadSummary], items: [itemSummary] },
    { type: 'item', item: itemSummary },
    { type: 'item-removed', id, sessionId: 'session-one' },
    { type: 'thread', thread: threadSummary },
    { type: 'thread-removed', sessionId: 'session-one' },
  ]
  for (const frame of frames) expect(remoteResultSchemas.follow.parse(frame)).toEqual(frame)
})

it('keeps version-1 Host baselines and thread views unchanged', () => {
  const baseline = { type: 'baseline', threads: [legacyThreadSummary], items: [] }
  expect(remoteResultSchemas.follow.parse(baseline)).toEqual(baseline)
  expect(remoteResultSchemas.thread.parse({ thread: legacyThreadSummary, items: [] }))
    .toEqual({ thread: legacyThreadSummary, items: [] })
})

it('parses complete and empty thread views and nullable item reads', () => {
  const image = {
    attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 12, width: 10, height: 8, name: 'fig.png',
  }
  const withImages = { ...family, entries: [{ ...qaEntry, images: [image], answerImages: [image] }] }
  const view = { thread: threadSummary, items: [decision, family, log] }
  expect(remoteResultSchemas.thread.parse(view)).toEqual(view)
  expect(remoteResultSchemas.thread.parse({ thread: null, items: [] })).toEqual({ thread: null, items: [] })
  expect(remoteResultSchemas.item.parse(decision)).toEqual(decision)
  expect(remoteResultSchemas.item.parse(withImages)).toEqual(withImages)
  expect(remoteResultSchemas.item.parse(null)).toBeNull()
})

it('strips unknown result fields at every depth without removing required fields', () => {
  const baseline = {
    type: 'baseline',
    threads: [{ ...threadSummary, letters: { ...threadSummary.letters, futureLetter: true }, futureSummary: true }],
    items: [{ ...itemSummary, futureDetail: { ignored: true } }], futureFrame: 2,
  }
  expect(remoteResultSchemas.follow.parse(baseline)).toEqual({ type: 'baseline', threads: [threadSummary], items: [itemSummary] })
  const change = { type: 'item', item: { ...itemSummary, futureItem: true }, futureHost: { version: 2 } }
  expect(remoteResultSchemas.follow.parse(change)).toEqual({ type: 'item', item: itemSummary })
  const futureDecision = {
    ...decision, futureRecord: true,
    options: decision.options.map((option, index) => index === 0 ? { ...option, futureOption: true } : option),
    history: [{ ...decision.history[0]!, futureHistory: true }],
    answers: [{ ...decision.answers[0]!, delivery: { ...delivery, futureDelivery: true } }],
  }
  const view = { thread: { ...threadSummary, futureThread: true }, items: [futureDecision], futureThreadResult: true }
  expect(remoteResultSchemas.thread.parse(view)).toEqual({ thread: threadSummary, items: [decision] })
  expect(remoteResultSchemas.follow.safeParse({ type: 'baseline', threads: [] }).success).toBe(false)
  expect(remoteResultSchemas.thread.safeParse({ thread: threadSummary, items: [{ ...decision, title: null }] }).success).toBe(false)
  expect(remoteResultSchemas.export.parse({ markdown: '# Decisions\n', futureExport: true })).toEqual({ markdown: '# Decisions\n' })
})

it('parses history with and without a continuation cursor', () => {
  const page = { items: [decision, family, log], nextCursor: 'next-page' }
  expect(remoteResultSchemas.history.parse(page)).toEqual(page)
  expect(remoteResultSchemas.history.parse({ items: [] })).toEqual({ items: [] })
  expect(remoteResultSchemas.item.parse(archivedDecision)).toEqual(archivedDecision)
  expect(remoteResultSchemas.history.parse({ items: [archivedDecision] })).toEqual({ items: [archivedDecision] })
})

it('parses every answer outcome and requires the answer id only for a recorded answer', () => {
  expect(remoteResultSchemas.answer.parse({ outcome: 'recorded', answerId, item: decision }))
    .toEqual({ outcome: 'recorded', answerId, item: decision })
  for (const outcome of ['stale', 'not_open', 'archived']) {
    const result = { outcome, item: decision }
    expect(remoteResultSchemas.answer.parse(result)).toEqual(result)
  }
})

it('parses every cancellation outcome', () => {
  for (const outcome of ['undone', 'stop_sent', 'too_late', 'not_cancellable']) {
    const result = { outcome, item: decision }
    expect(remoteResultSchemas.cancelAnswer.parse(result)).toEqual(result)
  }
})

it('parses every follow-up result for decisions and question families', () => {
  for (const item of [decision, family]) {
    const result = { outcome: 'recorded', label: item === decision ? 'D12.1' : 'Q3.1', item }
    expect(remoteResultSchemas.followUp.parse(result)).toEqual(result)
  }
  expect(remoteResultSchemas.followUp.parse({ outcome: 'not_open', item: decision }))
    .toEqual({ outcome: 'not_open', item: decision })
  expect(remoteResultSchemas.followUp.parse({ outcome: 'not_open', item: null })).toEqual({ outcome: 'not_open', item: null })
  expect(remoteResultSchemas.followUp.parse({ outcome: 'archived', item: null })).toEqual({ outcome: 'archived', item: null })
  expect(remoteResultSchemas.followUp.parse({ outcome: 'sent', item: null })).toEqual({ outcome: 'sent', item: null })
})

it('parses both ask outcomes and each kind of dropped or restored item', () => {
  for (const outcome of ['sent', 'archived']) {
    expect(remoteResultSchemas.ask.parse({ outcome, item: null })).toEqual({ outcome, item: null })
  }
  expect(remoteResultSchemas.drop.parse(family)).toEqual(family)
  expect(remoteResultSchemas.drop.parse(archivedDecision)).toEqual(archivedDecision)
  expect(remoteResultSchemas.restore.parse(log)).toEqual(log)
})

it('parses archive pages and explicit archive results', () => {
  expect(remoteResultSchemas.archive.parse(archivedDecision)).toEqual(archivedDecision)
  expect(remoteResultSchemas.archived.parse({ items: [archivedDecision], total: 1, nextCursor: 'next-page' }))
    .toEqual({ items: [archivedDecision], total: 1, nextCursor: 'next-page' })
  expect(remoteResultSchemas.archived.parse({ items: [], total: 0 })).toEqual({ items: [], total: 0 })
  expect(remoteResultSchemas.archivedCount.parse({ decision: 2, qa: 1, log: 0 })).toEqual({ decision: 2, qa: 1, log: 0 })
})

it('selects archived item variants before stripping unknown keys', () => {
  const records = [
    archivedDecision,
    { ...family, state: 'dropped', archivedAt: at, archivedReason: 'dropped' },
    { ...log, archivedAt: at, archivedReason: 'user' },
  ]
  for (const item of records) {
    expect(remoteResultSchemas.item.parse(item)).toEqual(item)
    expect(remoteResultSchemas.history.parse({ items: [item] })).toEqual({ items: [item] })
    expect(remoteResultSchemas.drop.parse(item)).toEqual(item)
  }
  expect(remoteResultSchemas.item.parse({ ...archivedDecision, futureDetail: true })).toEqual(archivedDecision)
})

it('parses void, Markdown, and every import outcome', () => {
  expect(remoteResultSchemas.markSeen.parse(undefined)).toBeUndefined()
  expect(remoteResultSchemas.enable.parse(undefined)).toBeUndefined()
  expect(remoteResultSchemas.export.parse({ markdown: '# Decisions\n' })).toEqual({ markdown: '# Decisions\n' })
  for (const outcome of ['imported', 'dry_run', 'refused']) {
    const result = { outcome, labels: ['D1', 'Q2'], problems: outcome === 'refused' ? ['Already imported.'] : [] }
    expect(remoteResultSchemas.import.parse(result)).toEqual(result)
  }
})

it('lets the released result codecs strip fields added by the archive version', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const source = execFileSync('git', ['show', '038fefb:src/host/remote-results.ts'], { cwd: root, encoding: 'utf8' })
  const javascript = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2022 },
  }).outputText
  const temporary = await mkdtemp(path.join(root, 'node_modules/.released-results-'))
  onTestFinished(async () => { await rm(temporary, { recursive: true, force: true }) })
  const modulePath = path.join(temporary, 'remote-results.mjs')
  await writeFile(modulePath, javascript)
  const released = await import(pathToFileURL(modulePath).href) as { remoteResultSchemas: typeof remoteResultSchemas }

  const frames = [
    { type: 'baseline', threads: [threadSummary], items: [itemSummary] },
    { type: 'item', item: itemSummary },
    { type: 'item-removed', id, sessionId: 'session-one' },
    { type: 'thread', thread: threadSummary },
    { type: 'thread-removed', sessionId: 'session-one' },
  ]
  for (const frame of frames) expect(released.remoteResultSchemas.follow.parse(frame)).toEqual(frame)
  const thread = { thread: threadSummary, items: [decision, family, log] }
  expect(released.remoteResultSchemas.thread.parse(thread)).toEqual(thread)
  for (const method of ['item', 'history', 'drop'] as const) {
    const value = method === 'history' ? { items: [decision] } : decision
    const expected = method === 'history' ? { items: [decision] } : decision
    expect(released.remoteResultSchemas[method].parse(value)).toEqual(expected)
  }
  expect(released.remoteResultSchemas.restore.parse(decision)).toEqual(decision)
  expect(released.remoteResultSchemas.answer.parse({ outcome: 'not_open', item: decision }))
    .toEqual({ outcome: 'not_open', item: decision })
  expect(released.remoteResultSchemas.cancelAnswer.parse({ outcome: 'too_late', item: decision }))
    .toEqual({ outcome: 'too_late', item: decision })
  expect(released.remoteResultSchemas.followUp.parse({ outcome: 'not_open', item: decision }))
    .toEqual({ outcome: 'not_open', item: decision })
  for (const outcome of ['sent', 'archived']) {
    expect(released.remoteResultSchemas.ask.parse({ outcome, item: null })).toEqual({ outcome, item: null })
  }
  expect(released.remoteResultSchemas.markSeen.parse(undefined)).toBeUndefined()
  expect(released.remoteResultSchemas.enable.parse(undefined)).toBeUndefined()
  expect(released.remoteResultSchemas.export.parse({ markdown: '# Decisions\n' })).toEqual({ markdown: '# Decisions\n' })
  for (const outcome of ['imported', 'dry_run', 'refused']) {
    const result = { outcome, labels: ['D1', 'Q2'], problems: outcome === 'refused' ? ['Already imported.'] : [] }
    expect(released.remoteResultSchemas.import.parse(result)).toEqual(result)
  }
})

const methodNames = [
  'follow', 'thread', 'item', 'history', 'answer', 'cancelAnswer', 'followUp', 'ask', 'sendChat', 'transcribe', 'agents', 'drop', 'restore', 'archived', 'archivedCount', 'archive', 'archiveEntry',
  'markSeen', 'export', 'enable', 'import',
] as const
type MethodName = (typeof methodNames)[number]

const malformed = {
  follow: [
    { item: itemSummary },
    { type: 'unknown' },
    { type: 'item' },
    { type: 'item-removed', id: 12, sessionId: 'session-one' },
    { type: 'baseline', items: [] },
  ],
  thread: [
    { thread: threadSummary },
    { thread: null, items: 'none' },
    { thread: null, items: [{ ...decision, kind: 'unknown' }] },
    { thread: { ...threadSummary, enabled: 'yes' }, items: [] },
  ],
  item: [
    42,
    { ...decision, kind: 'unknown' },
    { ...family, entries: [] },
  ],
  history: [
    { nextCursor: 'next-page' },
    { items: [], nextCursor: 7 },
    { items: [{ ...log, entryKind: 'note' }] },
  ],
  answer: [
    { answerId, item: decision },
    { outcome: 'recorded', item: decision },
    { outcome: 'recorded', answerId, item: family },
  ],
  cancelAnswer: [
    { item: decision },
    { outcome: 'recorded', item: decision },
    { outcome: 'undone', item: family },
  ],
  followUp: [
    { item: decision },
    { outcome: 'recorded', item: decision },
    { outcome: 'recorded', label: 'D12.1', item: log },
    { outcome: 'archived' },
    { outcome: 'sent', item: decision },
  ],
  ask: [
    { outcome: 'recorded', item: null },
    { outcome: 'sent' },
    { outcome: 'sent', item: decision },
  ],
  sendChat: [
    { outcome: 'recorded' },
    {},
  ],
  transcribe: [
    {},
    { text: 123 },
  ],
  agents: [
    {},
    { threads: [{ sessionId: 's1', running: 'yes' }] },
  ],
  drop: [
    { ...decision, revision: '2' },
    { ...decision, title: 42 },
    itemSummary,
  ],
  restore: [
    { ...family, state: 'answered' },
    { ...log, entryKind: 'note' },
  ],
  archived: [
    { items: [decision] },
    { items: [], nextCursor: 7 },
  ],
  archivedCount: [
    { decision: -1, qa: 0, log: 0 },
    { decision: 0, qa: 0 },
  ],
  archive: [
    decision,
    { ...archivedDecision, archivedReason: 'removed' },
  ],
  archiveEntry: [
    log,
    { ...decision, kind: 'unknown' },
  ],
  markSeen: [null, {}, 'done'],
  export: [{}, { markdown: null }],
  enable: [null, false],
  import: [
    { outcome: 'imported', labels: [] },
    { outcome: 'unknown', labels: [], problems: [] },
    { outcome: 'refused', labels: 'D1', problems: [] },
  ],
} satisfies Record<MethodName, readonly unknown[]>

it('rejects malformed values and discriminants for every result schema', () => {
  expect(Object.keys(remoteResultSchemas)).toEqual(methodNames)
  for (const name of methodNames) {
    expect(malformed[name].length, name).toBeGreaterThan(0)
    for (const value of malformed[name]) expect(remoteResultSchemas[name].safeParse(value).success, name).toBe(false)
  }
})

it('creates a strict, fully qualified codec and a projection or explicit projection error for every method', () => {
  for (const name of methodNames) {
    const schema = remoteResultSchemas[name]
    const symbol = name === 'follow' ? 'frame' : `result/${name}`
    const codec = resultJsonSchema(symbol, schema)
    expect(codec.mode, name).toBe('strict')
    expect(codec.typeSymbol, name).toBe(`@dsh-external/dsh-decisions#${symbol}`)
    expect(codec.create(), name).toBe(schema)
    if (name === 'markSeen' || name === 'enable') {
      expect(codec.jsonSchema, name).toBeUndefined()
      expect(codec.jsonSchemaError, name).toContain('Void cannot be represented in JSON Schema')
    } else {
      expect(codec.jsonSchema, name).toBeTypeOf('object')
      expect(codec.jsonSchemaError, name).toBeUndefined()
    }
  }
})
