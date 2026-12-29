#!/usr/bin/env node
/**
 * Idempotent one-time backfill script for On the Go ≤10-word `summary` fields (storage domain v4 -> v5).
 *
 * Usage:
 *   node scripts/backfill-summaries.mjs --store ~/.dsh/storages/decisions [--backup-dir ~/.dsh-backups] [--model vertex_ai/gemini-4-neon] [--concurrency 16] [--dry-run] [--no-backup]
 *
 * Reads LITELLM_API_KEY and optional LITELLM_BASE_URL from environment (or ~/.dsh/.env).
 */
import { cp, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const MAX_WORDS = 10

function parseArgs(argv) {
  const opts = {
    store: path.join(homedir(), '.dsh', 'storages', 'decisions'),
    backupDir: path.join(homedir(), '.dsh-backups'),
    model: 'vertex_ai/gemini-4-neon',
    baseUrl: process.env.LITELLM_BASE_URL ?? 'https://litellm-proxy.taildb21e0.ts.net/v1',
    concurrency: 16,
    dryRun: false,
    noBackup: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--store') opts.store = argv[++i]
    else if (arg === '--backup-dir') opts.backupDir = argv[++i]
    else if (arg === '--model') opts.model = argv[++i]
    else if (arg === '--base-url') opts.baseUrl = argv[++i]
    else if (arg === '--concurrency') opts.concurrency = Math.max(1, Number(argv[++i]))
    else if (arg === '--dry-run') opts.dryRun = true
    else if (arg === '--no-backup') opts.noBackup = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return opts
}

async function loadEnvFallback() {
  if (process.env.LITELLM_API_KEY) return
  const envPath = path.join(homedir(), '.dsh', '.env')
  if (!existsSync(envPath)) return
  const raw = await readFile(envPath, 'utf8')
  for (const line of raw.split(/\r?\n/u)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/gu, '')
    if (!process.env[key]) process.env[key] = val
  }
}

function normalize(text) {
  return String(text ?? '').replaceAll(/\s+/gu, ' ').trim()
}

function wordCount(text) {
  const clean = normalize(text)
  return clean === '' ? 0 : clean.split(' ').length
}

function cleanModelSummary(raw) {
  return normalize(raw).replace(/^["'`“”]+|["'`“”]+$/gu, '').replace(/\.$/u, '').trim()
}

async function summarizeWithLlm(text, kind, { baseUrl, model, apiKey }) {
  const url = `${baseUrl.replace(/\/+$/u, '')}/chat/completions`
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const strictness = attempt === 1
      ? `Summarize this ${kind} into a punchy headline of at most ${MAX_WORDS} words (preferably 5 to 9 words). Output ONLY the summary with no quotes or markdown.`
      : `STRICT: Your previous summary was too long. Output ONLY a summary of 8 words or fewer. No quotes, no numbering, no markdown.`
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 64,
        reasoning_effort: 'low',
        messages: [
          { role: 'system', content: strictness },
          { role: 'user', content: text.slice(0, 1200) },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 200)}`)
    }
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content ?? ''
    const cleaned = cleanModelSummary(content)
    if (cleaned !== '' && wordCount(cleaned) <= MAX_WORDS) return cleaned
  }
  return normalize(text).split(' ').slice(0, MAX_WORDS).join(' ')
}

async function jsonFilesIn(dir) {
  if (!existsSync(dir)) return []
  const names = await readdir(dir)
  return names.filter(name => name.endsWith('.json')).sort().map(name => path.join(dir, name))
}

async function runPool(items, concurrency, worker) {
  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      await worker(items[index], index)
    }
  })
  await Promise.all(workers)
}

async function main() {
  await loadEnvFallback()
  const opts = parseArgs(process.argv.slice(2))
  const apiKey = process.env.LITELLM_API_KEY?.trim() ?? ''
  if (!existsSync(opts.store)) throw new Error(`Store directory does not exist: ${opts.store}`)

  const files = [
    ...await jsonFilesIn(path.join(opts.store, 'items')),
    ...await jsonFilesIn(path.join(opts.store, 'archive')),
  ]
  const tasks = []
  const parsedByFile = new Map()
  let alreadyValid = 0
  let verbatimCount = 0

  for (const file of files) {
    const envelope = JSON.parse(await readFile(file, 'utf8'))
    const record = envelope.record
    if (!record || (record.kind !== 'decision' && record.kind !== 'qa')) continue
    let changed = envelope.version !== 5
    if (record.kind === 'decision') {
      if (record.summary && wordCount(record.summary) <= MAX_WORDS) {
        alreadyValid += 1
      } else {
        const clean = normalize(record.title)
        if (wordCount(clean) <= MAX_WORDS) {
          record.summary = clean || 'Untitled decision'
          verbatimCount += 1
          changed = true
        } else {
          tasks.push({ target: record, field: 'summary', text: clean, kind: 'decision title', file })
          changed = true
        }
      }
      for (const entry of record.followUps ?? []) {
        if (entry.summary && wordCount(entry.summary) <= MAX_WORDS) {
          alreadyValid += 1
        } else {
          const clean = normalize(entry.question)
          if (clean === '') {
            entry.summary = 'Image question'
            verbatimCount += 1
            changed = true
          } else if (wordCount(clean) <= MAX_WORDS) {
            entry.summary = clean
            verbatimCount += 1
            changed = true
          } else {
            tasks.push({ target: entry, field: 'summary', text: clean, kind: 'follow-up question', file })
            changed = true
          }
        }
      }
    } else if (record.kind === 'qa') {
      for (const entry of record.entries ?? []) {
        if (entry.summary && wordCount(entry.summary) <= MAX_WORDS) {
          alreadyValid += 1
        } else {
          const clean = normalize(entry.question)
          if (clean === '') {
            entry.summary = 'Image question'
            verbatimCount += 1
            changed = true
          } else if (wordCount(clean) <= MAX_WORDS) {
            entry.summary = clean
            verbatimCount += 1
            changed = true
          } else {
            tasks.push({ target: entry, field: 'summary', text: clean, kind: 'user question', file })
            changed = true
          }
        }
      }
    }
    if (changed) {
      envelope.version = 5
      parsedByFile.set(file, envelope)
    }
  }

  console.log(JSON.stringify({
    store: opts.store,
    filesScanned: files.length,
    filesToWrite: parsedByFile.size,
    alreadyValid,
    verbatimFilled: verbatimCount,
    llmTasks: tasks.length,
    model: opts.model,
    dryRun: opts.dryRun,
  }, null, 2))

  if (opts.dryRun) return
  if (tasks.length > 0 && apiKey === '') {
    throw new Error('LITELLM_API_KEY is required to summarize entries over 10 words.')
  }

  if (!opts.noBackup && parsedByFile.size > 0) {
    const stamp = new Date().toISOString().replaceAll(/[:.]/gu, '-')
    const dest = path.join(opts.backupDir, `decisions-v4-${stamp}`)
    await mkdir(opts.backupDir, { recursive: true })
    await cp(opts.store, dest, { recursive: true })
    console.log(`Backed up store to ${dest}`)
  }

  let completed = 0
  let failures = 0
  await runPool(tasks, opts.concurrency, async (task) => {
    try {
      task.target[task.field] = await summarizeWithLlm(task.text, task.kind, {
        baseUrl: opts.baseUrl, model: opts.model, apiKey,
      })
    } catch (error) {
      failures += 1
      console.error(`Failed on ${path.basename(task.file)} (${task.kind}): ${error.message}`)
      task.target[task.field] = normalize(task.text).split(' ').slice(0, MAX_WORDS).join(' ')
    }
    completed += 1
    if (completed % 50 === 0 || completed === tasks.length) {
      console.log(`Summarized ${completed}/${tasks.length} (failures: ${failures})`)
    }
  })

  for (const [file, envelope] of parsedByFile) {
    const tmp = `${file}.tmp-${process.pid}`
    await writeFile(tmp, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8')
    await rename(tmp, file)
  }
  console.log(`Wrote ${parsedByFile.size} updated records (stamped version 5).`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
