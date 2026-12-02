/** The one writer of an item's Markdown: its pieces, the old file layout, and text a person typed written verbatim. */
import { SessionId } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import {
  decisionMarkdown, decisionText, draftReplies, entryMarkdown, familyMarkdown, familyText, joined, verbatim, withoutHeadings,
  type ItemWords,
} from '../../src/host/markdown.ts'
import { formatInstant } from '../../src/host/time.ts'
import type { DecisionItemId, DecisionRecord, QaEntry, QaFamilyRecord } from '../../src/host/types.ts'

const words: ItemWords = {
  comment: 'Comment.', context: 'Context.', options: 'Options.', draftReply: 'Draft reply.', followUps: 'Follow-ups.',
  recommendation: 'Recommendation.',
  question: (label, time) => `${label ?? 'Q'} (${time}).`,
  answer: 'A.',
  pending: 'Not answered yet.',
  dispatched: thread => `Dispatched to ${thread}.`,
  origin: origin => `relayed from ${origin.thread} ${origin.label}`,
  time: instant => formatInstant(instant, 'America/Los_Angeles', '2026-11-29T00:00:00.000Z'),
  commentDate: date => date,
  commentUrl: url => url,
}
const TIME = 'Nov 28, 3:00 AM PST'

function followUp(index: number, overrides: Partial<QaEntry> = {}): QaEntry {
  return { index, question: `Question ${index}?`, askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'view', ...overrides }
}

function decision(overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    kind: 'decision', id: 'dui_8' as DecisionItemId, sessionId: SessionId('session-one'), number: 8, revision: 1, title: 'Which registry?',
    context: 'We need one.', options: [{ letter: 'A', text: 'GitHub' }, { letter: 'B', text: 'Artifact Registry' }],
    recommendation: { option: 'B', reason: 'It is cheaper.' }, followUps: [], state: 'open', answers: [], links: {},
    raisedAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z', history: [], ...overrides,
  }
}

it('gives a decision in file order: heading, comment, context, options, drafts, follow-ups, recommendation', () => {
  const item = decision({
    comment: { author: 'Rin', date: 'Nov 27', url: 'https://example.com/c/1', text: 'Please decide.' },
    options: [{ letter: 'A', text: 'GitHub', draftReply: 'Will do.' }, { letter: 'B', text: 'Two\nlines\n\nand a paragraph', draftReply: 'Later.' }],
    followUps: [
      followUp(1, { answer: 'Yes.' }), followUp(2), followUp(3, { dispatchedTo: 'Billing', origin: { thread: 'Big', label: 'Q2' } }),
      followUp(4, { dropped: { at: '2026-11-28T12:00:00.000Z', by: 'user' } }),
    ],
  })
  const markdown = decisionMarkdown(item, 'D8', words)
  expect(markdown).toEqual({
    heading: '## D8. Which registry?',
    comment: '**Comment.** [Rin, Nov 27](<https://example.com/c/1>): Please decide.',
    context: '**Context.** We need one.',
    options: '**Options.**\n- (A) GitHub\n- (B) Two\n  lines\n\n  and a paragraph',
    drafts: '**Draft reply.**\n- (A) Will do.\n- (B) Later.',
    followUpsLabel: '**Follow-ups.**',
    followUps: [
      { index: 1, question: `**Q (${TIME}).** Question 1?`, answer: '**A.** Yes.' },
      { index: 2, question: `**Q (${TIME}).** Question 2?`, answer: '**A.** Not answered yet.' },
      { index: 3, question: `**Q (${TIME}; relayed from Big Q2).** Question 3?`, answer: '**A.** Dispatched to Billing.' },
    ],
    recommendation: '**Recommendation.** (B): It is cheaper.',
  })
  expect(decisionText(markdown).split('\n\n').slice(0, 2)).toEqual([markdown.heading, markdown.comment])
  expect(decisionText(markdown)).toContain(`- (B) Later.\n\n**Follow-ups.**\n\n**Q (${TIME}).** Question 1?\n\n**A.** Yes.`)
  const bare = decisionMarkdown(decision(), 'D8', words)
  expect([bare.comment, bare.drafts, bare.followUps]).toEqual([undefined, undefined, []])
  expect(decisionText(bare))
    .toBe('## D8. Which registry?\n\n**Context.** We need one.\n\n**Options.**\n- (A) GitHub\n- (B) Artifact Registry\n\n**Recommendation.** (B): It is cheaper.')
})

it('writes a comment source that is not a link as text, and keeps its author, date and URL from being read as Markdown', () => {
  const item = decision({ comment: { author: 'a*n*a', date: '[Nov]', url: 'javascript:alert(1)<x>', text: 'Hm.' } })
  expect(decisionMarkdown(item, 'D8', { ...words, commentUrl: () => undefined }).comment)
    .toBe('**Comment.** a\\*n\\*a, \\[Nov\\] (javascript:alert(1)\\<x\\>): Hm.')
  expect(decisionMarkdown(decision({ comment: { author: 'Rin', date: 'Nov 27', url: 'https://x.test/a>b<c', text: 'Hm.' } }), 'D8', words).comment)
    .toBe('**Comment.** [Rin, Nov 27](<https://x.test/a%3Eb%3Cc>): Hm.')
})

