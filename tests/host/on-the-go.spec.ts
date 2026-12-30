/** Host tests for On the Go: ≤10-word summary rules, tool rejection, sendChat, and STT transcription. */
import { Buffer } from 'node:buffer'
import { describe, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { familyMarkdown, familyText, type ItemWords } from '../../src/host/markdown.ts'
import { renderItem } from '../../src/host/render.ts'
import { summaryOf } from '../../src/host/summary.ts'
import { checkSummary, displaySummaryOf, MAX_SUMMARY_WORDS, summaryWordCount } from '../../src/host/text-summary.ts'
import { transcribeAudio } from '../../src/host/transcribe.ts'
import { deliveryFixture, thread } from './delivery.fixture.ts'
import { fixture } from './tools-a.fixture.ts'

describe('summary validation and tool enforcement', () => {
  it('counts words, validates explicit summaries, rejects >10-word summaries, and formats display fallbacks', () => {
    expect(summaryWordCount('   ')).toBe(0)
    expect(summaryWordCount('one two   three\nfour')).toBe(4)
    expect(checkSummary('Short title', undefined, 'title')).toEqual({ ok: true, summary: 'Short title' })
    expect(checkSummary('', undefined, 'question')).toEqual({ ok: true, summary: 'Image question' })
    expect(checkSummary('one two three four five six seven eight nine ten eleven', undefined, 'title', { allowPending: true }))
      .toEqual({ ok: true, summary: undefined })
    expect(checkSummary('one two three four five six seven eight nine ten eleven', undefined, 'title'))
      .toEqual({ ok: false, message: `title has 11 words (more than ${MAX_SUMMARY_WORDS}); provide a summary of ${MAX_SUMMARY_WORDS} words or fewer.` })
    expect(checkSummary('Short', '   ', 'title')).toEqual({ ok: false, message: 'summary cannot be empty.' })
    expect(checkSummary('Short', 'one two three four five six seven eight nine ten eleven', 'title'))
      .toEqual({ ok: false, message: `summary has 11 words; over-length summaries over ${MAX_SUMMARY_WORDS} words are rejected.` })
    expect(checkSummary('Long', 'Crisp headline here', 'title')).toEqual({ ok: true, summary: 'Crisp headline here' })

    expect(displaySummaryOf('Long title', 'Stored summary')).toBe('Stored summary')
    expect(displaySummaryOf('   ')).toBe('Image question')
    expect(displaySummaryOf('Short title here')).toBe('Short title here')
    expect(displaySummaryOf('one two three four five six seven eight nine ten eleven twelve'))
      .toBe('one two three four five six seven eight nine ten…')
  })

  it('rejects missing or over-length summaries on raise_decision, revise_decision, record_question, and answer_question', async () => {
    const f = await fixture()
    const agent = (await f.ctx.agents.create({ sessionId: SessionId('root-otg') })).agent
    await f.store.enable(agent.id, 'skill')
    const eleven = 'one two three four five six seven eight nine ten eleven'
    const baseDecision = {
      context: 'Context.',
      options: [{ text: 'Option A' }, { text: 'Option B' }],
      recommendation: { option: 'A', reason: 'Best.' },
    }

    await expect(f.run('raise_decision', { title: eleven, ...baseDecision }, agent))
      .rejects.toThrow(/more than 10/u)
    await expect(f.run('raise_decision', { title: 'Short', summary: eleven, ...baseDecision }, agent))
      .rejects.toThrow(/over-length summaries over 10 words are rejected/u)

    await f.run('raise_decision', { title: eleven, summary: 'Clean up old worktree?', ...baseDecision }, agent)
    const raised = f.store.items(agent.id)[0]!
    expect(raised.kind === 'decision' && raised.summary).toBe('Clean up old worktree?')

    await expect(f.run('revise_decision', { id: 'D1', title: eleven }, agent))
      .rejects.toThrow(/more than 10/u)
    await f.run('revise_decision', { id: 'D1', title: eleven, summary: 'Updated short summary' }, agent)
    expect((f.store.item(raised.id) as { summary?: string }).summary).toBe('Updated short summary')
    await f.run('revise_decision', { id: 'D1', title: 'Short revised title' }, agent)
    expect((f.store.item(raised.id) as { summary?: string }).summary).toBe('Short revised title')
    await f.run('revise_decision', { id: 'D1', summary: 'Summary only update' }, agent)
    expect((f.store.item(raised.id) as { summary?: string }).summary).toBe('Summary only update')

    // Direct store raise with >10-word title without summary leaves summary undefined, and rewriting it exercises contentOf without summary.
    const longDirect = await f.store.raiseDecision(agent.id, { title: eleven, ...baseDecision }, {})
    expect(longDirect.summary).toBeUndefined()
    await f.store.rewriteDecision(longDirect.id, { context: 'Updated.' }, {})
    const longQa = await f.store.askQuestion(agent.id, { question: eleven, askedIn: 'view' })
    expect(longQa.entries[0]?.summary).toBeUndefined()
    expect(summaryOf(longQa, f.store.threadOrDefault(agent.id)).summary).toBeUndefined()
    const importedSession = SessionId('import-otg')
    await f.store.importThread({
      sessionId: importedSession,
      next: { decision: 2, qa: 2, log: 1 },
      decisions: [],
      questions: [{
        number: 1,
        entries: [
          { index: 0, question: eleven, summary: 'Imported short' },
          { index: 1, question: eleven },
        ],
      }],
      legacy: { migratedAt: '2026-12-28T20:00:00.000Z' },
    })
    const importedQa = f.store.items(importedSession)[0]!
    expect(importedQa.kind === 'qa' && importedQa.entries.map(e => e.summary)).toEqual(['Imported short', undefined])

    const askedAt = '2026-12-28T14:00:00-08:00'
    await expect(f.run('record_question', { words: eleven, asked_at: askedAt }, agent))
      .rejects.toThrow(/more than 10/u)
    await expect(f.run('record_question', { words: 'Short?', summary: eleven, asked_at: askedAt }, agent))
      .rejects.toThrow(/over-length summaries over 10 words are rejected/u)
    await f.run('record_question', { words: eleven, summary: 'Summarize long question', asked_at: askedAt, answer: 'Yes.' }, agent)
    const qa = f.store.items(agent.id).findLast(item => item.kind === 'qa')!
    expect(qa.kind === 'qa' && qa.entries[0]?.summary).toBe('Summarize long question')

    // UI-submitted >10-word follow-up has no summary yet; answer_question requires a <=10-word summary.
    await f.store.addFollowUp(raised.id, { question: eleven, askedIn: 'view' })
    await expect(f.run('answer_question', { id: 'D1.1', answer: 'Answered.' }, agent))
      .rejects.toThrow(/more than 10/u)
    await expect(f.run('answer_question', { id: 'D1.1', summary: eleven, answer: 'Answered.' }, agent))
      .rejects.toThrow(/over-length summaries over 10 words are rejected/u)
    await f.run('answer_question', { id: 'D1.1', summary: 'Follow-up summary', answer: 'Answered.' }, agent)
    const updated = f.store.item(raised.id)
    expect(updated?.kind === 'decision' && updated.followUps[0]?.summary).toBe('Follow-up summary')

    // Store-level validator also refuses empty or >10-word explicit summary.
    await expect(f.store.raiseDecision(agent.id, { title: 'Short', summary: '  ', ...baseDecision }, {}))
      .rejects.toThrow(/The summary is empty/u)
    await expect(f.store.raiseDecision(agent.id, { title: 'Short', summary: eleven, ...baseDecision }, {}))
      .rejects.toThrow(/must be 10 words or fewer/u)
  })
})

describe('sendChat Remote', () => {
  it('delivers direct chat text without QA wrapping, handles archived threads, and fails when undelivered', async () => {
    const f = await deliveryFixture()
    const sent = await f.service.sendChat({ sessionId: thread, text: 'Please rebase on main.', from: 'view', clientTimeZone: 'America/Los_Angeles' })
    expect(sent).toEqual({ outcome: 'sent' })
    await f.settle()
    expect(f.model.userTexts()).toEqual(['Please rebase on main.'])

    f.archived.push(thread)
    expect(await f.service.sendChat({ sessionId: thread, text: 'Hello', from: 'page' })).toEqual({ outcome: 'archived' })

    const failing = await deliveryFixture()
    const controller = Reflect.get(failing.ctx.decisions, 'delivery') as { ready: () => { prompt: ReturnType<typeof vi.fn> } }
    vi.spyOn(controller.ready(), 'prompt').mockRejectedValueOnce(new Error('nope'))
    await expect(failing.service.sendChat({ sessionId: thread, text: 'Hello', from: 'view' }))
      .rejects.toMatchObject({ code: 'decisions/not-delivered' })
  })
})

describe('transcribeAudio and decisions/transcribe Remote', () => {
  const sample = Buffer.from('fake-audio-bytes').toString('base64')
  const baseOpts = {
    model: 'mistral/voxtral-mini-latest',
    baseUrl: 'https://litellm.example/v1/',
    apiKeyEnv: 'TEST_STT_KEY',
    timeoutMs: 5000,
    maxAudioBytes: 1024,
    env: { TEST_STT_KEY: 'secret-token' },
  }

  it('posts multipart audio and returns trimmed text', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const form = init?.body as FormData
      expect(form.get('model')).toBe('mistral/voxtral-mini-latest')
      expect(form.get('language')).toBe('en')
      return new Response(JSON.stringify({ text: '  Ship Option A now.  ' }), { status: 200 })
    }) as unknown as typeof fetch
    const result = await transcribeAudio({ audioBase64: sample, mimeType: 'audio/mp4; codecs=mp4a', language: 'en' }, { ...baseOpts, fetchImpl })
    expect(result).toEqual({ text: 'Ship Option A now.' })
    expect(fetchImpl).toHaveBeenCalledOnce()

    // Fallback extension for unknown audio/* subtype, omitted language, and default global fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ text: 'Ok' }), { status: 200 }))
    try {
      expect(await transcribeAudio({ audioBase64: sample, mimeType: 'audio/flac' }, baseOpts)).toEqual({ text: 'Ok' })
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('rejects bad MIME types, empty clips, oversized clips, missing API keys, network/HTTP/JSON/shape errors', async () => {
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'text/plain' }, baseOpts)).rejects.toMatchObject({ code: 'gateway/bad-request' })
    await expect(transcribeAudio({ audioBase64: '', mimeType: 'audio/webm' }, baseOpts)).rejects.toMatchObject({ code: 'gateway/bad-request' })
    await expect(transcribeAudio({ audioBase64: Buffer.alloc(2048).toString('base64'), mimeType: 'audio/webm' }, baseOpts))
      .rejects.toMatchObject({ code: 'gateway/bad-request' })
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...baseOpts, env: {} }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    const netFail = vi.fn(async () => { throw new Error('ECONNREFUSED') }) as unknown as typeof fetch
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...baseOpts, fetchImpl: netFail }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    const httpFail = vi.fn(async () => new Response('upstream bad', { status: 502 })) as unknown as typeof fetch
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...baseOpts, fetchImpl: httpFail }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    const httpEmpty = vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...baseOpts, fetchImpl: httpEmpty }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    const badJson = vi.fn(async () => new Response('not-json', { status: 200 })) as unknown as typeof fetch
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...baseOpts, fetchImpl: badJson }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    const noText = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as unknown as typeof fetch
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...baseOpts, fetchImpl: noText }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    const http400 = vi.fn(async () => new Response('invalid audio', { status: 400 })) as unknown as typeof fetch
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, {
      ...baseOpts, fallbackModels: ['openai/gpt-4o-mini-transcribe'], fetchImpl: http400,
    })).rejects.toMatchObject({ code: 'gateway/internal' })
    expect(http400).toHaveBeenCalledOnce()
  })

  it('falls back across models on 402/429/5xx/network errors with cooldown and recovery', async () => {
    let clock = 1_000_000
    const cooldowns = new Map<string, number>()
    const logs: string[] = []
    const attempted: string[] = []
    let mistralMode: '402' | '429' | '503' | 'net' | 'ok' = '402'
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = String((init?.body as FormData).get('model'))
      attempted.push(model)
      if (model === 'mistral/voxtral-mini-latest') {
        if (mistralMode === '402') return new Response('budget exhausted', { status: 402 })
        if (mistralMode === '429') return new Response('rate limited', { status: 429 })
        if (mistralMode === '503') return new Response('unavailable', { status: 503 })
        if (mistralMode === 'net') throw new Error('ECONNRESET')
      }
      return new Response(JSON.stringify({ text: `from:${model}` }), { status: 200 })
    }) as unknown as typeof fetch
    const opts = {
      ...baseOpts,
      fallbackModels: ['mistral/voxtral-mini-latest', 'openai/gpt-4o-mini-transcribe'],
      cooldowns,
      quotaCooldownMs: 900_000,
      transientCooldownMs: 60_000,
      now: () => clock,
      log: (m: string) => { logs.push(m) },
      fetchImpl,
    }

    // 402 triggers fallback and 15-min quota cooldown
    expect(await transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, opts)).toEqual({ text: 'from:openai/gpt-4o-mini-transcribe' })
    expect(attempted).toEqual(['mistral/voxtral-mini-latest', 'openai/gpt-4o-mini-transcribe'])
    expect(logs.at(-1)).toContain('cooling down 900s')

    // During cooldown, primary is skipped directly
    clock += 300_000
    attempted.length = 0
    expect(await transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, opts)).toEqual({ text: 'from:openai/gpt-4o-mini-transcribe' })
    expect(attempted).toEqual(['openai/gpt-4o-mini-transcribe'])

    // After cooldown expires, primary is retried; 429 sets 60s transient cooldown
    clock += 600_001
    mistralMode = '429'
    attempted.length = 0
    expect(await transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, opts)).toEqual({ text: 'from:openai/gpt-4o-mini-transcribe' })
    expect(attempted).toEqual(['mistral/voxtral-mini-latest', 'openai/gpt-4o-mini-transcribe'])
    expect(logs.at(-1)).toContain('cooling down 60s')

    // After 60s, primary recovers and clears cooldown
    clock += 60_001
    mistralMode = 'ok'
    attempted.length = 0
    expect(await transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, opts)).toEqual({ text: 'from:mistral/voxtral-mini-latest' })
    expect(attempted).toEqual(['mistral/voxtral-mini-latest'])
    expect(cooldowns.has('mistral/voxtral-mini-latest')).toBe(false)

    // Zero-ms cooldown still falls back without cooldown note
    mistralMode = 'net'
    attempted.length = 0
    expect(await transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, {
      ...opts, transientCooldownMs: 0,
    })).toEqual({ text: 'from:openai/gpt-4o-mini-transcribe' })
    expect(attempted).toEqual(['mistral/voxtral-mini-latest', 'openai/gpt-4o-mini-transcribe'])
    expect(logs.at(-1)).not.toContain('cooling down')

    // When primary is cooled down and fallback fails, cooled primary is tried as last resort
    mistralMode = '503'
    await transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, opts)
    const allFail = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      attempted.push(String((init?.body as FormData).get('model')))
      return new Response('still down', { status: 503 })
    }) as unknown as typeof fetch
    attempted.length = 0
    await expect(transcribeAudio({ audioBase64: sample, mimeType: 'audio/webm' }, { ...opts, fetchImpl: allFail }))
      .rejects.toMatchObject({ code: 'gateway/internal' })
    expect(attempted).toEqual(['openai/gpt-4o-mini-transcribe', 'mistral/voxtral-mini-latest'])
  })

  it('wires Decisions.transcribe Remote method through config', async () => {
    const f = await deliveryFixture()
    const prevKey = process.env.LITELLM_API_KEY
    const prevUrl = process.env.LITELLM_BASE_URL
    process.env.LITELLM_API_KEY = ''
    delete process.env.LITELLM_BASE_URL
    try {
      await expect(f.service.transcribe({ audioBase64: sample, mimeType: 'audio/webm' }))
        .rejects.toMatchObject({ code: 'gateway/internal' })
      process.env.LITELLM_BASE_URL = 'https://env.example/v1'
      await expect(f.service.transcribe({ audioBase64: sample, mimeType: 'audio/webm' }))
        .rejects.toMatchObject({ code: 'gateway/internal' })
    } finally {
      if (prevKey === undefined) delete process.env.LITELLM_API_KEY
      else process.env.LITELLM_API_KEY = prevKey
      if (prevUrl === undefined) delete process.env.LITELLM_BASE_URL
      else process.env.LITELLM_BASE_URL = prevUrl
    }
    Reflect.set(f.service, 'config', { ...Reflect.get(f.service, 'config') as object, sttBaseUrl: 'https://cfg.example/v1', sttApiKeyEnv: 'MISSING_STT_ENV' })
    await expect(f.service.transcribe({ audioBase64: sample, mimeType: 'audio/webm' }))
      .rejects.toMatchObject({ code: 'gateway/internal' })

    // Exercise Host logger wiring on STT fallback/failure
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('quota', { status: 402 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: 'Fallback ok' }), { status: 200 }))
    Reflect.set(f.service, 'config', { ...Reflect.get(f.service, 'config') as object, sttBaseUrl: 'https://cfg.example/v1', sttApiKeyEnv: 'TEST_DECISIONS_STT_KEY' })
    process.env.TEST_DECISIONS_STT_KEY = 'secret-token'
    try {
      expect(await f.service.transcribe({ audioBase64: sample, mimeType: 'audio/webm' })).toEqual({ text: 'Fallback ok' })
    } finally {
      delete process.env.TEST_DECISIONS_STT_KEY
      fetchSpy.mockRestore()
    }
  })
})

