/** The service boots on real storage, registers its nine tools for its own lifetime, and exposes every Remote method. */
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { brandString } from '@deepseek-ai/dsh-brand'
import { expect, it, onTestFinished, vi } from 'vitest'
import { MemoryMediaPool, MemoryStorageBackend } from '@dsh-checkout/storage-domain-test-memory'
import Decisions, { DecisionsError, type Config, type DecisionAnswerId, type DecisionItemId, type ItemRecord } from '../../src/host/index.ts'

const TOOLS = [
  'answer_question', 'drop_items', 'log_call', 'raise_decision', 'read_decisions', 'record_answer', 'record_question', 'revise_decision',
  'update_decision',
]
const sessionId = SessionId('session-one')
const itemId = brandString<DecisionItemId>(`dui_${'0'.repeat(32)}`)

async function boot(config?: Partial<Config>) {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(Storage)
  const backend = new MemoryStorageBackend(new MemoryMediaPool())
  ctx.effect(() => ctx.storage.backend.register('fixture', backend))
  const facility = new DomainFacility(ctx, { backend: 'fixture' })
  ctx.effect(() => {
    const unmount = ctx.storage.mount('domain', facility)
    ctx.provide('storageDomain', facility)
    return async () => { await facility.closeAll(); unmount() }
  })
  ctx.provide('workspaceRegistry', {} as never)
  ctx.provide('sessionQuery', {
    observeSession: () => Promise.resolve({ [Symbol.dispose]: () => {} }),
    readTitleSnapshots: () => Promise.resolve([]),
  } as never)
  const fiber = await ctx.plugin(Decisions, Decisions.Config.parse(config))
  const names = () => ctx.tools.getAll().map(tool => tool.name).filter(name => TOOLS.includes(name)).sort()
  return { ctx, fiber, facility, names }
}

it('opens the decisions domain, registers nine tools, and removes both when the plugin is disposed', async () => {
  const { ctx, fiber, facility, names } = await boot()
  expect(facility.get('decisions')).toBeDefined()
  expect(names()).toEqual(TOOLS)
  await fiber.dispose()
  expect(names()).toEqual([])
  expect(ctx.get('decisions')).toBeUndefined()
  expect(facility.get('decisions')).toBeUndefined()
  const again = await ctx.plugin(Decisions)
  expect(names()).toEqual(TOOLS)
  await again.dispose()
})

it('declares each tool with its name and parameters, keeps owner names out of model-visible text, and refuses non-thread calls', async () => {
  const { ctx } = await boot({ timeZone: 'America/Los_Angeles' })
  const tools = ctx.tools.getAll().filter(tool => TOOLS.includes(tool.name))
  expect(Object.fromEntries(tools.map(tool => [tool.name, Object.keys((tool.parameters as { properties: object }).properties)]))).toEqual({
    raise_decision: ['title', 'context', 'options', 'recommendation', 'comment', 'waiting_on', 'urgency', 'replaces', 'origin'],
    revise_decision: ['id', 'title', 'context', 'options', 'recommendation', 'comment', 'waiting_on', 'urgency', 'origin'],
    record_answer: ['id', 'words', 'options', 'at', 'relayed_from'],
    update_decision: ['id', 'action', 'consequence', 'reason'],
    answer_question: ['id', 'answer', 'dispatched_to'],
    record_question: ['words', 'asked_at', 'under', 'answer', 'dispatched_to', 'about', 'origin'],
    drop_items: ['ids', 'words', 'at'],
    log_call: ['kind', 'title', 'text', 'reason', 'at', 'replaces'],
    read_decisions: ['id', 'state', 'kind', 'scope', 'limit', 'cursor'],
  })
  expect(Object.fromEntries(tools.map(tool => [tool.name, (tool.parameters as { required?: string[] }).required ?? []]))).toEqual({
    raise_decision: ['title', 'context', 'options', 'recommendation'], revise_decision: ['id'], record_answer: ['id', 'words'],
    update_decision: ['id', 'action', 'consequence'], answer_question: ['id'], record_question: ['words', 'asked_at'],
    drop_items: ['ids', 'words'], log_call: ['kind', 'title', 'text'], read_decisions: [],
  })
  const valid: Record<string, object> = {
    raise_decision: { title: 'T', context: 'C', options: [{ text: 'x' }, { text: 'y' }], recommendation: { option: 'A', reason: 'r' } },
    revise_decision: { id: 'D1' }, record_answer: { id: 'D1', words: 'A' }, update_decision: { id: 'D1', action: 'done', consequence: 'Posted.' },
    answer_question: { id: 'Q1', answer: 'Yes.' }, record_question: { words: 'Why?', asked_at: '2026-11-28T21:14:00-08:00' },
    drop_items: { ids: ['Q3'], words: 'drop Q3' }, log_call: { kind: 'call', title: 'Rebased', text: 'Rebased on main.' }, read_decisions: {},
  }
  for (const tool of tools) {
    expect(tool.description).not.toMatch(/OwnerExample/u)
    expect(tool.output.render({}, { text: 'D12 raised.' })).toEqual([{ type: 'text', text: 'D12 raised.' }])
    await expect(tool.execute(valid[tool.name]!, {} as never)).rejects.toThrow(`Call ${tool.name} directly, not from code.`)
  }
})

