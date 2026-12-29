/** Version-1 migration, current-store compatibility and recovery on the committed public-safe stores. */
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import { expect, it, onTestFinished } from 'vitest'
import { archivedCopy, archiveReasonOf } from '../../src/host/archive.ts'
import { decisionsDomain } from '../../src/host/spec.ts'
import { DecisionStore } from '../../src/host/store.ts'
import { remoteResultSchemas } from '../../src/host/remote-results.ts'
import type { DecisionRecord, Delivery, ItemRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { START } from './store.fixture.ts'

const tables = ['threads', 'items', 'archive'] as const
const fixture = fileURLToPath(new URL('../fixtures/compatibility-store/', import.meta.url))
const fixtureV2 = fileURLToPath(new URL('../fixtures/compatibility-store-v2/', import.meta.url))
const archivedSession = 'session-example-workspace-archived'

async function recordFiles(root: string, table: (typeof tables)[number]): Promise<string[]> {
  try {
    return (await readdir(path.join(root, 'decisions', table))).sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return []
  }
}

async function snapshot(root: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>()
  for (const table of tables) {
    for (const name of await recordFiles(root, table)) files.set(`${table}/${name}`, await readFile(path.join(root, 'decisions', table, name)))
  }
  try {
    files.set('global.json', await readFile(path.join(root, 'decisions', 'global.json')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return files
}

async function copied(source: string): Promise<{ root: string; live: Set<Context> }> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-compatibility-store-'))
  const live = new Set<Context>()
  onTestFinished(async () => {
    for (const ctx of live) await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  await cp(source, root, { recursive: true })
  return { root, live }
}

async function open(root: string, live: Set<Context>, migrate = true) {
  const ctx = new Context()
  live.add(ctx)
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(decisionsDomain)
  const store = new DecisionStore(domain, { historyRetentionDays: 30, now: () => START })
  if (migrate) await store.migrate()
  return { ctx, domain, store }
}

async function close(boot: { ctx: Context; domain: { close(): Promise<void> }; store: DecisionStore }, live: Set<Context>): Promise<void> {
  await boot.store.settled()
  await boot.domain.close()
  live.delete(boot.ctx)
  await boot.ctx.fiber.dispose()
}

function expectRichStore(store: DecisionStore): void {
  const threads = store.threads()
  const items = store.allReadableItems()
  expect(threads).toHaveLength(25)
  expect(items).toHaveLength(85)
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
  const archivedThread = threads.find(thread => thread.sessionId === archivedSession)
  expect(archivedThread).toMatchObject({ sessionId: archivedSession, enabled: false })
  expect(archivedThread?.legacy).toBeDefined()
  expect(archivedThread).not.toHaveProperty('archived')
  for (const item of items) expect(remoteResultSchemas.item.parse(item)).toEqual(item)
}

it('migrates the committed version-1 fixture without changing its fields, then changes nothing on a second open', async () => {
  const original = await snapshot(fixture)
  expect(original.size).toBe(25 + 85)
  const { root, live } = await copied(fixture)
  const first = await open(root, live)
  expect(first.domain.name).toBe('decisions')
  expect(decisionsDomain).toMatchObject({ version: 5, compatibleVersions: [1, 2, 3, 4], layout: 'per-record' })
  expect(first.domain.table('threads').size).toBe(25)
  expect(first.domain.table('items').size).toBe(66)
  expect(first.domain.table('archive').size).toBe(19)
  expect(first.store.allReadableItems()).toHaveLength(85)
  expect(first.store.allArchived().reduce((counts, item) => ({ ...counts, [item.archivedReason]: counts[item.archivedReason] + 1 }), {
    done: 0, closed: 0, dropped: 0, user: 0,
  })).toEqual({ done: 2, closed: 7, dropped: 10, user: 0 })
  expectRichStore(first.store)

  for (const archived of first.store.allArchived()) {
    const sourceText = original.get(`items/${archived.id}.json`)?.toString('utf8')
    expect(sourceText).toBeDefined()
    const source = JSON.parse(sourceText!) as { record: ItemRecord }
    const { archivedAt, archivedReason, ...ownFields } = archived
    expect(JSON.stringify(ownFields)).toBe(JSON.stringify(source.record))
    const what = archivedReason === 'done' ? 'done' : archivedReason === 'closed' ? 'closed' : 'dropped'
    const expectedAt = archived.kind === 'log'
      ? START
      : archived.history.findLast(entry => entry.what === what && entry.entryIndex === undefined)?.at ?? START
    expect(archivedAt).toBe(expectedAt)
    const written = JSON.parse(await readFile(path.join(root, 'decisions', 'archive', `${archived.id}.json`), 'utf8')) as { version: number; record: unknown }
    expect(written.version).toBe(5)
    expect(written.record).toEqual(archived)
  }
  for (const table of ['threads', 'items'] as const) {
    for (const [id] of first.domain.table(table).entries()) {
      expect(await readFile(path.join(root, 'decisions', table, `${id}.json`))).toEqual(original.get(`${table}/${id}.json`))
    }
  }
  await close(first, live)
  const migrated = await snapshot(root)

  const second = await open(root, live)
  expectRichStore(second.store)
  await close(second, live)
  expect(await snapshot(root)).toEqual(migrated)
})

it('resolves an interrupted move to the archive copy without rewriting it, then is idempotent', async () => {
  const { root, live } = await copied(fixture)
  let selected: { id: string; source: { record: ItemRecord }; reason: NonNullable<ReturnType<typeof archiveReasonOf>> } | undefined
  for (const file of (await readdir(path.join(fixture, 'decisions', 'items'))).sort()) {
    const source = JSON.parse(await readFile(path.join(fixture, 'decisions', 'items', file), 'utf8')) as { record: ItemRecord }
    const reason = archiveReasonOf(source.record)
    if (reason !== undefined) { selected = { id: file.slice(0, -5), source, reason }; break }
  }
  expect(selected).toBeDefined()
  const { id, source, reason } = selected!
  const archived = archivedCopy(source.record, reason, '2031-02-03T04:05:06.000Z')
  const archiveDir = path.join(root, 'decisions', 'archive')
  await mkdir(archiveDir, { recursive: true })
  const archivePath = path.join(archiveDir, `${id}.json`)
  await writeFile(archivePath, `${JSON.stringify({ version: 2, record: archived }, null, 2)}\n`)
  const interrupted = await readFile(archivePath)

  const first = await open(root, live)
  expect(first.store.readableItem(archived.id)).toEqual(archived)
  expect(first.domain.table('items').get(archived.id)).toBeUndefined()
  expect(first.domain.table('items').size).toBe(66)
  expect(first.domain.table('archive').size).toBe(19)
  expect(await readFile(archivePath)).toEqual(interrupted)
  await close(first, live)
  const recovered = await snapshot(root)
  const second = await open(root, live)
  await close(second, live)
  expect(await snapshot(root)).toEqual(recovered)
})

it('keeps invalid-record backup-and-skip behavior on the real JSON backend', async () => {
  const { root, live } = await copied(fixture)
  const id = 'session-example-01'
  const sourcePath = path.join(root, 'decisions', 'threads', `${id}.json`)
  const source = JSON.parse(await readFile(sourcePath, 'utf8')) as { version: number; record: { enabled: string } }
  await writeFile(sourcePath, `${JSON.stringify({ ...source, record: { ...source.record, enabled: 'yes' } }, null, 2)}\n`)
  const invalid = await readFile(sourcePath)

  const boot = await open(root, live, false)
  expect(boot.domain.table('threads').size).toBe(24)
  expect(boot.domain.table('items').size).toBe(85)
  const backups = (await recordFiles(root, 'threads')).filter(name => name.startsWith(`${id}.json.bak.`))
  expect(backups).toHaveLength(1)
  expect(await readFile(path.join(root, 'decisions', 'threads', backups[0]!))).toEqual(invalid)
  await close(boot, live)
})

it('opens and rechecks the committed version-2 fixture without rewriting any file', async () => {
  const original = await snapshot(fixtureV2)
  expect(original.size).toBe(25 + 64 + 21 + 1)
  const { root, live } = await copied(fixtureV2)
  const boot = await open(root, live)
  expectRichStore(boot.store)
  for (const table of tables) {
    for (const name of await recordFiles(root, table)) {
      const envelope = JSON.parse(await readFile(path.join(root, 'decisions', table, name), 'utf8')) as { version: number }
      expect(envelope.version).toBe(2)
    }
  }
  await close(boot, live)
  expect(await snapshot(root)).toEqual(original)
})

it('leaves version-2 documents unread but untouched when opened by the released domain', async () => {
  const { root, live } = await copied(fixtureV2)
  const original = await snapshot(root)
  const legacyDomain = StorageDomain.defineDomain({
    name: 'decisions', version: 1, layout: 'per-record', invalidRecords: 'backup-and-skip',
    tables: { threads: decisionsDomain.tables.threads, items: decisionsDomain.tables.items },
  })
  const ctx = new Context()
  live.add(ctx)
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(legacyDomain)
  expect(domain.table('threads').size).toBe(0)
  expect(domain.table('items').size).toBe(0)
  await domain.close()
  live.delete(ctx)
  await ctx.fiber.dispose()
  expect(await snapshot(root)).toEqual(original)
})