it('runs one draft reply on after its label, lists several, and names the options of a shared draft once', () => {
  const draft = (text: string, ...letters: string[]): string | undefined => decisionMarkdown(decision({
    options: ['A', 'B', 'C', 'D'].map(letter => ({ letter, text: letter, ...letters.includes(letter) ? { draftReply: text } : {} })),
  }), 'D8', words).drafts
  expect(draft('Done.', 'A')).toBe('**Draft reply.** (A) Done.')
  expect(draft('# Note\n\n> Done.', 'A', 'B')).toBe('**Draft reply.** (A) and (B): **Note**\n\n> Done.')
  expect(draft('Done.', 'A', 'B', 'D')).toBe('**Draft reply.** (A), (B) and (D): Done.')
  expect(draft('For (A), (B) and (C); posts now.\n\n> Done.', 'A', 'B', 'C')).toBe('**Draft reply.** For (A), (B) and (C); posts now.\n\n> Done.')
  expect(draft('(A) and (B), root: Hi.', 'A', 'B')).toBe('**Draft reply.** (A) and (B), root: Hi.')
  const item = decision({ options: [
    { letter: 'A', text: 'a', draftReply: 'Same.' }, { letter: 'B', text: 'b', draftReply: 'Other.' },
    { letter: 'C', text: 'c', draftReply: 'Same.' }, { letter: 'D', text: 'd', draftReply: 'Same.' },
    { letter: 'E', text: 'e', draftReply: '(E) and (F), root: Hi.\n\nMore.' }, { letter: 'F', text: 'f', draftReply: '(E) and (F), root: Hi.\n\nMore.' },
    { letter: 'G', text: 'g' },
  ] })
  expect(draftReplies(item)).toEqual([
    { letters: ['A', 'C', 'D'], text: 'Same.' }, { letters: ['B'], text: 'Other.' },
    { letters: ['E', 'F'], text: '(E) and (F), root: Hi.\n\nMore.' },
  ])
  expect(decisionMarkdown(item, 'D8', words).drafts)
    .toBe('**Draft reply.**\n- (A), (C) and (D): Same.\n- (B) Other.\n- (E) and (F), root: Hi.\n\n  More.')
})

it('writes a heading inside an item\'s text as a bold line, and leaves fenced code alone', () => {
  expect(withoutHeadings('# One\ntext\n## **Two** ##\n# ****\n###\n```\n# code\n```\n~~~\n## code\n~~~\n#not a heading'))
    .toBe('**One**\ntext\n**Two**\n\n###\n```\n# code\n```\n~~~\n## code\n~~~\n#not a heading')
})

it('labels a family\'s questions, leaves out dropped ones, and names the family\'s origin on its first question', () => {
  const family: QaFamilyRecord = {
    kind: 'qa', id: 'dui_q3' as DecisionItemId, sessionId: SessionId('session-one'), number: 3, state: 'live',
    links: { origin: { thread: 'Big', label: 'Q9' } }, raisedAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z', history: [],
    entries: [followUp(0, { answer: '# Title\nYes.' }), followUp(1, { dropped: { at: 'x', by: 'user' } }), followUp(2)],
  }
  const entries = familyMarkdown(family, 'Q3', words)
  expect(entries).toEqual([
    { index: 0, question: `**Q3 (${TIME}; relayed from Big Q9).** Question 0?`, answer: '**A.** **Title**\nYes.' },
    { index: 2, question: `**Q3.2 (${TIME}).** Question 2?`, answer: '**A.** Not answered yet.' },
  ])
  expect(familyText(entries)).toBe(entries.flatMap(entry => [entry.question, entry.answer]).join('\n\n'))
  expect(entryMarkdown(followUp(4), 'Q3.4', words).question).toBe(`**Q3.4 (${TIME}).** Question 4?`)
  expect(joined(['a', undefined, 'b'])).toBe('a\n\nb')
})

it('writes what a person typed so that Markdown shows it as typed', () => {
  expect([
    'Does *args or **kwargs** work', 'a_b_c and __init__', 'is x<y>z ok, <b>tag</b>', 'cost $5 to $10', '~~no~~ [l](u)?',
    '# of pods > 3 & 1. first?', 'use `code` and a \\ slash', 'a | b', '- not a list', '+ plus', '= rule', '12) twelve', '7. seven', '#tag stays', '> quote',
  ].map(verbatim)).toEqual([
    'Does \\*args or \\*\\*kwargs\\*\\* work', 'a\\_b\\_c and \\_\\_init\\_\\_', 'is x\\<y\\>z ok, \\<b\\>tag\\</b\\>', 'cost \\$5 to \\$10',
    '\\~\\~no\\~\\~ \\[l\\](u)?', '\\# of pods \\> 3 \\& 1. first?', 'use \\`code\\` and a \\\\ slash', 'a \\| b', '\\- not a list', '\\+ plus', '\\= rule',
    '12\\) twelve', '7\\. seven', '#tag stays', '\\> quote',
  ])
  expect(verbatim('  first line\r\n- second\n\n\n   # third\n1. fourth  \n')).toBe('first line\\\n\\- second\n\n\n\\# third\\\n1\\. fourth')
})

it('writes a typed question verbatim and an imported one as the old file\'s Markdown', () => {
  const typed = '# of **pods** > 3?'
  expect(entryMarkdown(followUp(1, { question: typed }), undefined, words).question).toBe(`**Q (${TIME}).** \\# of \\*\\*pods\\*\\* \\> 3?`)
  expect(entryMarkdown(followUp(1, { question: typed, askedIn: 'chat' }), 'Q1', words).question).toBe(`**Q1 (${TIME}).** \\# of \\*\\*pods\\*\\* \\> 3?`)
  expect(entryMarkdown(followUp(1, { question: typed, askedIn: 'import' }), 'Q1', words).question).toBe(`**Q1 (${TIME}).** **of **pods** > 3?**`)
})
