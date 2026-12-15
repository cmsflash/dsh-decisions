import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAssistantMessage, createToolResultMessage, createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ScopeKey } from '@deepseek-ai/dsh-scope'
import type { ToolExecution, ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { MockAdapter, textResponse, toolCallResponse } from '@dsh-checkout/agent-loop-test-adapter'
import { isHumanFacingThread } from '../../src/host/tools/shared.ts'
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

function skillInjectionsOf(agent: Agent, name = SKILL): string[] {
  return agent.session.snapshotEvents().flatMap(event =>
    event.type === 'user/message' && event.data.source.kind === 'skill-invocation'
      && 'name' in event.data.source && event.data.source.name === name
      ? event.data.content.flatMap(block => block.type === 'text' ? [block.text] : [])
      : [],
  )
}

function attachWorkspaces(
  f: Fixture,
  initial: { parents?: Record<SessionId, SessionId>; detached?: SessionId[] } = {},
): { parents: Record<SessionId, SessionId>; detached: SessionId[] } {
  const state = { parents: { ...initial.parents }, detached: [...initial.detached ?? []] }
  f.ctx.provide('workspaceRegistry', {
    get sessionParents() { return state.parents },
    get detachedSessionIds() { return state.detached },
  } as never)
  return state
}

it('auto-loads decisions-md and declares all ten tools on step 1 for top-level threads, with no duplicate on later turns', async () => {
  const f = await fixture()
  attachWorkspaces(f)
  const adapter = new MockAdapter([
    toolCallResponse('call-raise', 'raise_decision', raise),
    toolCallResponse('call-read', 'read_decisions', {}),
    textResponse('D1 is waiting for you.'),
    textResponse('Still waiting.'),
  ])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  const agent = await f.harness.create(SessionId('loop'), modelSelection)
  expect(await declared(f, agent)).toEqual(TOOL_NAMES)
  await say(agent, 'Should I merge?')
  await say(agent, 'Any update?')
  expect(adapter.requests.map(request => toolsOf(request).length)).toEqual([10, 10, 10, 10])
  expect(toolsOf(adapter.requests[0]!)).toEqual(TOOL_NAMES)
  expect(skillInjectionsOf(agent)).toHaveLength(1)
  expect(skillInjectionsOf(agent)[0]).toContain(`Keep items with the tools of ${SKILL}.`)
  const events = agent.session.snapshotEvents()
  expect(events.filter(event => event.type === 'developer/message')).toEqual([])
  const results = events.flatMap(event => event.type === 'tool/result' ? [[event.data.message.toolCallId, event.data.message.content]] : [])
  expect(Object.fromEntries(results)).toMatchObject({
    'call-raise': [{ type: 'text', text: 'D1 raised. 1 decision open in this thread.' }],
    'call-read': [{ type: 'text', text: 'Items 1 to 1 of 1.\nD1 | Merge or wait | open | the user\'s move | raised Nov 28, 9:14 PM PST (2h ago)' }],
  })
  await f.store.settled()
  expect(f.store.thread(agent.id)).toMatchObject({ enabled: true, enabledBy: 'skill' })
  const sizes = Object.fromEntries(adapter.requests[0]!.tools!.filter(tool => TOOL_NAMES.includes(tool.name))
    .map(tool => [tool.name, JSON.stringify(tool).length]))
  expect(sizes).toMatchInlineSnapshot(`
    {
      "answer_question": 1126,
      "drop_items": 483,
      "log_call": 808,
      "raise_decision": 2229,
      "read_decisions": 805,
      "record_answer": 878,
      "record_question": 1925,
      "restore_question": 387,
      "revise_decision": 1428,
      "update_decision": 940,
    }
  `)
})

it('auto-loads decisions-md for detached Reports, and keeps attached Reports opt-in until loaded, enabled, or detached', async () => {
  const f = await fixture()
  const managerId = SessionId('manager')
  const detachedId = SessionId('detached-report')
  const attachedId = SessionId('attached-report')
  const workspaces = attachWorkspaces(f, {
    parents: { [detachedId]: managerId, [attachedId]: managerId },
    detached: [detachedId],
  })
  const adapter = new MockAdapter([
    textResponse('Detached ready.'),
    textResponse('Attached turn 1.'),
    toolCallResponse('call-skill', 'skill', { name: SKILL }),
    textResponse('Attached opted in.'),
    textResponse('Attached after opt-in.'),
    textResponse('Promoted ready.'),
  ])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  const detached = await f.harness.create(detachedId, modelSelection)
  const attached = await f.harness.create(attachedId, modelSelection)
  expect(await declared(f, detached)).toEqual(TOOL_NAMES)
  expect(await declared(f, attached)).toEqual([])
  expect(f.ctx.tools.get('raise_decision', attached)).toBeUndefined()
  expect(f.ctx.tools.get('raise_decision', detached)?.name).toBe('raise_decision')
  expect(f.ctx.tools.get('raise_decision', {} as ScopeKey)).toBeUndefined()

  await say(detached, 'Work directly with me.')
  expect(toolsOf(adapter.requests[0]!)).toEqual(TOOL_NAMES)
  expect(skillInjectionsOf(detached)).toHaveLength(1)

  await say(attached, 'Report to your manager.')
  expect(toolsOf(adapter.requests[1]!)).toEqual([])
  expect(skillInjectionsOf(attached)).toEqual([])

  await say(attached, 'Load decisions-md manually.')
  expect(toolsOf(adapter.requests[2]!)).toEqual([])
  expect(toolsOf(adapter.requests[3]!)).toEqual(TOOL_NAMES)
  const registry = attached.session.snapshotEvents()
    .flatMap(event => event.type === 'developer/message' && event.data.message.source.kind === 'tool-registry' ? [event.data.message.content] : [])
  expect(registry).toEqual([TOOL_NAMES.map(toolName => ({ type: 'tool-addition', toolName }))])
  await f.store.settled()
  await say(attached, 'One more turn.')
  expect(skillInjectionsOf(attached)).toEqual([])

  const promotedId = SessionId('promoted-report')
  workspaces.parents[promotedId] = managerId
  const promoted = await f.harness.create(promotedId, modelSelection)
  expect(await declared(f, promoted)).toEqual([])
  workspaces.detached.push(promotedId)
  expect(await declared(f, promoted)).toEqual(TOOL_NAMES)
  await say(promoted, 'You are detached now.')
  expect(skillInjectionsOf(promoted)).toHaveLength(1)
})

it('avoids duplicate injection when the user types /decisions-md directly, in either listener order', async () => {
  const f = await fixture()
  const adapter = new MockAdapter([textResponse('Loaded.'), textResponse('Second turn.')])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  const agent = await f.harness.create(SessionId('typed'), modelSelection)
  await say(agent, `/${SKILL}`)
  await f.store.settled()
  expect(f.store.thread(agent.id)).toMatchObject({ enabled: true, enabledBy: 'skill' })
  expect(skillInjectionsOf(agent)).toHaveLength(1)
  await say(agent, 'What is open?')
  expect(adapter.requests.map(request => toolsOf(request).length)).toEqual([10, 10])
  expect(skillInjectionsOf(agent)).toHaveLength(1)

  const agent2 = await f.harness.create(SessionId('typed-order'), modelSelection)
  const rawUser = createUserMessage({
    content: [{ type: 'file', attachment: {} as never }, { type: 'text', text: `/other-skill /${SKILL}` }],
    source: { kind: 'user' },
  })
  const systemMsg = createUserMessage({ content: [{ type: 'text', text: 'ctx' }], source: { kind: 'working-directory' } })
  const preStep = await f.ctx.waterfall('agent/pre-step', {
    agent: agent2, messages: [systemMsg, rawUser], turn: 1, step: 1, signal, modelSelection,
  }, () => Promise.resolve({ kind: 'enter' as const, messages: [systemMsg, rawUser] }))
  expect(preStep.kind === 'enter'
    && preStep.messages.filter(m => m.source.kind === 'skill-invocation' && 'name' in m.source && m.source.name === SKILL)).toHaveLength(1)

  const f2 = await fixture({ withoutSkillTool: true })
  const agent3 = await f2.harness.create(SessionId('typed-no-tool'), modelSelection)
  const direct = await f2.ctx.waterfall('agent/pre-step', {
    agent: agent3, messages: [systemMsg, rawUser], turn: 1, step: 1, signal, modelSelection,
  }, () => Promise.resolve({ kind: 'enter' as const, messages: [systemMsg, rawUser] }))
  expect(direct.kind === 'enter' && direct.messages).toHaveLength(2)

  const alreadyInvoked = createUserMessage({
    content: [{ type: 'text', text: '<skill_content>' }],
    source: { kind: 'skill-invocation', name: SKILL, form: 'instructions' },
  })
  const innerFirst = await f2.ctx.waterfall('agent/pre-step', {
    agent: agent3, messages: [alreadyInvoked], turn: 1, step: 1, signal, modelSelection,
  }, () => Promise.resolve({ kind: 'enter' as const, messages: [alreadyInvoked] }))
  expect(innerFirst.kind === 'enter' && innerFirst.messages).toHaveLength(1)
})

it('declares tools and auto-loads the skill for a view-enabled attached Report, and handles missing skills or rejected pre-step', async () => {
  const f = await fixture()
  const managerId = SessionId('manager')
  const reportId = SessionId('viewed')
  attachWorkspaces(f, { parents: { [reportId]: managerId } })
  const adapter = new MockAdapter([textResponse('Enabled from view.'), textResponse('Second turn.')])
  f.ctx.llm.registerAdapter(['mock'], adapter)
  const root = await f.harness.create(reportId, modelSelection)
  expect(await declared(f, root)).toEqual([])
  await f.store.enable(root.id, 'view')
  expect(f.store.thread(root.id)).toMatchObject({ enabled: true, enabledBy: 'view' })
  expect(await declared(f, root)).toEqual(TOOL_NAMES)
  await say(root, 'Check decisions.')
  expect(toolsOf(adapter.requests[0]!)).toEqual(TOOL_NAMES)
  expect(skillInjectionsOf(root)).toHaveLength(1)

  const child = (await f.ctx.agents.create({
    sessionId: SessionId('sub'), meta: { origin: 'subagent', parentSession: root.id, delegationDepth: 1 },
  })).agent
  const rejected = await f.ctx.waterfall('agent/pre-step', {
    agent: root, messages: [], turn: 1, step: 1, signal, modelSelection,
  }, () => Promise.resolve({ kind: 'reject' as const, reason: 'blocked' }))
  expect(rejected).toEqual({ kind: 'reject', reason: 'blocked' })
  const subEnter = await f.ctx.waterfall('agent/pre-step', {
    agent: child, messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })],
    turn: 1, step: 1, signal, modelSelection,
  }, () => Promise.resolve({ kind: 'enter' as const, messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } })] }))
  expect(subEnter.kind === 'enter' && subEnter.messages.filter(m => m.source.kind === 'skill-invocation')).toEqual([])

  const missingSkill = await fixture({ skillName: 'missing-skill' })
  const missingAgent = await missingSkill.harness.create(SessionId('no-skill'), modelSelection)
  missingSkill.ctx.llm.registerAdapter(['mock'], new MockAdapter([textResponse('ok')]))
  await say(missingAgent, 'Hello')
  expect(skillInjectionsOf(missingAgent, 'missing-skill')).toEqual([])

  const noSkills = await fixture({ withoutSkills: true })
  const noSkillsAgent = await noSkills.harness.create(SessionId('no-skills-svc'), modelSelection)
  noSkills.ctx.llm.registerAdapter(['mock'], new MockAdapter([textResponse('ok')]))
  await say(noSkillsAgent, 'Hello')
  expect(skillInjectionsOf(noSkillsAgent)).toEqual([])

  const retryFixture = await fixture()
  const retryAdapter = new MockAdapter([textResponse('ok')])
  retryFixture.ctx.llm.registerAdapter(['mock'], retryAdapter)
  const retryAgent = await retryFixture.harness.create(SessionId('retry-skill'), modelSelection)
  retryAgent.session.append('turn/start', { turn: 1 })
  retryAgent.session.append('assistant/message', {
    turn: 1, step: 1, stream: [],
    message: createAssistantMessage({
      content: [
        { type: 'text', text: 'trying' },
        { type: 'tool-call', id: ToolCallId('c-other'), name: 'read', arguments: '{"file_path":"a"}' },
        { type: 'tool-call', id: ToolCallId('c-bad-json'), name: 'skill', arguments: '{not json' },
        { type: 'tool-call', id: ToolCallId('c-bad-args'), name: 'skill', arguments: '{}' },
        { type: 'tool-call', id: ToolCallId('c-wrong-skill'), name: 'skill', arguments: '{"name":"other-skill"}' },
        { type: 'tool-call', id: ToolCallId('c-fail'), name: 'skill', arguments: JSON.stringify({ name: SKILL }) },
      ],
      source: { provider: 'mock', model: 'mock' },
    }),
  }, { surfaceOp: 'append' })
  retryAgent.session.append('tool/result', {
    turn: 1, step: 1,
    message: createToolResultMessage({ callId: ToolCallId('c-other'), isError: false, content: [{ type: 'text', text: 'ok' }] }),
  }, { surfaceOp: 'append' })
  retryAgent.session.append('tool/result', {
    turn: 1, step: 1,
    message: createToolResultMessage({ callId: ToolCallId('c-fail'), isError: true, content: [{ type: 'text', text: 'err' }] }),
  }, { surfaceOp: 'append' })
  await say(retryAgent, 'Try again')
  expect(skillInjectionsOf(retryAgent)).toHaveLength(1)
})

