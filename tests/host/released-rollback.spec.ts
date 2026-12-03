/** Proof that an older Host over a migrated store can mint duplicate labels and hide current thread records. */
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import type { DomainSpec } from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import { expect, it, onTestFinished } from 'vitest'
import { decisionsDomain } from '../../src/host/spec.ts'
import { DecisionStore } from '../../src/host/store.ts'
import { clockAt, content, one } from './store.fixture.ts'

async function loadReleased() {
  const temporary = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-released-host-'))
  onTestFinished(async () => { await rm(temporary, { recursive: true, force: true }) })
  const tar = path.join(temporary, 'released.tar')
  execFileSync('git', ['archive', '--format=tar', '--output', tar, 'e3d560a', 'lib'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
  })
  execFileSync('tar', ['-xf', tar, '-C', temporary])
  const root = fileURLToPath(new URL('../..', import.meta.url))
  await symlink(path.join(root, 'node_modules'), path.join(temporary, 'node_modules'), 'dir')
  return Promise.all([
    import(pathToFileURL(path.join(temporary, 'lib/host/spec.js')).href) as Promise<{ decisionsDomain: DomainSpec }>,
    import(pathToFileURL(path.join(temporary, 'lib/host/store.js')).href) as Promise<{ DecisionStore: typeof DecisionStore }>,
  ])
}

async function openStage<S extends { settled(): Promise<void> }>(
  root: string, live: Set<Context>, spec: DomainSpec, make: (domain: never) => S,
): Promise<{ store: S; close: () => Promise<void> }> {
  const ctx = new Context()
  live.add(ctx)
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(spec as never)
  const store = make(domain as never)
  return {
    store,
    close: async () => {
      await store.settled()
      await domain.close()
      live.delete(ctx)
      await ctx.fiber.dispose()
    },
  }
}

it('documents why the released Host must not start over a migrated store', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-rollback-'))
  const live = new Set<Context>()
  onTestFinished(async () => {
    for (const ctx of live) await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  const [{ decisionsDomain: releasedSpec }, { DecisionStore: ReleasedStore }] = await loadReleased()
  const clock = clockAt()
  const options = { historyRetentionDays: 30, now: clock.now }
  const v1 = () => openStage(root, live, releasedSpec, domain => new ReleasedStore(domain, options))

  let old = await v1()
  await old.store.enable(one, 'skill')
  await old.store.raiseDecision(one, content({ title: 'First' }), {})
  const second = await old.store.raiseDecision(one, content({ title: 'Second' }), {})
  await old.store.recordAnswer(second.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await old.store.setConsequence(second.id, 'done', 'Posted.')
  await old.close()

  let next = await openStage(root, live, decisionsDomain, domain => new DecisionStore(domain, options))
  await next.store.migrate()
  await next.store.raiseDecision(one, content({ title: 'Third' }), {})
  await next.close()

  old = await v1()
  expect(old.store.thread(one)).toBeUndefined()
  const reused = await old.store.raiseDecision(one, content({ title: 'Raised while rolled back' }), {})
  expect(reused.number).toBe(2)
  expect(old.store.thread(one)).toMatchObject({ enabled: false })
  await old.close()

  next = await openStage(root, live, decisionsDomain, domain => new DecisionStore(domain, options))
  await next.store.migrate()
  const again = await next.store.raiseDecision(one, content({ title: 'Raised after going forward again' }), {})
  expect(again.number).toBe(4)
  expect(new Set([...next.store.allItems(), ...next.store.allArchived()].map(item => item.id)).size).toBe(5)
  await next.close()
})