it('includes the nine tools in the unscoped registry, and declares none to a scope that is not an enabled top-level thread', async () => {
  const { ctx } = await boot()
  expect(ctx.tools.getAll().map(tool => tool.name).filter(name => TOOLS.includes(name)).sort()).toEqual(TOOLS)
  expect(ctx.tools.getAll({ id: sessionId })).toEqual([])
})

it('exposes history and export, and the Remote methods of later slices', async () => {
  const { ctx } = await boot()
  const service = ctx.decisions
  await expect(service.history({ sessionId })).resolves.toEqual({ items: [] })
  await expect(service.exportMarkdown({ sessionId, what: 'decisions' })).resolves.toEqual({ markdown: '# Decisions: open decisions\n\nNone.\n' })
  await expect(service.answer({ itemId, revision: 1, option: 'A', from: 'view' })).rejects.toThrow('Session activation is not ready.')
  await expect(service.cancelAnswer({ itemId, answerId: brandString<DecisionAnswerId>(`dua_${'0'.repeat(32)}`) })).rejects.toThrow('Session activation is not ready.')
  await expect(service.followUp({ itemId, text: 'Why?', from: 'page' })).rejects.toThrow('Session activation is not ready.')
  await expect(service.ask({ sessionId, text: 'What is ISTIO?', from: 'view' })).rejects.toThrow('Session activation is not ready.')
  expect(await service.importThread({
    sessionId, next: { decision: 1, qa: 1, log: 1 }, decisions: [], questions: [], legacy: { migratedAt: '2026-11-29T09:02:54.000Z' },
  })).toEqual({ outcome: 'imported', labels: [], problems: [] })
})

it('reads, drops and restores through the store, and refuses an item id the store does not hold', async () => {
  const { ctx } = await boot()
  const service = ctx.decisions
  const record = { kind: 'log', id: itemId } as ItemRecord
  const item = vi.spyOn(service.store, 'item').mockReturnValue(undefined)
  expect(await service.item(itemId)).toBeNull()
  await expect(service.drop({ itemId })).rejects.toMatchObject({ code: 'gateway/bad-request', message: `No item has the id ${itemId}.` })
  await expect(service.restore({ itemId, entryIndex: 1 })).rejects.toMatchObject({ code: 'gateway/bad-request' })
  item.mockReturnValue(record)
  expect(await service.item(itemId)).toBe(record)
  const drop = vi.spyOn(service.store, 'drop').mockResolvedValue(record)
  const restore = vi.spyOn(service.store, 'restore').mockResolvedValue(record)
  expect(await service.drop({ itemId })).toBe(record)
  expect(await service.restore({ itemId, entryIndex: 1 })).toBe(record)
  expect(drop).toHaveBeenCalledWith(itemId, 'user', undefined)
  expect(restore).toHaveBeenCalledWith(itemId, 'user', 1)
  const enable = vi.spyOn(service.store, 'enable').mockResolvedValue({} as never)
  const seen = vi.spyOn(service.store, 'markQaSeen').mockResolvedValue()
  await service.enable(sessionId)
  await service.markSeen(sessionId)
  expect(enable).toHaveBeenCalledWith(sessionId, 'view')
  expect(seen).toHaveBeenCalledWith(sessionId)
})

it('carries a refusal as a sentence with a code the caller routes on', () => {
  const error = new DecisionsError('D12 is not open.', 'DECISIONS_NOT_OPEN')
  expect(error).toMatchObject({ name: 'DecisionsError', code: 'DECISIONS_NOT_OPEN', message: 'D12 is not open.' })
})