it('ignores loads that are not a top-level thread\'s own successful load of the configured skill', async () => {
  const f = await fixture()
  const managerId = SessionId('manager')
  const rootId = SessionId('root')
  attachWorkspaces(f, { parents: { [rootId]: managerId } })
  const root = (await f.ctx.agents.create({ sessionId: rootId })).agent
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

it('treats a Workspace registry without detachedSessionIds as keeping nested Reports attached', async () => {
  const f = await fixture()
  const childId = SessionId('nested-no-detached')
  f.ctx.provide('workspaceRegistry', { sessionParents: { [childId]: SessionId('manager') } } as never)
  expect(isHumanFacingThread(f.ctx, childId)).toBe(false)
})

it('declares the tools at once, never to a subagent, and enables a thread once', async () => {
  const f = await fixture()
  const rootId = SessionId('root')
  attachWorkspaces(f, { parents: { [rootId]: SessionId('manager') } })
  const root = (await f.ctx.agents.create({ sessionId: rootId })).agent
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
  const rootId = SessionId('root')
  attachWorkspaces(f, { parents: { [rootId]: SessionId('manager') } })
  const warn = vi.spyOn(f.ctx.logger, 'warn').mockImplementation(() => {})
  const root = (await f.ctx.agents.create({ sessionId: rootId })).agent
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
