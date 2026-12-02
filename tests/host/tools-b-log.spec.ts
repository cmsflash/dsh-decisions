import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { fixture, NOW, T0 } from './tools-a.fixture.ts'

const sessionId = SessionId('root')

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return { ...f, root, log: (args: object) => f.run('log_call', args, root) }
}

it('logs a call and an instruction that replaces it', async () => {
  const f = await setup()
  expect(await f.log({
    kind: 'call', title: 'Rebased the branch', text: 'Rebased on main.', reason: 'The base moved.',
    at: '2026-11-28T21:14:00-08:00',
  })).toBe('S1 logged.')
  expect(await f.log({ kind: 'instruction', title: 'Keep the fork', text: 'Do not reset the fork.', replaces: 1 }))
    .toBe('S2 logged.')
  expect(f.store.items(sessionId)).toMatchObject([
    { kind: 'log', number: 1, entryKind: 'call', title: 'Rebased the branch', text: 'Rebased on main.', reason: 'The base moved.', at: T0 },
    { kind: 'log', number: 2, entryKind: 'instruction', title: 'Keep the fork', text: 'Do not reset the fork.', replaces: 1 },
  ])
})

it('refuses a replacement that names no logged entry', async () => {
  const f = await setup()
  await expect(f.log({ kind: 'call', title: 'Rebased', text: 'Rebased on main.', replaces: 9 })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'S9 does not exist in this thread. List items with read_decisions.',
  })
  expect(f.store.items(sessionId)).toEqual([])
})

it('refuses missing or blank title and text, and a bad time', async () => {
  const f = await setup()
  const valid = { kind: 'call', title: 'Rebased', text: 'Rebased on main.' }
  await expect(f.log({ kind: 'call', text: 'Rebased on main.' })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
  await expect(f.log({ ...valid, title: ' ' })).rejects.toThrow('log_call needs title')
  await expect(f.log({ kind: 'call', title: 'Rebased' })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
  await expect(f.log({ ...valid, text: ' ' })).rejects.toThrow('log_call needs text')
  await expect(f.log({ ...valid, at: 'last night' }))
    .rejects.toThrow('at must be an ISO 8601 time with an offset or Z, such as 2026-11-28T21:14:00-08:00. Nothing recorded.')
  expect(f.store.items(sessionId)).toEqual([])
})

it('appends a user drop notice once to a successful result', async () => {
  const f = await setup()
  const family = await f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.store.drop(family.id, 'user')
  expect(await f.log({ kind: 'call', title: 'Rebased', text: 'Rebased on main.' }))
    .toBe('S1 logged.\n\nSince your last call: the user dropped Q1 (Nov 28, 9:14 PM PST).')
  expect(await f.log({ kind: 'call', title: 'Tested', text: 'Ran the focused tests.' })).toBe('S2 logged.')
})
