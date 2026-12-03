/** Which answer still owes delivery when a decision is done, and when it can finally archive. */
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { DecisionAnswer, DecisionItemId, DecisionRecord, Delivery } from '../../src/host/types.ts'
import { DecisionStore } from '../../src/host/store.ts'
import { archiveReasonOf, liveCopy, migrateArchive } from '../../src/host/archive.ts'
import { decisionsDomain } from '../../src/host/spec.ts'
import { content, one, openStore } from './store.fixture.ts'
import { deliveryFixture } from './delivery.fixture.ts'

function location(store: DecisionStore, id: DecisionItemId): string {
  const archived = store.archivedItem(id)
  if (archived !== undefined) return `archive(${archived.archivedReason})`
  return store.item(id) === undefined ? 'gone' : 'live'
}

function stages(item: DecisionRecord): string[] {
  return item.answers.map(answer => `${answer.delivery?.stage ?? 'none'}${answer.cancel === undefined ? '' : `/${answer.cancel.kind}`}`)
}

it('archives a corrected decision whose earlier answer was retracted unread, including after restart', async () => {
  const fixture = await deliveryFixture()
  const item = await fixture.raise()
  const release = fixture.model.hold()
  await fixture.chat('Start the long job.')
  await vi.waitFor(() => { expect(fixture.model.requests).toHaveLength(1) })
  const first = await fixture.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (first.outcome !== 'recorded') throw new Error(first.outcome)
  expect((await fixture.service.cancelAnswer({ itemId: item.id, answerId: first.answerId })).outcome).toBe('undone')
  release()
  await fixture.settle()
  expect((await fixture.service.answer({ itemId: item.id, revision: 1, option: 'B', from: 'view' })).outcome).toBe('recorded')
  await fixture.settle()
  await fixture.store.setConsequence(item.id, 'done', 'Did B.')
  expect(location(fixture.store, item.id)).toBe('archive(done)')
  const archived = fixture.store.archivedItem(item.id)
  expect(archived?.kind === 'decision' ? stages(archived) : []).toEqual(['sent/undone', 'read'])
  const restarted = await fixture.restart()
  await restarted.settle()
  expect(location(restarted.store, item.id)).toBe('archive(done)')
})

it('archives a corrected decision whose earlier stop order was withdrawn unread', async () => {
  const fixture = await deliveryFixture()
  const item = await fixture.raise()
  const first = await fixture.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  if (first.outcome !== 'recorded') throw new Error(first.outcome)
  await fixture.settle()
  expect((await fixture.service.cancelAnswer({ itemId: item.id, answerId: first.answerId })).outcome).toBe('stop_sent')
  expect((await fixture.service.answer({ itemId: item.id, revision: 1, option: 'B', from: 'view' })).outcome).toBe('recorded')
  await fixture.settle()
  await fixture.store.setConsequence(item.id, 'done', 'Did B.')
  expect(location(fixture.store, item.id)).toBe('archive(done)')
  const archived = fixture.store.archivedItem(item.id)
  expect(archived?.kind === 'decision' ? stages(archived) : []).toEqual(['read/stop', 'read'])
  const restarted = await fixture.restart()
  await restarted.settle()
  expect(location(restarted.store, item.id)).toBe('archive(done)')
})

function delivery(stage: Delivery['stage']): Delivery {
  return { requestId: brandString<SessionRequestId>(`delivery-${stage}`), stage }
}

interface Case {
  readonly name: string
  readonly build: (answer: DecisionAnswer) => readonly DecisionAnswer[]
  readonly settle?: 'answer' | 'cancel'
}

const cases: Case[] = [
  { name: 'no delivery evidence', build: answer => [{ ...answer }] },
  ...(['recorded', 'sent', 'read'] as const).flatMap((stage): Case[] => [{
    name: `latest delivery is ${stage}`,
    build: answer => [{ ...answer, delivery: delivery(stage) }],
    ...stage === 'read' ? {} : { settle: 'answer' as const },
  }]),
  ...(['undone', 'stop', 'too_late'] as const).flatMap(kind => [
    {
      name: `${kind} cancellation without transport`,
      build: (answer: DecisionAnswer): readonly DecisionAnswer[] => [{ ...answer, cancel: { at: answer.at, kind } }],
    },
    ...(['recorded', 'sent', 'read'] as const).map((stage): Case => ({
      name: `${kind} cancellation delivery is ${stage}`,
      build: answer => [{ ...answer, delivery: delivery('read'), cancel: { at: answer.at, kind, delivery: delivery(stage) } }],
      ...stage !== 'read' && kind !== 'undone' ? { settle: 'cancel' as const } : {},
    })),
  ]),
  {
    name: 'unread stop on an older answer was withdrawn by a later answer',
    build: answer => [
      { ...answer, delivery: delivery('read'), cancel: { at: answer.at, kind: 'stop', delivery: delivery('sent') } },
      { ...answer, delivery: delivery('read') },
    ],
  },
  {
    name: 'unread undone delivery on an older answer cannot become read',
    build: answer => [
      { ...answer, delivery: delivery('sent'), cancel: { at: answer.at, kind: 'undone' } },
      { ...answer, delivery: delivery('read') },
    ],
  },
]

