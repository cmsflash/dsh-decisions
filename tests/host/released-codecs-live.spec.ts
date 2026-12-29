/** Every existing method and frame of the real Host, parsed by the released stripping codecs (8069158). */
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { expect, it, onTestFinished } from 'vitest'
import { followFrames } from '../../src/host/feed.ts'
import type { remoteResultSchemas } from '../../src/host/remote-results.ts'
import type { DecisionsFollowFrame } from '../../src/host/types.ts'
import { deliveryFixture, thread } from './delivery.fixture.ts'

async function released(): Promise<typeof remoteResultSchemas> {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const source = execFileSync('git', ['show', '8069158:src/host/remote-results.ts'], { cwd: root, encoding: 'utf8' })
  const imageSchema = execFileSync('git', ['show', '8069158:src/host/image-schema.ts'], { cwd: root, encoding: 'utf8' })
  const javascript = transpileModule(source, { compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2022 } }).outputText
    .replace('./image-schema.ts', './image-schema.mjs')
  const imageJs = transpileModule(imageSchema, { compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2022 } }).outputText
    .replace("import { brandString } from '@deepseek-ai/dsh-brand'", 'const brandString = (v) => v')
  const temporary = await mkdtemp(path.join(root, 'node_modules/.review-released-'))
  onTestFinished(async () => { await rm(temporary, { recursive: true, force: true }) })
  await writeFile(path.join(temporary, 'image-schema.mjs'), imageJs)
  const modulePath = path.join(temporary, 'remote-results.mjs')
  await writeFile(modulePath, javascript)
  return (await import(pathToFileURL(modulePath).href) as { remoteResultSchemas: typeof remoteResultSchemas }).remoteResultSchemas
}

const wire = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value)) as T

