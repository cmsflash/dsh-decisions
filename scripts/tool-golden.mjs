import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkoutArgument } from './paths.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const checkout = checkoutArgument()
const names = [
  'answer_question', 'drop_items', 'log_call', 'raise_decision', 'read_decisions', 'record_answer', 'record_question', 'revise_decision',
  'update_decision',
]
const snapshot = JSON.parse(await readFile(path.join(checkout, 'snapshots/session/decisions-tools/tool-schemas.expected.json'), 'utf8'))
const selected = snapshot.changes[0].filter(tool => names.includes(tool.name))
if (selected.length !== names.length || new Set(selected.map(tool => tool.name)).size !== names.length) {
  throw new Error(`Expected exactly nine decisions tool declarations, got ${selected.map(tool => tool.name).join(', ')}`)
}
const output = path.join(root, 'tests/fixtures/tool-schemas.expected.json')
await writeFile(output, `${JSON.stringify(selected, null, 2)}\n`)
console.log(`[dsh-decisions] wrote ${selected.length} tool declarations to ${output}`)