it('settles every delivery state the store can hold on a done decision, or archives it', async () => {
  for (const example of cases) {
    const fixture = await openStore()
    const raised = await fixture.store.raiseDecision(one, content(), {})
    const { item } = await fixture.store.recordAnswer(raised.id, { words: 'A', options: ['A'], givenIn: 'view' })
    const base = item.answers[0]!
    const now = fixture.clock.now()
    const record: DecisionRecord = {
      ...baseItem(item, example.build(base)), consequence: { status: 'done', text: 'Completed.', at: now },
      updatedAt: now, history: [...baseItem(item, example.build(base)).history, { at: now, by: 'thread', what: 'done' }],
    }
    await fixture.domain.table('items').put(record.id, record)
    const reason = archiveReasonOf(record)
    expect(reason, example.name).toBe(example.settle === undefined ? 'done' : undefined)
    if (example.settle === 'answer') {
      await fixture.store.setAnswerDelivery(record.id, record.answers.at(-1)!.id, { ...record.answers.at(-1)!.delivery!, stage: 'read' })
    } else if (example.settle === 'cancel') {
      const answer = record.answers.at(-1)!
      await fixture.store.cancelAnswer(record.id, answer.id, {
        at: fixture.clock.now(), kind: 'stop', delivery: { ...answer.cancel!.delivery!, stage: 'read' },
      })
    }
    if (example.settle === undefined && record.answers.at(-1)?.cancel?.kind === 'undone') {
      expect((await fixture.store.archive(record.id)).archivedReason, example.name).toBe('user')
      continue
    }
    await fixture.store.setConsequence(record.id, 'done', 'Completed.')
    expect(location(fixture.store, record.id), example.name).toBe('archive(done)')
  }
})

function baseItem(item: DecisionRecord, answers: readonly DecisionAnswer[]): DecisionRecord {
  return { ...item, state: 'answered', answers }
}

it('migrates a version-1 done record with an earlier unread undone answer', async () => {
  const source = await openStore()
  const raised = await source.store.raiseDecision(one, content(), {})
  await source.store.recordAnswer(raised.id, { words: 'A', options: ['A'], givenIn: 'view', delivery: delivery('sent') })
  const first = source.store.item(raised.id)
  if (first?.kind !== 'decision') throw new Error('fixture decision is missing')
  await source.store.cancelAnswer(raised.id, first.answers[0]!.id, { at: source.clock.now(), kind: 'undone' })
  await source.store.recordAnswer(raised.id, { words: 'B', options: ['B'], givenIn: 'view', delivery: delivery('read') })
  const body = source.store.item(raised.id)
  if (body?.kind !== 'decision') throw new Error('fixture decision is missing')
  const beforeMigration: DecisionRecord = {
    ...body, consequence: { status: 'done', text: 'Carried out.', at: source.clock.now() },
    updatedAt: source.clock.now(), history: [...body.history, { at: source.clock.now(), by: 'thread', what: 'done' }],
  }
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-delivery-migration-'))
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  let domain = await ctx.storageDomain.open(decisionsDomain)
  await domain.table('items').put(raised.id, beforeMigration)
  await domain.close()
  for (const file of await readdir(path.join(root, 'decisions', 'items'))) {
    const full = path.join(root, 'decisions', 'items', file)
    const document = JSON.parse(await readFile(full, 'utf8')) as { version: number }
    document.version = 1
    await writeFile(full, `${JSON.stringify(document, null, 2)}\n`)
  }
  domain = await ctx.storageDomain.open(decisionsDomain)
  await migrateArchive(domain, source.clock.now, () => {})
  const store = new DecisionStore(domain, { historyRetentionDays: 30, now: source.clock.now })
  const archived = store.archivedItem(raised.id)
  expect(archived).toMatchObject({ archivedReason: 'done' })
  expect(archived?.kind === 'decision' ? stages(archived) : []).toEqual(['sent/undone', 'read'])
  expect(archived === undefined ? undefined : liveCopy(archived)).toEqual(beforeMigration)
  expect(domain.global.get().archiveMigration).toBe(1)
  await domain.close()
})
