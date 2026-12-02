import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolExecution, ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { MockAdapter, textResponse, toolCallResponse } from '@dsh-checkout/agent-loop-test-adapter'
import { fixture, NOW, SKILL, TOOL_NAMES } from './tools-a.fixture.ts'

type Fixture = Awaited<ReturnType<typeof fixture>>
const signal = new AbortController().signal
const modelSelection = { provider: 'mock', model: 'mock' }
const raise = {
  title: 'Merge or wait', context: 'CI is green.', options: [{ text: 'Merge now.', irreversible: true }, { text: 'Wait for review.' }],
  recommendation: { option: 'b', reason: 'A review is cheap.' },
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function declared(f: Fixture, agent: Agent): Promise<string[]> {
  const names = new Set(f.ctx.tools.getAll(agent).map(tool => tool.name))
  return TOOL_NAMES.filter(name => names.has(name))
}

function say(agent: Agent, text: string): Promise<void> {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  return agent.whenIdle()
}

function skillResult(f: Fixture, patch: Partial<ToolExecution>, isError = false): void {
  const callId = ToolCallId('call-skill')
  const exec: ToolExecution = {
    callId, rootCallId: callId, name: 'skill', arguments: { name: SKILL }, signal, token: Symbol('skill') as ToolExecutionToken, ...patch,
  }
  f.ctx.emit('tools/result', exec, isError ? { content: [], isError: true, error: { message: 'no' } } : { content: [], isError: false, value: null })
}

function toolsOf(request: { tools?: readonly { name: string }[] }): string[] {
  return (request.tools ?? []).map(tool => tool.name).filter(name => TOOL_NAMES.includes(name))
}

it('declares the nine tools from the step after the skill loads, logs one addition message, and runs a call', async () => {
  const f = await fixture()
  const adapter = new MockAdapter([
    toolCallResponse('call-skill', 'skill', { name: SKILL }),
    toolCallResponse('call-raise', 'raise_decision', raise),
    toolCallResponse('call-read', 'read_decisions', {}),
    textResponse('D1 is waiting for you.'),
  ])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  const agent = await f.harness.create(SessionId('loop'), modelSelection)
  expect(await declared(f, agent)).toEqual([])
  await say(agent, 'Should I merge?')
  expect(adapter.requests.map(request => toolsOf(request).length)).toEqual([0, 9, 9, 9])
  expect(toolsOf(adapter.requests[1]!)).toEqual(TOOL_NAMES)
  const events = agent.session.snapshotEvents()
  const registry = events.flatMap(event => event.type === 'developer/message' && event.data.message.source.kind === 'tool-registry' ? [event.data.message.content] : [])
  expect(registry).toEqual([TOOL_NAMES.map(toolName => ({ type: 'tool-addition', toolName }))])
  const results = events.flatMap(event => event.type === 'tool/result' ? [[event.data.message.toolCallId, event.data.message.content]] : [])
  expect(Object.fromEntries(results)).toMatchObject({
    'call-raise': [{ type: 'text', text: 'D1 raised. 1 decision open in this thread.' }],
    'call-read': [{ type: 'text', text: 'Items 1 to 1 of 1.\nD1 | Merge or wait | open | the user\'s move | raised Nov 28, 9:14 PM PST (2h ago)' }],
  })
  await f.store.settled()
  expect(f.store.thread(agent.id)).toMatchObject({ enabled: true, enabledBy: 'skill' })
  const sizes = Object.fromEntries(adapter.requests[1]!.tools!.filter(tool => TOOL_NAMES.includes(tool.name))
    .map(tool => [tool.name, JSON.stringify(tool).length]))
  expect(sizes).toMatchInlineSnapshot(`
    {
      "answer_question": 833,
      "drop_items": 483,
      "log_call": 808,
      "raise_decision": 2229,
      "read_decisions": 805,
      "record_answer": 878,
      "record_question": 1385,
      "revise_decision": 1428,
      "update_decision": 940,
    }
  `)
})

it('enables a thread when the user types the skill as a command, and declares the tools on the next request', async () => {
  const f = await fixture()
  const adapter = new MockAdapter([textResponse('Loaded.'), textResponse('Nothing is open.')])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  const agent = await f.harness.create(SessionId('typed'), modelSelection)
  await say(agent, `/${SKILL}`)
  await f.store.settled()
  expect(f.store.thread(agent.id)).toMatchObject({ enabled: true, enabledBy: 'skill' })
  await say(agent, 'What is open?')
  expect(adapter.requests.map(request => toolsOf(request).length)).toEqual([0, 9])
})

it('declares the tools on the first request of a thread whose record is already enabled, with no addition message', async () => {
  const f = await fixture()
  const adapter = new MockAdapter([textResponse('Nothing is open.')])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  await f.store.enable(SessionId('reopened'), 'skill')
  const agent = await f.harness.create(SessionId('reopened'), modelSelection)
  await say(agent, 'What is open?')
  expect(toolsOf(adapter.requests[0]!)).toEqual(TOOL_NAMES)
  expect(agent.session.snapshotEvents().filter(event => event.type === 'developer/message')).toEqual([])
})

it('declares the nine tools to a live thread when a view enables its record', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: SessionId('viewed') })).agent
  expect(await declared(f, root)).toEqual([])
  await f.store.enable(root.id, 'view')
  expect(f.store.thread(root.id)).toMatchObject({ enabled: true, enabledBy: 'view' })
  expect(await declared(f, root)).toEqual(TOOL_NAMES)
})

