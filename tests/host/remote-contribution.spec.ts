/** Client contribution input policy and its emitted, browser-safe dependency closure. */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { isTypertRemoteMethod } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import contribution from '../../src/host/remote-contribution.ts'

function method(api: string) {
  const descriptor = contribution.descriptors.find(candidate => `${candidate.namespace}/${candidate.method}` === api)
  if (descriptor === undefined || !isTypertRemoteMethod(descriptor)) throw new Error(`${api} has no direct descriptor`)
  return descriptor
}

it('strips unknown top-level and nested fields in ordinary and strict input', () => {
  const answer = { itemId: 'opaque', revision: 1, option: 'A', from: 'view' }
  const valid = { request: answer }
  expect(method('decisions/answer').input().create().parse({ request: { ...answer, unexpected: true } })).toEqual(valid)
  expect(method('decisions/answer').input({ strict: true }).create().parse({ request: { ...answer, unexpected: true } })).toEqual(valid)
  expect(method('decisions/answer').input().jsonSchema).toMatchObject({ properties: { request: { additionalProperties: true } } })
  expect(method('decisions/answer').input({ strict: true }).jsonSchema).toMatchObject({ properties: { request: { additionalProperties: true } } })

  const imported = {
    sessionId: 'session-one', next: { decision: 2, qa: 1, log: 1 },
    decisions: [{
      number: 1, title: 'Ship', context: 'Green', options: [{ letter: 'A', text: 'Ship', draftReply: 'Done', unexpected: true }, { letter: 'B', text: 'Wait' }],
      recommendation: { option: 'A', reason: 'Verified' }, followUps: [{ index: 1, question: 'Why?', origin: { thread: 'Run', label: 'D1', unexpected: true } }],
      unexpected: true,
    }],
    questions: [], legacy: { migratedAt: 'now' }, unexpected: true,
  }
  const ordinary = (method('decisions/import').input().create().parse({ request: imported }) as { request: { decisions: Array<{ unexpected?: boolean; options: Array<{ unexpected?: boolean }>; followUps: Array<{ origin?: { unexpected?: boolean } }> }>; unexpected?: boolean } }).request
  expect(ordinary.unexpected).toBeUndefined()
  expect(ordinary.decisions[0]?.unexpected).toBeUndefined()
  expect(ordinary.decisions[0]?.options[0]?.unexpected).toBeUndefined()
  expect(ordinary.decisions[0]?.followUps[0]?.origin?.unexpected).toBeUndefined()
  const strict = (method('decisions/import').input({ strict: true }).create().parse({ request: imported }) as typeof ordinary)
  expect(strict).toEqual({ request: ordinary })
})

it('emits no Host-service import into the client contribution dependency closure', async () => {
  const seen = new Set<string>()
  const external = new Set<string>()
  async function visit(file: string): Promise<void> {
    if (seen.has(file)) return
    seen.add(file)
    const source = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true)
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue
      if (statement.moduleSpecifier === undefined || !ts.isStringLiteral(statement.moduleSpecifier)) continue
      const specifier = statement.moduleSpecifier.text
      if (!specifier.startsWith('.')) {
        external.add(specifier)
        continue
      }
      await visit(path.resolve(path.dirname(file), specifier))
    }
  }
  await visit(fileURLToPath(new URL('../../lib/host/remote-contribution.js', import.meta.url)))
  expect([...external].sort()).toEqual([
    '@deepseek-ai/dsh-brand', '@deepseek-ai/dsh-session/types', '@deepseek-ai/dsh-typert-protocol/remote-info', 'zod',
  ])
})
