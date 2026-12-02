/** The committed public-safe store opens through the externally declared domain without migration or rewrites. */
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import { expect, it, onTestFinished } from 'vitest'
import { decisionsDomain } from '../../src/host/spec.ts'
import { DecisionStore } from '../../src/host/store.ts'
import { remoteResultSchemas } from '../../src/host/remote-results.ts'
import type { DecisionRecord, Delivery, QaFamilyRecord } from '../../src/host/types.ts'
import { START } from './store.fixture.ts'

const tables = ['threads', 'items'] as const
const fixture = fileURLToPath(new URL('../fixtures/compatibility-store/', import.meta.url))
const archivedSession = 'session-example-workspace-archived'

async function recordFiles(root: string, table: (typeof tables)[number]): Promise<string[]> {
  return (await readdir(path.join(root, 'decisions', table))).sort()
}

it('opens the committed 25-thread, 85-item compatibility fixture without rewriting it', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-compatibility-store-'))
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  const committed = new Map<string, Buffer>()
  for (const table of tables) {
    const names = await recordFiles(fixture, table)
    expect(names).toHaveLength(table === 'threads' ? 25 : 85)
    for (const name of names) committed.set(`${table}/${name}`, await readFile(path.join(fixture, 'decisions', table, name)))
  }
  await cp(fixture, root, { recursive: true })
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(decisionsDomain)
  expect(domain.name).toBe('decisions')
  expect(decisionsDomain.version).toBe(1)
  expect(decisionsDomain.layout).toBe('per-record')
  expect(domain.table('threads').size).toBe(25)
  expect(domain.table('items').size).toBe(85)
  const store = new DecisionStore(domain, { historyRetentionDays: 30, now: () => START })
  const threads = store.threads()
  const items = store.allItems()
  expect(threads).toHaveLength(25)
  expect(items).toHaveLength(85)
  for (const table of tables) {
    for (const [key, value] of domain.table(table).entries()) {
      const envelope = JSON.parse(await readFile(path.join(root, 'decisions', table, `${key}.json`), 'utf8'))
      if (table === 'items') expect(remoteResultSchemas.item.parse(value)).toEqual(value)
      expect(envelope.version).toBe(1)
      expect(value).toEqual(envelope.record)
    }
  }

  const decisions = items.filter((item): item is DecisionRecord => item.kind === 'decision')
  const families = items.filter((item): item is QaFamilyRecord => item.kind === 'qa')
  const answers = decisions.flatMap(item => item.answers)
  const entries = [...decisions.flatMap(item => item.followUps), ...families.flatMap(item => item.entries)]
  const deliveries = [...answers.flatMap(answer => [answer.delivery, answer.cancel?.delivery]), ...entries.map(entry => entry.delivery)]
    .filter((delivery): delivery is Delivery => delivery !== undefined)
  expect(new Set(items.map(item => item.kind))).toEqual(new Set(['decision', 'qa', 'log']))
  expect(new Set(decisions.map(item => item.state))).toEqual(new Set(['open', 'answered', 'closed', 'dropped']))
  expect(families.some(item => item.state === 'dropped')).toBe(true)
  expect(answers.some(answer => answer.delivery?.stage === 'read' && answer.cancel === undefined)).toBe(true)
  expect(decisions.some(item => item.consequence?.status === 'acting')).toBe(true)
  expect(decisions.some(item => item.consequence?.status === 'done')).toBe(true)
  expect(answers.some(answer => answer.delivery?.stage === 'read' && answer.cancel?.kind === 'stop')).toBe(true)
  expect(answers.some(answer => answer.delivery === undefined && answer.cancel?.kind === 'undone')).toBe(true)
  expect(decisions.some(item => item.answers.length > 1 && item.history.filter(entry => entry.what === 'answered').length > 1)).toBe(true)
  expect(decisions.some(item => item.followUps.length >= 3 && item.history.some(entry => entry.previous !== undefined))).toBe(true)
  expect(entries.some(entry => entry.index > 0 && entry.answer === undefined && entry.dispatchedTo === undefined && entry.dropped === undefined)).toBe(true)
  expect(entries.some(entry => entry.answer !== undefined)).toBe(true)
  expect(entries.some(entry => entry.dispatchedTo !== undefined)).toBe(true)
  expect(families.some(item => item.entries.some(entry => entry.answer !== undefined) && item.entries.some(entry => entry.dispatchedTo !== undefined))).toBe(true)
  expect(entries.some(entry => entry.origin !== undefined) && answers.some(answer => answer.relayedFrom !== undefined)).toBe(true)
  expect(new Set(deliveries.map(delivery => delivery.stage))).toEqual(new Set(['recorded', 'sent', 'read']))
  expect(new Set(threads.flatMap(thread => thread.notices.map(notice => notice.what)))).toEqual(
    new Set(['dropped', 'restored', 'answered', 'asked', 'retracted']),
  )
  expect(threads.some(thread => thread.legacy?.migratedAt !== undefined && thread.legacy.decisionsPath !== undefined
    && thread.legacy.qaPath !== undefined && thread.legacy.logPath !== undefined)).toBe(true)
  expect(decisions.some(item => item.revision > 1 && item.history.some(entry => entry.previous !== undefined))).toBe(true)
  expect(decisions.some(item => item.waitingOn !== undefined && item.urgency !== undefined && item.links.origin !== undefined)).toBe(true)
  expect(decisions.some(item => item.links.supersedes !== undefined) && decisions.some(item => item.links.supersededBy !== undefined)).toBe(true)
  expect(decisions.some(item => item.history.some(entry => entry.what === 'history_trimmed'))).toBe(true)
  expect(entries.some(entry => entry.dropped !== undefined)).toBe(true)
  const archived = threads.find(thread => thread.sessionId === archivedSession)
  // The schema has no workspace archived flag: this case is only a disabled imported thread.
  expect(archived).toMatchObject({ sessionId: archivedSession, enabled: false })
  expect(archived?.legacy).toBeDefined()
  expect(archived).not.toHaveProperty('archived')

  await store.settled()
  await domain.close()
  for (const table of tables) {
    const names = await recordFiles(root, table)
    expect(names).toEqual((await recordFiles(fixture, table)))
    for (const name of names) {
      expect(await readFile(path.join(root, 'decisions', table, name))).toEqual(committed.get(`${table}/${name}`))
    }
  }
})
