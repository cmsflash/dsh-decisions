/** Paged history and the two legacy log tables. */
import { SessionId } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { exportMarkdown, historyView } from '../../src/host/export.ts'
import type { DecisionStore } from '../../src/host/store.ts'
import { openStore } from './store.fixture.ts'
import { content } from './store.fixture.ts'
import { LATER, T0 } from './tools-a.fixture.ts'

const sessionId = SessionId('session-one')
const timeZone = 'America/Los_Angeles'

async function seeded() {
  const fixture = await openStore({ start: T0 })
  const { store, clock } = fixture
  await store.enable(sessionId, 'view')
  const answered = await store.raiseDecision(sessionId, content({ title: 'Publish the reply' }), {})
  await store.recordAnswer(answered.id, { words: 'D1 A', options: ['A'], givenIn: 'chat', at: T0 })
  await store.setConsequence(answered.id, 'done', 'Posted as the selected reply.')
  clock.advance(60_000)
  const closed = await store.raiseDecision(sessionId, content({ title: 'Keep the old layout' }), {})
  await store.closeDecision(closed.id, 'moot', 'The layout changed upstream.')
  clock.advance(60_000)
  const dropped = await store.raiseDecision(sessionId, content({ title: 'Choose a scratch option' }), {})
  await store.drop(dropped.id, 'thread')
  await store.log(sessionId, { entryKind: 'call', title: 'Update the fixture', text: 'Use the sanitized record.', reason: 'Remove private text.', at: LATER })
  await store.log(sessionId, { entryKind: 'instruction', title: 'Leave the old log', text: 'Keep the old log as a file.', at: LATER })
  clock.advance(60_000)
  await store.raiseDecision(sessionId, content({ title: 'Still open' }), {})
  await store.askQuestion(sessionId, { question: 'Live question', askedIn: 'chat' })
  const droppedFamily = await store.askQuestion(sessionId, { question: 'Dropped question', askedIn: 'chat' })
  await store.drop(droppedFamily.id, 'user')
  return { ...fixture, answered, closed, dropped, droppedFamily }
}

function historicalIds(store: DecisionStore): string[] {
  return historyView(store, { sessionId }).items.map(item => `${item.kind}:${item.number}`)
}

it('includes settled decisions, dropped families and calls, but no open decision or live family', async () => {
  const { store } = await seeded()
  expect(historicalIds(store)).toEqual(['log:2', 'log:1', 'qa:2', 'decision:3', 'decision:2', 'decision:1'])
  expect(exportMarkdown(store, { sessionId, title: 'Synthetic Thread', what: 'log' }, timeZone)).toBe([
    '# Synthetic Thread: decision log',
    '## The user\'s decisions',
    [
      '| when (PST) | item | decision | consequence |',
      '|---|---|---|---|',
      '| Nov 28, 9:16 PM | D3. Choose a scratch option | dropped | dropped |',
      '| Nov 28, 9:15 PM | D2. Keep the old layout | The layout changed upstream. | The layout changed upstream. |',
      '| Nov 28, 9:14 PM | D1. Publish the reply: (A) Post the reply.; (B) Leave it. | D1 A | Posted as the selected reply. |',
    ].join('\n'),
    '## Calls made by this thread',
    [
      '| when (PST) | item | call | reason |',
      '|---|---|---|---|',
      '| Nov 28, 10:04 PM | S2. Leave the old log | Keep the old log as a file. |  |',
      '| Nov 28, 10:04 PM | S1. Update the fixture | Use the sanitized record. | Remove private text. |',
    ].join('\n'),
  ].join('\n\n') + '\n')
})

it('omits optional item sections and records a free-text answer without option decoration', async () => {
  const { store } = await openStore({ start: T0 })
  const raised = await store.raiseDecision(sessionId, {
    title: 'Minimal decision', context: 'Only the required sections.',
    options: [{ text: 'One way.' }, { text: 'Another way.' }], recommendation: { option: 'A', reason: 'It is enough.' },
  }, {})
  const item = exportMarkdown(store, { sessionId, what: 'item', itemId: raised.id }, timeZone)
  expect(item).not.toContain('**Comment.**')
  expect(item).not.toContain('**Draft reply.**')
  expect(item).not.toContain('**Follow-ups.**')
  await store.recordAnswer(raised.id, { words: 'Use custom wording', options: [], givenIn: 'chat', at: T0 })
  const log = exportMarkdown(store, { sessionId, what: 'log' }, timeZone)
  expect(log).toContain('D1. Minimal decision | Use custom wording | Answer recorded; no consequence reported. |')
  expect(log).not.toContain('(A) One way.')
})

