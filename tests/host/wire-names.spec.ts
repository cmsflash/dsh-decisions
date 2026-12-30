/** The marker-dispatch methods and the hand-written contribution keep one exact wire vocabulary. */
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { isTypertRemoteMethod } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import Decisions from '../../src/host/index.ts'
import contribution, { DECISIONS_REMOTE_METHODS } from '../../src/host/remote-contribution.ts'

const METHODS = [
  ['decisions/follow', 'follow', ['signal']],
  ['decisions/archived', 'archived', ['request']],
  ['decisions/archivedCount', 'archivedCount', ['request']],
  ['decisions/archive', 'archive', ['request']],
  ['decisions/archiveEntry', 'archiveEntry', ['request']],
  ['decisions/thread', 'thread', ['sessionId']],
  ['decisions/item', 'item', ['id']],
  ['decisions/history', 'history', ['request']],
  ['decisions/answer', 'answer', ['request']],
  ['decisions/cancelAnswer', 'cancelAnswer', ['request']],
  ['decisions/followUp', 'followUp', ['request']],
  ['decisions/ask', 'ask', ['request']],
  ['decisions/sendChat', 'sendChat', ['request']],
  ['decisions/transcribe', 'transcribe', ['request']],
  ['decisions/agents', 'agents', ['request']],
  ['decisions/drop', 'drop', ['request']],
  ['decisions/restore', 'restore', ['request']],
  ['decisions/markSeen', 'markSeen', ['sessionId']],
  ['decisions/export', 'exportMarkdown', ['request']],
  ['decisions/enable', 'enable', ['sessionId']],
  ['decisions/import', 'importThread', ['request']],
] as const

function parameters(source: string, method: string): string[] {
  const file = ts.createSourceFile('index.ts', source, ts.ScriptTarget.Latest, true)
  let found: string[] | undefined
  const visit = (node: ts.Node): void => {
    if ((ts.isClassDeclaration(node) || ts.isClassExpression(node)) && node.name?.text === 'Decisions') {
      for (const member of node.members) {
        if (!ts.isMethodDeclaration(member) || member.name.getText(file) !== method) continue
        found = member.parameters.map(parameter => parameter.name.getText(file))
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  if (found !== undefined) return found
  throw new Error(`Missing method ${method}`)
}

it('keeps every /api name, decorator implementation and source parameter name through tsc output', async () => {
  const source = await readFile(new URL('../../src/host/index.ts', import.meta.url), 'utf8')
  const emitted = await readFile(new URL('../../lib/host/index.js', import.meta.url), 'utf8')
  expect(DECISIONS_REMOTE_METHODS).toEqual(METHODS.map(([api]) => api))
  for (const [api, implementation, expected] of METHODS) {
    expect(parameters(source, implementation), `${implementation} source parameters`).toEqual(expected)
    expect(parameters(emitted, implementation), `${implementation} emitted parameters`).toEqual(expected)
    if (api === 'decisions/follow') expect(source).toContain("@Remote({ mode: 'stream' })")
    else expect(source).toContain(`@Remote('${api.slice('decisions/'.length)}')`)
  }
  expect(source).toContain("super(ctx, 'decisions')")
  const descriptors = new Map(contribution.descriptors.map(descriptor => [`${descriptor.namespace}/${descriptor.method}`, descriptor]))
  for (const [api, , expected] of METHODS) {
    const descriptor = descriptors.get(api)
    expect(descriptor, api).toBeDefined()
    if (descriptor === undefined) throw new Error(`${api} has no descriptor`)
    if (!isTypertRemoteMethod(descriptor)) throw new Error(`${api} is not directly callable`)
    expect(descriptor.parameters.map(parameter => parameter.name), `${api} contribution parameters`)
      .toEqual(api === 'decisions/follow' ? [] : expected)
    expect(descriptor.result.mode).toBe('strict')
    descriptor.result.create()
    descriptor.input().create()
  }
})

it('parses every unary argument inside its concrete method before any store or delivery access', async () => {
  const service = Object.create(Decisions.prototype) as Decisions
  for (const [api, implementation] of METHODS.slice(1)) {
    await expect(Reflect.apply(service[implementation], service, [null]), api).rejects.toMatchObject({
      name: 'DecisionsError', code: 'DECISIONS_INVALID_CONTENT', message: expect.stringMatching(new RegExp(`^Invalid ${api} request: request: `, 'u')),
    })
  }
})