it('ignores loads that are not a top-level thread\'s own successful load of the configured skill', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: SessionId('root') })).agent
  const child = (await f.ctx.agents.create({
    sessionId: SessionId('child'), meta: { origin: 'subagent', parentSession: root.id, delegationDepth: 1 },
  })).agent
  skillResult(f, {})
  skillResult(f, { agent: root, parent: Symbol('outer') as ToolExecutionToken })
  skillResult(f, { agent: root, name: 'read' })
  skillResult(f, { agent: root }, true)
  skillResult(f, { agent: root, arguments: { name: 'other-skill' } })
  skillResult(f, { agent: root, arguments: 'decisions-md' })
  skillResult(f, { agent: child })
  root.session.append('turn/start', { turn: 1 })
  root.session.append('user/message', createUserMessage({ content: [], source: { kind: 'user' } }), { surfaceOp: 'append' })
  root.session.append('user/message', createUserMessage({ content: [], source: { kind: 'skill-invocation', name: 'other-skill', form: 'instructions' } }), { surfaceOp: 'append' })
  child.session.append('user/message', createUserMessage({ content: [], source: { kind: 'skill-invocation', name: SKILL, form: 'instructions' } }), { surfaceOp: 'append' })
  await f.store.settled()
  expect(f.store.thread(root.id)).toBeUndefined()
  expect(f.store.thread(child.id)).toBeUndefined()
  expect(await declared(f, root)).toEqual([])
})

it('declares the tools at once, never to a subagent, and enables a thread once', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: SessionId('root') })).agent
  const child = (await f.ctx.agents.create({
    sessionId: SessionId('child'), meta: { origin: 'subagent', parentSession: root.id, delegationDepth: 1 },
  })).agent
  const enable = vi.spyOn(f.store, 'enable')
  skillResult(f, { agent: root })
  skillResult(f, { agent: root })
  expect(await declared(f, root)).toEqual(TOOL_NAMES)
  expect(await declared(f, child)).toEqual([])
  await vi.waitFor(() => { expect(f.store.thread(root.id)?.enabled).toBe(true) })
  skillResult(f, { agent: root })
  expect(enable).toHaveBeenCalledTimes(1)
  expect(await declared(f, root)).toEqual(TOOL_NAMES)
  await f.store.enable(child.id, 'view')
  expect(await declared(f, child)).toEqual([])
})

it('stops declaring the tools and warns when the thread record cannot be stored', async () => {
  const f = await fixture()
  const warn = vi.spyOn(f.ctx.logger, 'warn').mockImplementation(() => {})
  const root = (await f.ctx.agents.create({ sessionId: SessionId('root') })).agent
  const write = Promise.withResolvers<never>()
  vi.spyOn(f.store, 'enable').mockReturnValueOnce(write.promise)
  skillResult(f, { agent: root })
  expect(await declared(f, root)).toEqual(TOOL_NAMES)
  write.reject(new Error('disk full'))
  await vi.waitFor(() => { expect(warn).toHaveBeenCalledWith('decisions: could not declare the tools to thread root: Error: disk full') })
  expect(await declared(f, root)).toEqual([])
})

it('removes the tools and both listeners when the registering plugin is disposed', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: SessionId('root') })).agent
  expect(f.ctx.tools.getAll().map(tool => tool.name).filter(name => TOOL_NAMES.includes(name)).sort()).toEqual(TOOL_NAMES)
  await f.plugin.dispose()
  expect(f.ctx.tools.getAll().map(tool => tool.name).filter(name => TOOL_NAMES.includes(name))).toEqual([])
  skillResult(f, { agent: root })
  root.session.append('user/message', createUserMessage({ content: [], source: { kind: 'skill-invocation', name: SKILL, form: 'instructions' } }), { surfaceOp: 'append' })
  await f.store.settled()
  expect(f.store.thread(root.id)).toBeUndefined()
})
