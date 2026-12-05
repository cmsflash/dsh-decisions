/** Browser-persisted text drafts for inline inputs across views and pages. */
import { useCallback, useState } from 'react'

const DRAFT_KEY_PREFIX = 'dsh.decisions.draft.v1.'

/**
 * Read one saved draft from browser storage.
 * @param key - storage suffix identifying the input.
 * @returns the saved text, or empty when absent or storage is unavailable.
 */
export function readDraft(key: string): string {
  try {
    return localStorage.getItem(`${DRAFT_KEY_PREFIX}${key}`) ?? ''
  } catch {
    return ''
  }
}

/**
 * Save one draft to browser storage; an empty draft removes the entry.
 * @param key - storage suffix identifying the input.
 * @param text - the text to store.
 */
export function writeDraft(key: string, text: string): void {
  const storageKey = `${DRAFT_KEY_PREFIX}${key}`
  try {
    if (text === '') localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, text)
  } catch {
    // A refused write loses only the saved copy; the open input keeps the text.
  }
}

/**
 * React state mirrored to browser storage for one input key.
 * @param key - storage suffix identifying the input.
 * @returns the current text and a setter that updates state and storage together.
 */
export function usePersistedDraft(key: string): readonly [string, (next: string) => void] {
  const [text, setText] = useState(() => readDraft(key))
  const [trackedKey, setTrackedKey] = useState(key)
  if (trackedKey !== key) {
    setTrackedKey(key)
    setText(readDraft(key))
  }
  const set = useCallback((next: string): void => {
    setText(next)
    writeDraft(key, next)
  }, [key])
  return [text, set]
}