it('feeds the released stripping codecs what the real new Host returns and streams', async () => {
  const old = await released()
  expect(old.export.safeParse({ markdown: 'x', extra: 1 }).success).toBe(true)

  const f = await deliveryFixture()
  const { service, store } = f
  const log: string[] = []
  const check = (name: keyof typeof old, value: unknown): void => {
    const parsed = old[name].safeParse(wire(value))
    log.push(`${name}: ${parsed.success ? 'ok' : `REJECTED ${JSON.stringify(parsed.error.issues.slice(0, 3))}`}`)
    expect(parsed.success, `${name} ${JSON.stringify(parsed.error?.issues?.slice(0, 3))}`).toBe(true)
  }
  const stop = new AbortController()
  const frames: DecisionsFollowFrame[] = []
  const pump = (async () => { for await (const frame of followFrames(store, stop.signal)) frames.push(frame) })()

  // D1: answered in the view, acting, done -> archived for `done`.
  const d1 = await f.raise()
  const answered = await service.answer({ itemId: d1.id, revision: 1, option: 'A', from: 'view', clientTimeZone: 'America/Los_Angeles' })
  check('answer', answered)
  await f.settle()
  await store.setConsequence(d1.id, 'acting', 'Posting.')
  const mark = frames.length
  await store.setConsequence(d1.id, 'done', 'Posted.')
  await f.settle()
  log.push(`frames at done: ${JSON.stringify(frames.slice(mark))}`)
  expect(store.archivedItem(d1.id)?.archivedReason).toBe('done')
  check('item', await service.item(d1.id))
  check('thread', await service.thread(thread))
  check('history', await service.history({ sessionId: thread }))
  if (answered.outcome === 'recorded') check('cancelAnswer', await service.cancelAnswer({ itemId: d1.id, answerId: answered.answerId }))
  // A second answer or a follow-up to the archived-done D1 from a tab that still shows its carried-out line.
  check('answer', await service.answer({ itemId: d1.id, revision: 1, option: 'B', from: 'view' }))
  const followUpOnDone = await service.followUp({ itemId: d1.id, text: 'Why?', from: 'view' }).then(
    value => ({ value }), (error: unknown) => ({ error: `${(error as Error).constructor.name}: ${(error as Error).message}` }))
  log.push(`followUp on archived-done D1 -> ${JSON.stringify(followUpOnDone).slice(0, 300)}`)

  // D2: the user's archive click, then Restore.
  const d2 = await f.raise()
  const before = frames.length
  const userArchived = await service.archive({ itemId: d2.id })
  await f.settle()
  log.push(`frames at user archive: ${JSON.stringify(frames.slice(before))}`)
  expect(userArchived.archivedReason).toBe('user')
  // A released tab that still shows D2 answers it, asks under it, drops it.
  const answerArchived = await service.answer({ itemId: d2.id, revision: 1, option: 'A', from: 'view' })
  check('answer', answerArchived)
  log.push(`answer on user-archived open D2 -> ${JSON.stringify({ outcome: answerArchived.outcome, state: answerArchived.item.state })}`)
  const followUpArchived = await service.followUp({ itemId: d2.id, text: 'And?', from: 'view' }).then(
    value => ({ value }), (error: unknown) => ({ error: `${(error as Error).constructor.name}: ${(error as Error).message}` }))
  log.push(`followUp on user-archived D2 -> ${JSON.stringify(followUpArchived).slice(0, 300)}`)
  const dropArchived = await service.drop({ itemId: d2.id }).then(
    value => ({ value }), (error: unknown) => ({ error: `${(error as Error).constructor.name}: ${(error as Error).message}` }))
  log.push(`drop on user-archived D2 -> ${JSON.stringify(dropArchived).slice(0, 200)}`)
  const again = await service.archive({ itemId: d2.id }).then(
    value => ({ value }), (error: unknown) => ({ error: `${(error as Error).constructor.name}: ${(error as Error).message}` }))
  log.push(`second archive click on D2 -> ${JSON.stringify(again).slice(0, 200)}`)
  const restoreAt = frames.length
  check('restore', await service.restore({ itemId: d2.id }))
  await f.settle()
  log.push(`frames at restore: ${JSON.stringify(frames.slice(restoreAt))}`)

  // D3: whole-item drop (archived for `dropped`), released result form; then restore.
  const d3 = await f.raise()
  check('drop', await service.drop({ itemId: d3.id }))
  expect(store.archivedItem(d3.id)?.archivedReason).toBe('dropped')
  check('restore', await service.restore({ itemId: d3.id }))

  // D4: closed by the thread.
  const d4 = await f.raise()
  await store.closeDecision(d4.id, 'moot', 'No longer needed.')
  check('item', await service.item(d4.id))

  // Q1: follow-up, then dropped.
  const q1 = await store.askQuestion(thread, { question: 'What is a canary?', askedIn: 'chat' })
  check('followUp', await service.followUp({ itemId: q1.id, text: 'And blue-green?', from: 'view' }))
  await f.settle()
  check('drop', await service.drop({ itemId: q1.id }))

  // Restore the done decision: an ordinary live record.
  check('restore', await service.restore({ itemId: d1.id }))
  check('thread', await service.thread(thread))
  check('history', await service.history({ sessionId: thread }))
  for (const what of ['decisions', 'qa', 'log'] as const) check('export', await service.exportMarkdown({ sessionId: thread, what }))
  check('export', await service.exportMarkdown({ sessionId: thread, what: 'item', itemId: d4.id }))
  check('markSeen', await service.markSeen(thread))
  check('enable', await service.enable(thread))
  check('ask', await service.ask({ sessionId: thread, text: 'One more?', from: 'view' }))
  await f.settle()

  stop.abort()
  await pump
  let rejected = 0
  for (const frame of frames) {
    const parsed = old.follow.safeParse(wire(frame))
    if (!parsed.success) {
      rejected += 1
      log.push(`frame REJECTED: ${JSON.stringify(frame)} ${JSON.stringify(parsed.error.issues.slice(0, 2))}`)
    }
  }
  log.push(`frames: ${frames.length}, rejected by the released codec: ${rejected}`)
  console.log(log.join('\n'))
  expect(rejected).toBe(0)
})
