/** Export of sanitized records in the old Markdown layout. */
import { readFile } from 'node:fs/promises'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import comment from './fixtures/export/comment-decision.json' with { type: 'json' }
import followUp from './fixtures/export/follow-up-decision.json' with { type: 'json' }
import family from './fixtures/export/question-family.json' with { type: 'json' }
import { exportMarkdown } from '../../src/host/export.ts'
import { itemSchema } from '../../src/host/spec.ts'
import type { DecisionStore } from '../../src/host/store.ts'
import type { DecisionItemId, ItemRecord } from '../../src/host/types.ts'
import { openStore } from './store.fixture.ts'

const sessionId = SessionId('session-one')
const timeZone = 'America/Los_Angeles'
const items = [comment, followUp, family].map(record => itemSchema.parse(record))

async function putFixtureItem(store: DecisionStore, item: ItemRecord): Promise<void> {
  // These are persisted import fixtures for formatter output, not simulated store transitions.
  const domain = Reflect.get(store, 'domain') as DecisionStore['domain']
  await domain.table('items').put(item.id, item)
}

async function seeded(records: readonly ItemRecord[] = items): Promise<DecisionStore> {
  const { store } = await openStore({ start: '2026-11-29T08:00:00.000Z' })
  await store.enable(sessionId, 'view')
  for (const item of records) await putFixtureItem(store, item)
  return store
}

async function expected(name: string): Promise<string> {
  return await readFile(new URL(`./fixtures/export/${name}`, import.meta.url), 'utf8')
}

it('exports open decisions with comments, tables, drafts and follow-ups in the old file layout', async () => {
  const store = await seeded()
  expect(exportMarkdown(store, { sessionId, title: 'Synthetic Thread', what: 'decisions' }, timeZone)).toBe(await expected('decisions.expected.md'))
  expect(exportMarkdown(store, { sessionId, what: 'item', itemId: followUp.id as DecisionItemId }, timeZone))
    .toBe((await expected('decisions.expected.md')).split('## D8. ')[1]!.replace(/^/u, '## D8. '))
})

it('exports only live Q&A entries, including pending and dispatched answers', async () => {
  const store = await seeded()
  expect(exportMarkdown(store, { sessionId, title: 'Synthetic Thread', what: 'qa' }, timeZone)).toBe(await expected('qa.expected.md'))
  expect(exportMarkdown(store, { sessionId, what: 'item', itemId: family.id as DecisionItemId }, timeZone))
    .toBe((await expected('qa.expected.md')).replace('# Synthetic Thread: Q&A\n\n', ''))
})

it('exports an empty file and rejects a missing, foreign or unspecified item', async () => {
  const store = await seeded([])
  expect(exportMarkdown(store, { sessionId, what: 'decisions' }, timeZone)).toBe('# Decisions: open decisions\n\nNone.\n')
  expect(exportMarkdown(store, { sessionId, what: 'qa' }, timeZone)).toBe('# Q&A: Q&A\n\nNone.\n')
  expect(() => exportMarkdown(store, { sessionId, what: 'item' }, timeZone)).toThrow('An item export needs itemId.')
  const id = brandString<DecisionItemId>('dui_ffffffffffffffffffffffffffffffff')
  expect(() => exportMarkdown(store, { sessionId, what: 'item', itemId: id }, timeZone)).toThrow(`No item in ${sessionId} has the id ${id}.`)
  const other = { ...items[0]!, sessionId: SessionId('session-two') }
  await putFixtureItem(store, other)
  expect(() => exportMarkdown(store, { sessionId, what: 'item', itemId: other.id }, timeZone)).toThrow(`No item in ${sessionId} has the id ${other.id}.`)
})
