/** Request validation changes structure, never the semantic refusal texts owned by delivery, history, export and import. */
import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { parseRemoteRequest } from '../../src/host/remote-parse.ts'
import { remoteRequestSchemas } from '../../src/host/remote-schemas.ts'

it('brands scalar ids and includes the exact field path in a structural error', () => {
  expect(parseRemoteRequest('decisions/thread', remoteRequestSchemas.thread, 'session-one')).toBe(SessionId('session-one'))
  expect(() => parseRemoteRequest('decisions/history', remoteRequestSchemas.history, { sessionId: 'session-one', limit: 'many' }))
    .toThrowError(expect.objectContaining({
      name: 'DecisionsError', code: 'DECISIONS_INVALID_CONTENT',
      message: 'Invalid decisions/history request: limit: Invalid input: expected number, received string',
    }))
})

it('leaves answer alternatives, empty questions, history limits, item-export omission and import semantics alone', () => {
  expect(remoteRequestSchemas.answer.parse({ itemId: 'opaque', revision: 0, option: 'A', text: ' B ', from: 'view' })).toMatchObject({ option: 'A', text: ' B ' })
  expect(remoteRequestSchemas.answer.parse({ itemId: 'opaque', revision: -1, from: 'view' })).not.toHaveProperty('option')
  expect(remoteRequestSchemas.ask.parse({ sessionId: 'session-one', text: ' ', from: 'page' })).toMatchObject({ text: ' ' })
  expect(remoteRequestSchemas.history.parse({ sessionId: 'session-one', limit: 0 })).toMatchObject({ limit: 0 })
  expect(remoteRequestSchemas.history.parse({ sessionId: 'session-one', limit: 500 })).toMatchObject({ limit: 500 })
  expect(remoteRequestSchemas.export.parse({ sessionId: 'session-one', what: 'item' })).not.toHaveProperty('itemId')
  expect(remoteRequestSchemas.import.parse({
    sessionId: 'session-one', next: { decision: 0, qa: -1, log: 0 }, decisions: [], questions: [], legacy: { migratedAt: 'not-a-time' },
    letters: { decision: 'not-a-letter' }, dryRun: true,
  })).toMatchObject({ next: { decision: 0, qa: -1, log: 0 }, letters: { decision: 'not-a-letter' } })
})

it('accepts a fully populated import without imposing the store\'s semantic rules at the wire boundary', () => {
  const parsed = remoteRequestSchemas.import.parse({
    sessionId: 'session-one', letters: { decision: 'T', qa: 'P', log: 'S' }, next: { decision: 5, qa: 3, log: 9 },
    decisions: [{
      number: 3, title: 'Ship on Friday', comment: { author: 'A reviewer', date: 'Nov 1', url: 'https://example.test/1', text: 'Risky.' },
      context: 'The build is green.', options: [
        { letter: 'A', text: 'Ship it.', draftReply: 'Shipped.', irreversible: true }, { letter: 'B', text: 'Wait.' },
      ],
      recommendation: { option: 'A', reason: 'Verified.' }, followUps: [{
        index: 1, question: 'Why Friday?', askedAt: '2026-11-20T05:00:00.000Z', answer: 'The freeze.',
        origin: { thread: 'Atlas rollout', label: 'Q10.1' },
      }],
      waitingOn: 'Operations', urgency: { tier: 'soon', reason: 'Launch window.' }, origin: { thread: 'Atlas rollout', label: 'Q10' },
      raisedAt: '2026-11-19T05:00:00.000Z',
    }],
    questions: [{
      number: 2, about: '#123', entries: [{ index: 0, question: 'What is ISTIO?', dispatchedTo: 'Operations' }], origin: { thread: 'Atlas rollout', label: 'Q9' },
    }],
    legacy: { migratedAt: '2026-11-29T09:02:54.000Z', decisionsPath: '/tmp/decisions.md', qaPath: '/tmp/qa.md', logPath: '/tmp/log.md' },
    dryRun: false,
  })
  expect(parsed).toMatchObject({ sessionId: 'session-one', decisions: [{ number: 3 }], questions: [{ number: 2 }] })
})

it('drops unknown top-level and nested fields but keeps wrong-type errors at the same path and code', () => {
  const parsed = remoteRequestSchemas.import.parse({
    sessionId: 'session-one', next: { decision: 2, qa: 1, log: 1, futureCounter: 9 },
    decisions: [{
      number: 1, title: 'Ship', context: 'Green', options: [{ letter: 'A', text: 'Go', futureOption: true }],
      recommendation: { option: 'A', reason: 'Checked', futureReason: true }, followUps: [], futureDecision: true,
    }],
    questions: [], legacy: { migratedAt: 'now' }, unexpected: true,
  })
  expect(parsed).not.toHaveProperty('unexpected')
  expect(parsed.decisions[0]).not.toHaveProperty('futureDecision')
  expect(parsed.decisions[0]?.options[0]).not.toHaveProperty('futureOption')
  expect(parsed.decisions[0]?.recommendation).not.toHaveProperty('futureReason')
  expect(parsed.next).not.toHaveProperty('futureCounter')
  expect(remoteRequestSchemas.item.parse('opaque')).toBe('opaque')
  expect(remoteRequestSchemas.item.parse({ id: 'opaque', withArchive: true })).toMatchObject({ id: 'opaque', withArchive: true })
  expect(remoteRequestSchemas.item.safeParse({ id: 'opaque', withArchive: false }).success).toBe(false)
  expect(remoteRequestSchemas.history.parse({ sessionId: 'session-one', withArchive: true })).toMatchObject({ withArchive: true })
  expect(remoteRequestSchemas.drop.parse({ itemId: 'opaque', withArchive: true })).toMatchObject({ withArchive: true })
  expect(remoteRequestSchemas.archived.parse({ sessionId: 'session-one', kind: 'decision', limit: 2, cursor: 'next' }))
    .toMatchObject({ sessionId: 'session-one', kind: 'decision', limit: 2, cursor: 'next' })
  expect(remoteRequestSchemas.archivedCount.parse({ kind: 'log' })).toEqual({ kind: 'log' })
  expect(() => parseRemoteRequest('decisions/history', remoteRequestSchemas.history, { sessionId: 'session-one', limit: 'many' }))
    .toThrowError(expect.objectContaining({
      name: 'DecisionsError', code: 'DECISIONS_INVALID_CONTENT',
      message: 'Invalid decisions/history request: limit: Invalid input: expected number, received string',
    }))
})

it('keeps the known fields of attached images and refuses one whose id is not a content address', () => {
  const image = { attachmentId: `sha256:${'a'.repeat(64)}`, mediaType: 'image/png', bytes: 10, width: 2, height: 3, name: 'red.png', future: true }
  const { future: _future, ...known } = image
  expect(remoteRequestSchemas.followUp.parse({ itemId: 'opaque', text: '', images: [image], from: 'view' })).toMatchObject({ images: [known] })
  expect(remoteRequestSchemas.answer.parse({ itemId: 'opaque', revision: 1, text: '', images: [image], from: 'view' }).images?.[0]).not.toHaveProperty('future')
  expect(() => parseRemoteRequest('decisions/followUp', remoteRequestSchemas.followUp, { itemId: 'opaque', text: '', images: [{ ...image, attachmentId: 'x' }], from: 'view' }))
    .toThrowError(expect.objectContaining({ code: 'DECISIONS_INVALID_CONTENT' }))
})
