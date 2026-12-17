/** Localize archive request failures from coded Remote results or thrown values. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'

const ARCHIVE_DIAGNOSTICS: readonly string[] = [
  'gateway/bad-request', 'gateway/cancelled', 'gateway/internal', 'gateway/invocation-unavailable',
  'gateway/input-invalid', 'gateway/result-invalid', 'gateway/peer-disposed', 'gateway/service-unavailable',
  'DECISIONS_ARCHIVE_FAILED', 'DECISIONS_INVALID_CONTENT',
]

/** Return the stable code of a Remote failure, including cross-module errors. */
export function archiveFailureCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/**
 * Human action and its item label for an archive failure.
 * @param t - the decisions translator.
 * @param code - coded failure, when the Host supplied one.
 * @param label - item label used by the fallback.
 * @param operation - which operation failed; list loading uses the broader fallback.
 * @returns localized alert text.
 */
export function archiveFailureMessage(t: TranslateNS<'decisions'>, code: string | undefined, label: string, operation: 'archive' | 'load' | 'restore'): string {
  if (code === 'session/not-found') return t('archive.sessionMissing')
  if (code === 'gateway/bad-request' && operation === 'restore') return t('archive.thread')
  if (code === 'DECISIONS_ARCHIVED') return t('archive.refused')
  if (operation !== 'archive') return t('archive.loadError')
  return code !== undefined && ARCHIVE_DIAGNOSTICS.includes(code)
    ? t('archive.failedWithCode', { label, code })
    : t('archive.failed', { label })
}