describe('root-answer drop and auto-drop of Q&A families', () => {
  const words: ItemWords = {
    comment: 'Comment.', context: 'Context.', options: 'Options.', draftReply: 'Draft reply.',
    followUps: 'Follow-ups.', recommendation: 'Recommendation.',
    question: (label, time) => `${label ?? 'Q'} (${time}).`,
    answer: 'A.', pending: '_Waiting_', dispatched: th => `_Dispatched to ${th}_`,
    origin: o => `from ${o.thread} ${o.label}`, time: iso => iso,
    commentDate: d => d, commentUrl: u => u,
  }

  it('drops root answer while follow-ups live, then auto-drops the family once all follow-ups are dropped (and in reverse order)', async () => {
    const f = await deliveryFixture()
    const d = await f.store.raiseDecision(thread, {
      title: 'D1', context: 'c', options: [{ text: 'A' }, { text: 'B' }], recommendation: { option: 'A', reason: 'r' },
    }, {})
    await expect(f.store.dropAnswer(d.id, 'user', 0)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })

    const unanswered = await f.store.askQuestion(thread, { question: 'Unanswered?', askedIn: 'view' })
    await expect(f.store.dropAnswer(unanswered.id, 'user', 0)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })
    await expect(f.store.dropAnswer(unanswered.id, 'user', 1)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })

    // Order 1: drop root answer first while follow-up lives -> root answer dropped, family stays live; then drop follow-up -> family auto-drops.
    const qa1 = await f.store.askQuestion(thread, { question: 'Q1?', askedIn: 'view', answer: 'Root answer 1.' })
    await f.store.addFollowUp(qa1.id, { question: 'Q1.1?', askedIn: 'view', answer: 'Follow-up answer.' })
    const afterRootDrop = await f.service.drop({ itemId: qa1.id, entryIndex: 0, answerOnly: true })
    expect(afterRootDrop.kind === 'qa' && afterRootDrop.state).toBe('live')
    expect(afterRootDrop.kind === 'qa' && afterRootDrop.entries[0]?.dropped).toBeTruthy()
    // Idempotent second answerOnly drop on already-dropped root answer
    const again = await f.store.dropAnswer(qa1.id, 'user', 0)
    expect(again.kind === 'qa' && again.state).toBe('live')
    // Markdown hides dropped root answer while keeping root question; render shows "Answer dropped"
    const md = familyMarkdown(afterRootDrop as never, 'Q2', words)
    expect(md[0]?.answerHidden).toBe(true)
    expect(familyText(md)).not.toContain('Root answer 1.')
    expect(renderItem(afterRootDrop, f.store.threadOrDefault(thread), 'UTC')).toContain('Answer dropped')
    // RestoreAnswer restores a dropped root answer, then drop again
    const restoredRoot = await f.store.restoreAnswer(qa1.id)
    expect(restoredRoot.kind === 'qa' && restoredRoot.entries[0]?.dropped).toBeUndefined()
    await f.store.dropAnswer(qa1.id, 'user', 0)
    // Dropping the last live follow-up now auto-drops the entire family
    const autoDropped = await f.service.drop({ itemId: qa1.id, entryIndex: 1 })
    expect(autoDropped.kind === 'qa' && autoDropped.state).toBe('dropped')
    expect(f.store.item(qa1.id)).toBeUndefined()

    // Order 2: drop only follow-up first, then drop root answer -> auto-drops family immediately
    const qa2 = await f.store.askQuestion(thread, { question: 'Q2?', askedIn: 'view', answer: 'Root answer 2.' })
    await f.store.addFollowUp(qa2.id, { question: 'Q2.1?', askedIn: 'view', answer: 'F2.' })
    const afterFu = await f.store.drop(qa2.id, 'user', 1)
    expect(afterFu.kind === 'qa' && afterFu.state).toBe('live')
    const autoDropped2 = await f.store.dropAnswer(qa2.id, 'user', 0)
    expect(autoDropped2.kind === 'qa' && autoDropped2.state).toBe('dropped')
    expect(f.store.item(qa2.id)).toBeUndefined()

    // Order 3: archived root answer + drop last follow-up -> auto-drops family
    const qa3 = await f.store.askQuestion(thread, { question: 'Q3?', askedIn: 'view', answer: 'Root answer 3.' })
    await f.store.addFollowUp(qa3.id, { question: 'Q3.1?', askedIn: 'view', answer: 'F3.' })
    await f.store.archiveEntry(qa3.id, 0, qa3.entries[0]!.answeredAt)
    const autoDropped3 = await f.store.drop(qa3.id, 'user', 1)
    expect(autoDropped3.kind === 'qa' && autoDropped3.state).toBe('dropped')

    // Drop on already-archived/dropped family returns unchanged
    expect(await f.store.dropAnswer(qa3.id, 'user', 0)).toMatchObject({ state: 'dropped' })
  })
})
