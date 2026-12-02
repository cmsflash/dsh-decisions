// @vitest-environment jsdom
/** Typed words are shown as typed, and titles with Markdown marks as written. */
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { DecisionsActions } from '../../src/client/contract.ts'
import { DecisionItem } from '../../src/client/decisions/DecisionItem.tsx'
import { IDLE_ITEM } from '../../src/client/decisions/view-store.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { QaFamily } from '../../src/client/qa/QaFamily.tsx'
import { itemMarkdownLabels } from '../../src/client/shared/ItemMarkdown.tsx'
import { answeredEntries, decisionWords, qaWords } from '../../src/client/shared/words.ts'
import { qaEntry, qaFamily } from './qa-view-fixtures.client.ts'
import { decision, followUp } from './view-read-fixtures.client.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const t = makeTranslate(dictionaries.en)
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })

/** The strings the review typed into a follow-up box, and the marks Markdown reads in them. */
const TYPED = [
  'Does *args or **kwargs** work with a_b_c and __init__, is x<y>z ok, <b>tag</b>, cost $5 to $10, ~~no~~ [l](u)?',
  '# of pods > 3 & 1. first?',
  '**kwargs**', '__init__', '$5 to $10', '~~no~~', '[l](u)', '# heading', '<tag>', 'use `code` here',
]

function item(overrides: Partial<DecisionRecord> = {}) {
  return render(
    <DecisionItem item={decision(8, overrides)} label="D8" t={t} labels={labels} from="view" ui={IDLE_ITEM} onUi={() => {}}
      requests={{} as DecisionsActions} onEmptyArchive={() => {}} />,
  )
}

function family(record: QaFamilyRecord) {
  return render(<QaFamily item={record} label="Q1" t={t} labels={labels} actions={{} as DecisionsActions} onEmptyArchive={() => {}} />)
}

it.each(TYPED)('shows a follow-up question exactly as it was typed: %s', (typed) => {
  item({ followUps: [followUp(1, { question: typed, answer: 'Yes.' })] })
  const paragraph = document.querySelector('[data-follow-up="1"] p')!
  expect(paragraph.textContent.slice(paragraph.querySelector('strong')!.textContent.length + 1)).toBe(typed)
  expect(paragraph.querySelector('strong ~ *')).toBeNull()
})

it.each(TYPED)('shows a question of the Q&A view exactly as it was typed: %s', (typed) => {
  family(qaFamily(1, { entries: [qaEntry(0, { question: typed, askedIn: 'view' })] }))
  const paragraph = document.querySelector('[data-qa-entry="Q1"] p')!
  expect(paragraph.textContent.slice(paragraph.querySelector('strong')!.textContent.length + 1)).toBe(typed)
  expect(paragraph.querySelectorAll('*')).toHaveLength(1)
})

it('keeps the line breaks of a typed question, and renders an imported question as the file\'s Markdown', () => {
  family(qaFamily(1, { entries: [
    qaEntry(0, { question: 'First line\n- not a list\n\nSecond paragraph' }), qaEntry(1, { question: 'What is **ISTIO**?', askedIn: 'import' }),
  ] }))
  const typed = document.querySelector('[data-qa-entry="Q1"]')!
  expect(typed.querySelector('ul')).toBeNull()
  expect(typed.querySelectorAll('br')).toHaveLength(1)
  expect([...typed.querySelectorAll('p')].slice(0, 2).map(paragraph => paragraph.textContent.replace(/^Q1 \(.+?\)\. /u, '')))
    .toEqual(['First line\n- not a list', 'Second paragraph'])
  expect(document.querySelector('[data-qa-entry="Q1.1"] p')!.querySelectorAll('strong')).toHaveLength(2)
})

it('keeps a thread title with Markdown marks as it is written, in an origin and in a dispatched answer', () => {
  const words = decisionWords(t)
  expect(words.origin({ thread: 'Atlas *rollout*', label: 'Q10' })).toBe('relayed from Atlas \\*rollout\\* Q10')
  expect(words.dispatched('Billing [2]')).toBe('Dispatched to "Billing \\[2\\]".')
  expect(qaWords(t).dispatched('Billing [2]')).toBe('Dispatched to "Billing \\[2\\]".')
  expect([words.pending, qaWords(t).pending]).toEqual(['', ''])
  expect([...answeredEntries([followUp(1), followUp(2, { answer: 'Yes.' }), followUp(3, { dispatchedTo: 'Billing' })])]).toEqual([2, 3])
  expect(words.commentUrl('https://example.test/a b')).toBe('https://example.test/a%20b')
  expect(words.commentUrl('javascript:alert(1)')).toBeUndefined()
})
