/** Archive source and record builders shared by the archive specs. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { vi } from 'vitest'
import type { ArchiveListState, ArchiveSource } from '../../src/client/contract.ts'
import type { ArchivedDecisionRecord, ArchivedQaFamilyRecord } from '../../src/host/types.ts'
import { EMPTY } from '../../src/client/archive/state.ts'
import { decision } from './view-read-fixtures.client.ts'
import { qaFamily } from './qa-view-fixtures.client.ts'

/** One stable mocked archive source, with no request made by its `of` method. */
export function archiveDeps() {
  const state = createSnapshotStore(archiveState())
  const source: ArchiveSource = {
    supported: true,
    of: vi.fn(() => state),
    open: vi.fn(), close: vi.fn(), more: vi.fn(), restore: vi.fn(), start: vi.fn(),
  }
  return { state, source }
}

/** Build a live source snapshot. */
export function archiveState(overrides: Partial<ArchiveListState> = {}): ArchiveListState {
  return { ...EMPTY, supported: true, ...overrides }
}

/** Build an archived decision with all live fields retained. */
export function archivedDecision(number: number, overrides: Partial<ArchivedDecisionRecord> = {}): ArchivedDecisionRecord {
  return { ...decision(number, overrides), archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'user', ...overrides }
}

/** Build an archived Q&A family with all live fields retained. */
export function archivedQa(number: number, overrides: Partial<ArchivedQaFamilyRecord> = {}): ArchivedQaFamilyRecord {
  return { ...qaFamily(number, overrides), archivedAt: '2026-12-02T10:00:00.000Z', archivedReason: 'dropped', ...overrides }
}
