/** Answers and request results the view-interactive specs share. */
import type { DecisionAnswer, DecisionAnswerId, Delivery } from '../../src/host/types.ts'

/** When the fixture answers were given. */
export const ANSWERED_AT = '2026-11-28T12:00:00.000Z'

/**
 * Build a delivery.
 * @param stage - how far the message got.
 * @param overrides - times that differ from none.
 * @returns the delivery.
 */
export function delivery(stage: Delivery['stage'], overrides: Partial<Delivery> = {}): Delivery {
  return { requestId: 'dui-1' as never, stage, ...overrides }
}

/**
 * Build an answer.
 * @param overrides - fields that differ from the letter A given in the view with no delivery.
 * @returns the answer.
 */
export function answer(overrides: Partial<DecisionAnswer> = {}): DecisionAnswer {
  return { id: 'dua_1' as DecisionAnswerId, at: ANSWERED_AT, words: 'A', options: ['A'], revision: 1, givenIn: 'view', ...overrides }
}

/**
 * Wrap a value as a successful Remote result.
 * @param value - the result value.
 * @returns the result.
 */
export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value }
}

/** A failed Remote result. */
export const FAILED = { ok: false, error: { code: 'gateway/unavailable', message: 'down' } } as never
