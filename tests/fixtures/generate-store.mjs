import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readdir, readFile, rm } from 'node:fs/promises'
import { registerHooks, syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const fixtureDirectory = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(fixtureDirectory, '../..')
const sourcePaths = JSON.parse(await readFile(path.join(pluginRoot, '.dsh/source-paths.json'), 'utf8'))
function checkoutRuntime(specifier) {
  const source = sourcePaths[specifier]?.[0]
  assert.ok(source, `No checkout source mapping for ${specifier}`)
  const match = source.match(/^(.*?)\/src(?:\/|$)/u)
  assert.ok(match, `No package root for ${source}`)
  const packageRoot = match[1]
  const manifest = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8'))
  const subpath = specifier === manifest.name ? '.' : `./${specifier.slice(manifest.name.length + 1)}`
  const entry = manifest.exports?.[subpath]
  const runtime = typeof entry === 'string' ? entry : entry?.default ?? entry?.import
  assert.ok(runtime, `No compiled export for ${specifier}`)
  return path.resolve(packageRoot, runtime)
}
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('@deepseek-ai/')) return nextResolve(specifier, context)
    return { shortCircuit: true, url: pathToFileURL(checkoutRuntime(specifier)).href }
  },
})

let nextId = 0
function deterministicHex() {
  return `00000000000040008000${(++nextId).toString(16).padStart(12, '0')}`
}
crypto.randomUUID = () => {
  const hex = deterministicHex()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
syncBuiltinESMExports()

const [{ Context }, { default: Storage }, StorageDomain, StorageJson, { decisionsDomain }, { DecisionStore }] = await Promise.all([
  import('@deepseek-ai/cordis'),
  import('@deepseek-ai/dsh-storage'),
  import('@deepseek-ai/dsh-storage-domain'),
  import('@deepseek-ai/dsh-storage-json'),
  import('../../lib/host/spec.js'),
  import('../../lib/host/store.js'),
])

const output = path.join(fixtureDirectory, 'compatibility-store-v2')
assert.equal(output, path.resolve(fixtureDirectory, 'compatibility-store-v2'))
await rm(output, { recursive: true, force: true })

const base = Date.parse('2030-01-01T00:00:00.000Z')
let current = base
const timestamp = () => new Date(current).toISOString()
const now = () => {
  current += 1000
  return timestamp()
}
const at = second => new Date(base + second * 1000).toISOString()
const session = number => `session-example-${String(number).padStart(2, '0')}`
const delivery = (name, stage, instant = timestamp()) => ({
  requestId: `request-example-${name}`,
  stage,
  ...stage === 'recorded' ? {} : { sentAt: instant },
  ...stage === 'read' ? { readAt: instant } : {},
})
const content = (title, overrides = {}) => ({
  title,
  context: `${title}: invented context for Rin and Riley.`,
  options: [
    { text: 'Use the Atlas example.', draftReply: 'Rin will use the Atlas example.', irreversible: true },
    { text: 'Use the Billing example.' },
  ],
  recommendation: { option: 'A', reason: 'The Atlas example is deterministic and public-safe.' },
  ...overrides,
})
const comment = {
  author: 'Rin',
  date: at(2),
  url: 'https://example.com/atlas/comment/1',
  text: 'Riley prefers the invented Atlas example.',
}

const ctx = new Context()
try {
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root: output })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(decisionsDomain)
  const store = new DecisionStore(domain, { historyRetentionDays: 30, now })
  const raise = (number, title, extra = {}, overrides = {}) => store.raiseDecision(session(number), content(title, overrides), extra)
  const answerWithDelivery = (item, name, stage) => {
    const instant = now()
    return store.recordAnswer(item.id, {
      words: 'A', options: ['A'], givenIn: 'view', at: instant, delivery: delivery(name, stage, instant),
    })
  }
  const expectItems = expected => assert.equal(store.allReadableItems().length, expected)

  for (let number = 1; number <= 24; number++) await store.enable(session(number), number % 2 === 0 ? 'view' : 'skill')

  const revised = await raise(1, 'Atlas example storage choice', {
    waitingOn: 'Rin example', urgency: { tier: 'soon', reason: 'Rin is waiting for the example.' },
    origin: { thread: 'Atlas relay example', label: 'Q8' },
  }, { comment })
  await store.rewriteDecision(revised.id, { title: 'Atlas example revised storage choice' }, {
    waitingOn: 'Riley example', urgency: { tier: 'now', reason: 'The example decision is urgent.' },
    origin: { thread: 'Atlas relay example', label: 'Q9' },
  })
  await store.addFollowUp(revised.id, {
    question: 'Which invented workspace contains the example?', askedIn: 'view', delivery: delivery('atlas-pending', 'recorded'),
    origin: { thread: 'Billing relay example', label: 'Q4' },
  })
  await store.addFollowUp(revised.id, { question: 'Why use the Atlas example?', askedIn: 'page', answer: 'It is invented and stable.' })
  await store.addFollowUp(revised.id, { question: 'Who will check the example?', askedIn: 'chat', dispatchedTo: 'Riley example' })
  const answered = await raise(1, 'Atlas example carry-out choice')
  await answerWithDelivery(answered, 'atlas-first-answer', 'sent')
  await store.recordAnswer(answered.id, {
    words: 'B', options: ['B'], revision: 1, givenIn: 'view', correction: true, delivery: delivery('atlas-correction', 'read', now()),
  })
  await store.setConsequence(answered.id, 'done', 'Rin carried out the Atlas example answer.')
  const atlasFamily = await store.askQuestion(session(1), {
    question: 'Where is the Atlas example stored?', askedIn: 'view', answer: 'Under /workspaces/example/atlas.',
    about: 'Atlas example', origin: { thread: 'Billing relay example', label: 'Q2' }, delivery: delivery('atlas-question', 'read'),
  })
  await store.addFollowUp(atlasFamily.id, { question: 'Is the path invented?', askedIn: 'page' })
  await store.addFollowUp(atlasFamily.id, { question: 'Who owns the Atlas example?', askedIn: 'relay', dispatchedTo: 'Riley example' })
  await store.log(session(1), { entryKind: 'call', title: 'Atlas example call', text: 'Recorded the Atlas example call.' })
  await store.log(session(1), {
    entryKind: 'instruction', title: 'Atlas example instruction', text: 'Keep every value invented.',
    reason: 'Public-safe compatibility data.', replaces: 1,
  })
  expectItems(5)

  for (const [index, stage] of ['recorded', 'sent', 'read'].entries()) {
    const item = await raise(2, `Billing example ${stage} answer`)
    await answerWithDelivery(item, `billing-${stage}`, stage)
    assert.equal(item.number, index + 1)
  }
  const stopped = await raise(2, 'Billing example read cancellation')
  const stoppedAnswer = await answerWithDelivery(stopped, 'billing-stop-answer', 'read')
  const stoppedAt = now()
  await store.cancelAnswer(stopped.id, stoppedAnswer.answer.id, {
    at: stoppedAt, kind: 'stop', stoppedAt, delivery: delivery('billing-stop-order', 'read', stoppedAt),
  })
  const undone = await raise(2, 'Billing example unread cancellation')
  const undoneAnswer = await store.recordAnswer(undone.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await store.cancelAnswer(undone.id, undoneAnswer.answer.id, { at: now(), kind: 'undone' })
  const billingFamily = await store.askQuestion(session(2), {
    question: 'When was the Billing example sent?', askedIn: 'page', delivery: delivery('billing-question', 'sent'),
  })
  await store.addFollowUp(billingFamily.id, {
    question: 'When was the Billing example read?', askedIn: 'view', delivery: delivery('billing-follow-up', 'read'),
  })
  expectItems(11)

  const acting = await raise(3, 'Atlas example acting consequence')
  await store.recordAnswer(acting.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await store.setConsequence(acting.id, 'acting', 'Riley is carrying out the example.')
  const done = await raise(3, 'Atlas example done consequence')
  await store.recordAnswer(done.id, { words: 'B', options: ['B'], givenIn: 'chat' })
  await store.setConsequence(done.id, 'done', 'Riley carried out the example.')
  const tooLate = await raise(3, 'Atlas example late cancellation')
  const lateAnswer = await answerWithDelivery(tooLate, 'atlas-late-answer', 'read')
  await store.cancelAnswer(tooLate.id, lateAnswer.answer.id, {
    at: now(), kind: 'stop', delivery: delivery('atlas-late-stop', 'sent'),
  })
  await store.setConsequence(tooLate.id, 'done', 'The example action finished before cancellation.')
  const fullHistory = await raise(3, 'Atlas example full history')
  await store.rewriteDecision(fullHistory.id, { context: 'Rin revised this invented history.' }, {})
  await store.addFollowUp(fullHistory.id, { question: 'Is the first follow-up answered?', askedIn: 'page', answer: 'Yes, in the example.' })
  await store.addFollowUp(fullHistory.id, { question: 'Is the second follow-up pending?', askedIn: 'chat' })
  await answerWithDelivery(fullHistory, 'atlas-history-first', 'read')
  await store.reopenDecision(fullHistory.id, 'Rin reopened the example decision.')
  await store.recordAnswer(fullHistory.id, {
    words: 'B', options: ['B'], revision: 2, givenIn: 'relay', relayedFrom: 'Billing relay example',
  })
  const droppedEntryFamily = await store.askQuestion(session(3), { question: 'Which example entry was dropped?', askedIn: 'chat' })
  await store.addFollowUp(droppedEntryFamily.id, { question: 'Keep this dropped entry.', askedIn: 'chat' })
  await store.addFollowUp(droppedEntryFamily.id, { question: 'Restore this example entry.', askedIn: 'chat' })
  await store.drop(droppedEntryFamily.id, 'user', 1)
  await store.drop(droppedEntryFamily.id, 'user', 2)
  await store.restore(droppedEntryFamily.id, 'user', 2)
  expectItems(16)

  const trimmed = await raise(4, 'Atlas example trimmed history')
  for (const title of ['Second', 'Third', 'Fourth', 'Fifth']) {
    await store.rewriteDecision(trimmed.id, { title: `Atlas example ${title}` }, {})
  }
  await store.addFollowUp(trimmed.id, { question: 'Does this example retain trimmed history?', askedIn: 'chat' })
  await store.closeDecision(trimmed.id, 'moot', 'The invented choice is moot.')
  current += 31 * 86_400_000
  await store.setEntryDelivery(trimmed.id, 1, { requestId: 'atlas-trim-check', stage: 'read', readAt: now() })
  const handedOver = await raise(4, 'Billing example handed-over close')
  await store.closeDecision(handedOver.id, 'handed_over', 'Riley example owns the choice.')
  const withdrawn = await raise(4, 'Billing example withdrawn close')
  await store.closeDecision(withdrawn.id, 'withdrawn', 'Rin withdrew the example choice.')
  const superseded = await raise(4, 'Atlas example superseded choice')
  await raise(4, 'Atlas example replacement choice', { replaces: ['D4'] })
  const droppedOpen = await raise(4, 'Atlas example dropped-open choice')
  await store.drop(droppedOpen.id, 'thread')
  const droppedAnswered = await raise(4, 'Atlas example dropped-answered choice')
  await store.recordAnswer(droppedAnswered.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await store.drop(droppedAnswered.id, 'user')
  const droppedClosed = await raise(4, 'Atlas example dropped-closed choice')
  const closed = await store.closeDecision(droppedClosed.id, 'withdrawn', 'The example ended before the drop.')
  // Dropped-closed predates automatic archive; retain that legacy state in the version-2 fixture.
  await domain.table('archive').put(droppedClosed.id, { ...closed, state: 'dropped', droppedFrom: 'closed', archivedReason: 'dropped' })
  const droppedFamily = await store.askQuestion(session(4), { question: 'Can a question family be dropped?', askedIn: 'chat' })
  await store.drop(droppedFamily.id, 'user', undefined, { words: 'Drop this invented question.', at: now() })
  expectItems(25)

  const noticed = await raise(5, 'Billing example notice history')
  const noticedAnswer = await store.recordAnswer(noticed.id, { words: 'A', options: ['A'], givenIn: 'view' })
  await store.drop(noticed.id, 'user')
  await store.takeNotices(session(5))
  await store.restore(noticed.id, 'user')
  const noticedFamily = await store.askQuestion(session(5), { question: 'Which notices persist?', askedIn: 'view' })
  await store.drop(noticedFamily.id, 'user')
  await store.tell(session(5), { what: 'answered', labels: ['D1'], answerId: noticedAnswer.answer.id })
  await store.tell(session(5), { what: 'asked', labels: ['Q1'] })
  await store.tell(session(5), { what: 'retracted', labels: ['D1'], answerId: noticedAnswer.answer.id })
  await store.markQaSeen(session(5))
  await store.log(session(5), { entryKind: 'call', title: 'Billing example notice call', text: 'Recorded invented notices.' })
  expectItems(28)

  const urgency = ['now', 'soon', 'no_clock', 'low']
  for (let number = 6; number <= 23; number++) {
    const item = await raise(number, `Atlas example filler decision ${number}`, {
      waitingOn: number % 3 === 0 ? 'Riley example' : undefined,
      urgency: { tier: urgency[number % urgency.length], ...number % 2 === 0 ? { reason: 'Invented filler urgency.' } : {} },
      ...number % 4 === 0 ? { origin: { thread: 'Atlas relay example', label: `Q${number}` } } : {},
    })
    if (number % 4 === 0) await store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'chat' })
    if (number % 4 === 1) await store.closeDecision(item.id, 'moot', 'The filler example is complete.')
    if (number % 4 === 2) await store.drop(item.id, 'thread')
    const family = await store.askQuestion(session(number), {
      question: `What is Billing example question ${number}?`, askedIn: number % 2 === 0 ? 'page' : 'chat',
      ...number % 3 === 0 ? { answer: 'An invented answer.' } : number % 3 === 1 ? { dispatchedTo: 'Rin example' } : {},
    })
    assert.equal(family.kind, 'qa')
    await store.log(session(number), {
      entryKind: number % 2 === 0 ? 'instruction' : 'call',
      title: `Billing example log ${number}`, text: 'This log entry is entirely invented.',
      ...number % 2 === 0 ? { reason: 'Invented instruction history.' } : {},
    })
  }
  expectItems(82)

  const imported = await store.importThread({
    sessionId: session(24),
    letters: { decision: 'T', qa: 'P', log: 'L' },
    next: { decision: 3, qa: 2, log: 4 },
    decisions: [{
      number: 1, ...content('Atlas example imported decision'), raisedAt: at(10), comment,
      followUps: [
        { index: 1, question: 'Was this imported follow-up answered?', askedAt: at(11), answer: 'Yes, by Rin.' },
        { index: 2, question: 'Was this imported follow-up dispatched?', askedAt: at(12), dispatchedTo: 'Riley example' },
      ],
      waitingOn: 'Riley example', urgency: { tier: 'soon', reason: 'Imported example urgency.' },
      origin: { thread: 'Atlas legacy example', label: 'Q7' },
    }, { number: 2, ...content('Billing example imported decision'), followUps: [] }],
    questions: [{
      number: 1, about: 'Atlas imported example', origin: { thread: 'Atlas legacy example', label: 'D2' },
      entries: [
        { index: 0, question: 'Was this imported question answered?', askedAt: at(13), answer: 'Yes, by Riley.' },
        { index: 1, question: 'Where was this imported entry relayed?', askedAt: at(14), origin: { thread: 'Billing legacy example', label: 'Q3' } },
      ],
    }],
    legacy: {
      migratedAt: at(15), decisionsPath: '/workspaces/example/atlas/decisions.md',
      qaPath: '/workspaces/example/atlas/qa.md', logPath: '/workspaces/example/atlas/decision_log.md',
    },
  })
  assert.equal(imported.outcome, 'imported')
  expectItems(85)

  // A disabled imported thread is the fixture's workspace-archived case; ThreadRecord has no archived flag.
  const archived = await store.importThread({
    sessionId: 'session-example-workspace-archived', next: { decision: 5, qa: 3, log: 2 }, decisions: [], questions: [],
    legacy: {
      migratedAt: at(16), decisionsPath: '/workspaces/example/billing/decisions.md',
      qaPath: '/workspaces/example/billing/qa.md', logPath: '/workspaces/example/billing/decision_log.md',
    },
  })
  assert.equal(archived.outcome, 'imported')

  const threads = store.threads()
  const items = store.allReadableItems()
  const decisions = items.filter(item => item.kind === 'decision')
  const families = items.filter(item => item.kind === 'qa')
  const answers = decisions.flatMap(item => item.answers)
  const entries = [...decisions.flatMap(item => item.followUps), ...families.flatMap(item => item.entries)]
  const deliveries = [...answers.flatMap(answer => [answer.delivery, answer.cancel?.delivery]), ...entries.map(entry => entry.delivery)]
    .filter(delivery => delivery !== undefined)
  assert.equal(threads.length, 25)
  assert.equal(items.length, 85)
  assert.deepEqual(new Set(items.map(item => item.kind)), new Set(['decision', 'qa', 'log']))
  assert.deepEqual(new Set(decisions.map(item => item.state)), new Set(['open', 'answered', 'closed', 'dropped']))
  assert.ok(answers.some(answer => answer.delivery?.stage === 'read'))
  assert.ok(answers.some(answer => answer.delivery?.stage === 'read' && answer.cancel?.kind === 'stop'))
  assert.ok(answers.some(answer => answer.delivery === undefined && answer.cancel?.kind === 'undone'))
  assert.ok(decisions.some(item => item.consequence?.status === 'acting'))
  assert.ok(decisions.some(item => item.consequence?.status === 'done'))
  assert.ok(entries.some(entry => entry.index > 0 && entry.answer === undefined && entry.dispatchedTo === undefined && entry.dropped === undefined))
  assert.ok(entries.some(entry => entry.answer !== undefined) && entries.some(entry => entry.dispatchedTo !== undefined))
  assert.ok(families.some(item => item.state === 'dropped'))
  assert.ok(families.some(item => item.entries.some(entry => entry.answer !== undefined) && item.entries.some(entry => entry.dispatchedTo !== undefined)))
  assert.ok(decisions.some(item => item.answers.length > 1 && item.followUps.length > 1))
  assert.ok(entries.some(entry => entry.origin !== undefined) && answers.some(answer => answer.relayedFrom !== undefined))
  assert.deepEqual(new Set(deliveries.map(delivery => delivery.stage)), new Set(['recorded', 'sent', 'read']))
  assert.deepEqual(new Set(threads.flatMap(thread => thread.notices.map(notice => notice.what))),
    new Set(['dropped', 'restored', 'answered', 'asked', 'retracted']))
  assert.ok(threads.some(thread => thread.legacy?.decisionsPath && thread.legacy.qaPath && thread.legacy.logPath))
  assert.ok(decisions.some(item => item.revision > 1 && item.waitingOn !== undefined && item.urgency !== undefined && item.links.origin !== undefined))
  assert.ok(decisions.some(item => item.history.some(entry => entry.what === 'waiting_on')))
  assert.ok(decisions.some(item => item.history.some(entry => entry.what === 'history_trimmed')))
  assert.ok(decisions.some(item => item.links.supersedes !== undefined) && decisions.some(item => item.links.supersededBy !== undefined))
  assert.equal(store.thread('session-example-workspace-archived').enabled, false)
  assert.ok(store.thread('session-example-workspace-archived').legacy)
  assert.equal(store.allItems().length, 64)
  assert.equal(store.allArchived().length, 21)
  await store.migrate()
  await store.settled()
  await domain.close()

  for (const [table, expected] of [['threads', 25], ['items', 64], ['archive', 21]]) {
    const files = await readdir(path.join(output, 'decisions', table))
    assert.equal(files.length, expected)
    for (const file of files) {
      assert.ok(file.endsWith('.json'))
      const envelope = JSON.parse(await readFile(path.join(output, 'decisions', table, file), 'utf8'))
      assert.equal(envelope.version, 2)
    }
  }
  console.log(`[dsh-decisions] generated ${threads.length} threads and ${items.length} items in ${output}`)
} finally {
  await ctx.fiber.dispose()
}
