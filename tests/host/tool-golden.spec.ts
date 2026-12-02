/** The nine model-visible tool declarations stay byte-identical to the in-tree recorded-session golden. */
import { expect, it } from 'vitest'
import golden from '../fixtures/tool-schemas.expected.json' with { type: 'json' }
import { fixture, TOOL_NAMES } from './tools-a.fixture.ts'

it('pins the nine tool names, descriptions and JSON schemas against the recorded-session entries', async () => {
  const f = await fixture()
  const declarations = f.ctx.tools.getAll().filter(tool => TOOL_NAMES.includes(tool.name))
    .map(tool => ({ name: tool.name, description: tool.description, parameters: tool.parameters }))
    .sort((left, right) => left.name.localeCompare(right.name))
  expect(declarations).toHaveLength(9)
  expect(`${JSON.stringify(declarations, null, 2)}\n`).toBe(`${JSON.stringify(golden, null, 2)}\n`)
})
