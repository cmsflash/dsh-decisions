/** Real released request schema and a fake of that Host's wire behavior. */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { decision, threadSummary } from './view-read-fixtures.client.ts'
import { qaEntry, qaFamily } from './qa-view-fixtures.client.ts'
import type { ArchivedItemRecord, DecisionsFollowFrame, ItemRecord } from '../../src/host/types.ts'
import type { ArchiveListState } from '../../src/client/contract.ts'
import { ANSWERED_AT } from './view-interactive-fixtures.client.ts'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const CHECKOUT = JSON.parse(readFileSync(path.join(ROOT, '.dsh/checkout.json'), 'utf8')) as { checkout: string }

interface Schema { safeParse: (input: unknown) => { readonly success: boolean } }

interface SchemaExports { remoteRequestSchemas?: { item?: Schema } }

function loadItemSchema(): Schema {
  const tsSource = execFileSync('git', ['show', '038fefb:src/host/remote-schemas.ts'], { cwd: ROOT, encoding: 'utf8' })
  const js = ts.transpileModule(tsSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const load = new Function('require', 'module', 'exports', js)
  const scopedRequire = createRequire(path.join(CHECKOUT.checkout, 'packages/client/ui-primitives/package.json'))
  const output: { readonly exports: SchemaExports } = { exports: {} }
  load((specifier: string): unknown => {
    if (specifier === '@deepseek-ai/dsh-brand') return scopedRequire(path.join(CHECKOUT.checkout, 'packages/util/brand/lib/index.js'))
    if (specifier === '@deepseek-ai/dsh-session/types') return scopedRequire(path.join(CHECKOUT.checkout, 'packages/core/session/lib/types/index.js'))
    return scopedRequire(specifier)
  }, output, output.exports)
  const schema = output.exports.remoteRequestSchemas?.item
  if (schema === undefined) throw new Error('The released decisions/item schema is missing')
  return schema
}

export function releasedItems(): ItemRecord[] {
  return [
    decision(1),
    decision(2, {
      state: 'answered', answers: [{ id: 'dua_answered' as never, at: ANSWERED_AT, words: 'A', options: ['A'], revision: 1, givenIn: 'view', delivery: { requestId: 'dui-answer-2' as never, stage: 'read' } }],
    }),
    decision(3, {
      state: 'answered', answers: [{ id: 'dua_done' as never, at: ANSWERED_AT, words: 'A', options: ['A'], revision: 1, givenIn: 'view', delivery: { requestId: 'dui-answer-3' as never, stage: 'read' } }],
      consequence: { status: 'done', text: 'Carried out', at: ANSWERED_AT },
    }),
    decision(4, { state: 'closed', closeReason: 'moot' }),
    decision(5, { state: 'dropped' }),
    qaFamily(1),
    qaFamily(2, { state: 'dropped', entries: [qaEntry(0)] }),
  ]
}

/** The archived done item exposed after the fake Host restarts on the new release. */
export const archivedDone: ArchivedItemRecord = {
  ...releasedItems()[2]!, archivedAt: '2026-12-02T12:00:00.000Z', archivedReason: 'done',
}

/**
 * Emulate the released wire: finished rows are live, item accepts only a released string id,
 * and the next API is unavailable until an explicit upgrade changes the generation.
 * @param generation - `released` for `038fefb`, `current` for the archive implementation.
 */
export function realReleasedActions(generation: 'released' | 'current', archived: readonly ItemRecord[]) {
  const schema = loadItemSchema()
  let current = generation
  let doneApplied = false
  const archivedResult: ArchiveListState = {
    supported: false, status: 'ready', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null,
    restoring: new Set(), restoreErrors: new Map(),
  }
  return {
    setGeneration(next: 'released' | 'current'): void { current = next },
    currentGeneration(): 'released' | 'current' { return current },
    completeDone(): void { doneApplied = true },
    follow: undefined as ((signal: AbortSignal) => AsyncIterable<DecisionsFollowFrame>) | undefined,
    archivedResult,
    thread: async () => {
      const items = releasedItems().map(item => item.kind === 'decision' && item.number === 3 && !doneApplied
        ? { ...item, consequence: undefined } : item)
      return { ok: true, value: { thread: threadSummary(), items: items.filter((item) => {
        if (current === 'released') return true
        if (item.kind === 'qa') return item.state === 'live'
        if (item.kind === 'log') return false
        return item.state === 'open' || (item.state === 'answered' && item.consequence?.status !== 'done')
      }) } }
    },
    item: async (id: unknown) => {
      if (current === 'current') {
        if (typeof id !== 'object' || id === null || !('id' in id) || !('withArchive' in id)) return { ok: false, error: { code: 'gateway/bad-request', message: 'expected the object opt-in' } }
        return { ok: true, value: archived.find(item => item.id === id.id) ?? null }
      }
      const parsed = schema.safeParse(id)
      if (!parsed.success) return { ok: false, error: { code: 'gateway/bad-request', message: 'Invalid decisions/item request: expected string, received object' } }
      return { ok: true, value: releasedItems().find(item => item.id === id) ?? null }
    },
    archivedCount: async () => {
      return current === 'current'
        ? { ok: true, value: { decision: archived.length, qa: 0, log: 0 } }
        : { ok: false, error: { code: 'gateway/invocation-unavailable', message: 'no active Remote method exports this endpoint' } }
    },
    archived: async () => {
      return current === 'current' ? { ok: true, value: { items: archived, total: archived.length } } : { ok: false, error: { code: 'gateway/invocation-unavailable', message: 'no active Remote method exports this endpoint' } }
    },
    archive: async (_request: unknown) => ({ ok: false, error: { code: 'gateway/invocation-unavailable', message: 'unsupported request' } }),
    markSeen: async () => ({ ok: true, value: undefined }),
    followUp: async () => ({ ok: false, error: { code: 'gateway/internal', message: 'not exercised' } }),
    enable: async () => ({ ok: true, value: undefined }),
    cancelAnswer: async () => ({ ok: false, error: { code: 'gateway/internal', message: 'not exercised' } }),
    ask: async () => ({ ok: false, error: { code: 'gateway/internal', message: 'not exercised' } }),
    restore: async () => ({ ok: false, error: { code: 'gateway/bad-request', message: 'not exercised' } }),
  }
}
