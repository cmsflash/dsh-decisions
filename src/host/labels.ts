/** Labels a thread and the user address items by: `D12`, `D12.2`, `Q3`, `Q3.1`, `S14`. */

/** The parts of one label. */
export interface ParsedLabel {
  /** One capital letter. */
  readonly letter: string
  readonly number: number
  /** Present for a follow-up: `2` in `D12.2`. */
  readonly entryIndex?: number
}

const LABEL = /^([A-Za-z])([1-9]\d*)(?:\.([1-9]\d*))?$/u

/**
 * Write the label of an item or of one of its follow-ups.
 * @param letter - the thread's letter for the item's kind.
 * @param number - the item's number.
 * @param entryIndex - a follow-up's index; omitted or 0 names the item itself.
 * @returns the label, such as `D12` or `Q3.1`.
 */
export function formatLabel(letter: string, number: number, entryIndex?: number): string {
  return entryIndex === undefined || entryIndex === 0 ? `${letter}${number}` : `${letter}${number}.${entryIndex}`
}

/**
 * Read a label in either case, ignoring surrounding space.
 * @param text - candidate label.
 * @returns its parts with the letter in upper case, or `undefined` when the text is not a label.
 */
export function parseLabel(text: string): ParsedLabel | undefined {
  const match = LABEL.exec(text.trim())
  if (match === null) return undefined
  const [, letter, number, entry] = match
  /* v8 ignore next -- both groups are mandatory in the expression. */
  if (letter === undefined || number === undefined) return undefined
  return { letter: letter.toUpperCase(), number: Number(number), ...entry === undefined ? {} : { entryIndex: Number(entry) } }
}