it('escapes table separators and folds line breaks in log cells', async () => {
  const { store } = await seeded()
  await store.log(sessionId, { entryKind: 'call', title: 'A | B', text: 'First line\nSecond line', reason: 'One | two', at: LATER })
  const output = exportMarkdown(store, { sessionId, what: 'log' }, timeZone)
  expect(output).toContain('S3. A \\| B')
  expect(output).toContain('First line<br>Second line')
  expect(output).toContain('One \\| two')
  expect(exportMarkdown(store, { sessionId, what: 'item', itemId: store.items(sessionId).find(item => item.kind === 'log')!.id }, timeZone))
    .toBe('| Nov 28, 10:04 PM PST | S1. Update the fixture | Use the sanitized record. | Remove private text. |\n')
})

it('pages with an opaque cursor and clamps page sizes', async () => {
  const { store } = await seeded()
  const first = historyView(store, { sessionId, limit: 0 })
  expect(first.items).toHaveLength(1)
  expect(first.nextCursor).toMatch(/^[A-Za-z0-9_-]+$/u)
  const firstCursor = first.nextCursor
  if (firstCursor === undefined) throw new Error('the first history page must have a continuation')
  const second = historyView(store, { sessionId, limit: 2, cursor: firstCursor })
  expect(second.items.map(item => item.id)).not.toContain(first.items[0]!.id)
  expect(second.nextCursor).toBeDefined()
  const secondCursor = second.nextCursor
  if (secondCursor === undefined) throw new Error('the second history page must have a continuation')
  const last = historyView(store, { sessionId, limit: 50, cursor: secondCursor })
  expect(last.nextCursor).toBeUndefined()
  expect(last.items).toHaveLength(3)
  expect(historyView(store, { sessionId, cursor: secondCursor, limit: 2 }).items).toEqual(last.items.slice(0, 2))
  expect(historyView(store, { sessionId, cursor: Buffer.from(JSON.stringify({ offset: 999 })).toString('base64url') }).items).toEqual([])
})

it('caps a page at fifty and refuses cursors it did not issue', async () => {
  const { store } = await openStore({ start: T0 })
  for (let index = 0; index < 55; index++) {
    await store.log(sessionId, { entryKind: 'call', title: `Call ${index}`, text: 'Logged.', at: T0 })
  }
  expect(historyView(store, { sessionId, limit: 500 }).items).toHaveLength(50)
  expect(historyView(store, { sessionId }).items).toHaveLength(20)
  for (const cursor of ['not-a-cursor', Buffer.from('null').toString('base64url'), Buffer.from('{}').toString('base64url'),
    Buffer.from('{"offset":-1}').toString('base64url'), Buffer.from('{"offset":0.5}').toString('base64url')]) {
    expect(() => historyView(store, { sessionId, cursor })).toThrow('The history cursor is invalid. Omit it to start from the newest item.')
  }
})

it('names the configured zone in table heads and cells, and keeps owner names out of export text', async () => {
  const { store } = await openStore({ start: T0 })
  const summer = '2026-07-04T16:00:00.000Z'
  expect(exportMarkdown(store, { sessionId, what: 'log' }, timeZone, summer)).toBe([
    '# Decisions: decision log',
    '## The user\'s decisions',
    '| when (PDT) | item | decision | consequence |\n|---|---|---|---|',
    '## Calls made by this thread',
    '| when (PDT) | item | call | reason |\n|---|---|---|---|',
  ].join('\n\n') + '\n')
  await store.log(sessionId, { entryKind: 'call', title: 'Summer call', text: 'Done.', at: summer })
  await store.log(sessionId, { entryKind: 'call', title: 'Winter call', text: 'Done.', at: T0 })
  const pacific = exportMarkdown(store, { sessionId, what: 'log' }, timeZone, T0)
  expect(pacific).toContain('| when (PST) | item | call | reason |\n|---|---|---|---|\n| Nov 28, 9:14 PM | S2. Winter call | Done. |  |\n| Jul 4, 9:00 AM PDT | S1. Summer call | Done. |  |')
  const utc = exportMarkdown(store, { sessionId, what: 'log' }, 'UTC', T0)
  expect(utc).toContain('| when (UTC) | item | decision | consequence |')
  expect(utc).toContain('| when (UTC) | item | call | reason |\n|---|---|---|---|\n| Nov 29, 5:14 AM | S2. Winter call | Done. |  |\n| Jul 4, 4:00 PM | S1. Summer call | Done. |  |')
  expect(utc).not.toMatch(/OwnerExample/u)
})
