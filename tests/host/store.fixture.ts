/** A `DecisionStore` over the JSON backend on a temporary root, with a clock the spec moves. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import { onTestFinished } from 'vitest'
import { decisionsDomain } from '../../src/host/spec.ts'
import { DecisionStore, type DecisionContentInput } from '../../src/host/store.ts'
import type { Instant } from '../../src/host/types.ts'

export const START: Instant = '2026-11-29T09:00:00.000Z'
export const DAY_MS = 86_400_000
export const one = SessionId('session-one')
export const two = SessionId('session-two')

/** A clock that moves only when the spec moves it. */
export interface Clock {
  now: () => Instant
  /** Move forward; returns the new instant. */
  advance: (ms: number) => Instant
}

export interface StoreFixture {
  readonly store: DecisionStore
  readonly domain: Domain<typeof decisionsDomain>
  readonly root: string
  readonly clock: Clock
  /** Path of the directory holding one table's record files. */
  readonly tableDir: (table: 'threads' | 'items' | 'archive') => string
  /** Close the domain and open the same root again, as a Host restart does. */
  readonly reopen: () => Promise<StoreFixture>
}

export function clockAt(start: Instant = START): Clock {
  let current = Date.parse(start)
  return {
    now: () => new Date(current).toISOString(),
    advance: (ms) => {
      current += ms
      return new Date(current).toISOString()
    },
  }
}

export function content(overrides: Partial<DecisionContentInput> = {}): DecisionContentInput {
  return {
    title: 'Where the arm64 base images are stored',
    context: 'The fix is pushed.',
    options: [{ text: 'Post the reply.', draftReply: 'Done.', irreversible: true }, { text: 'Leave it.' }],
    recommendation: { option: 'A', reason: 'The fix is verified.' },
    ...overrides,
  }
}

async function open(root: string, clock: Clock, historyRetentionDays: number, live: Set<Context>, log?: (message: string) => void): Promise<StoreFixture> {
  const ctx = new Context()
  live.add(ctx)
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(decisionsDomain)
  const store = new DecisionStore(domain, { historyRetentionDays, now: clock.now, ...log === undefined ? {} : { log } })
  await store.migrate()
  return {
    store,
    domain,
    root,
    clock,
    tableDir: table => join(root, 'decisions', table),
    reopen: async () => {
      await store.settled()
      await domain.close()
      live.delete(ctx)
      await ctx.fiber.dispose()
      return await open(root, clock, historyRetentionDays, live, log)
    },
  }
}

/**
 * Open a store on a fresh temporary root that the test's teardown removes.
 * @param options - retention and the clock's start.
 * @returns the store, its domain and the clock.
 */
export async function openStore(options: { historyRetentionDays?: number; start?: Instant; log?: (message: string) => void } = {}): Promise<StoreFixture> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-decisions-store-'))
  const live = new Set<Context>()
  onTestFinished(async () => {
    for (const ctx of live) await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  return await open(root, clockAt(options.start), options.historyRetentionDays ?? 30, live, options.log)
}
