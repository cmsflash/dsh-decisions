/** Wire and stored types of the decision store: items, thread records, catalog rows and Remote requests. */
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment/types';
import type { Branded } from '@deepseek-ai/dsh-brand';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface RemoteErrorDetailsMap {
        /** `decisions/ask` could not hand its message to the thread. Nothing was stored; the caller keeps the text and sends again. */
        'decisions/not-delivered': {
            readonly sessionId: SessionId;
        };
        /** An answer or a question carried images, and the thread's model cannot read images. Nothing was recorded. */
        'decisions/images-unreadable': {
            readonly model: string;
        };
    }
}
/** Store key of one item. Minted as `dui_` + 32 hex digits, so it is a valid `per-record` file name. Never shown. */
export type DecisionItemId = Branded<'DecisionItemId'>;
/** Identity of one recorded answer. Minted as `dua_` + 32 hex digits. */
export type DecisionAnswerId = Branded<'DecisionAnswerId'>;
/** A stored image the user attached to an answer or a question, in the order attached. */
export type AttachedImage = ImageAttachmentRef;
/** ISO 8601 UTC instant with milliseconds. */
export type Instant = string;
/** Who made a change. `user` is the human; `host` is this plugin acting on its own (retention, import). */
export type Actor = 'thread' | 'user' | 'host';
/** Where the human's words were given. `view` is the thread's own view, `page` the global page, `relay` another thread's chat. */
export type GivenIn = 'view' | 'page' | 'chat' | 'relay' | 'import';
/** Urgency tiers, most urgent first. */
export type UrgencyTier = 'now' | 'soon' | 'no_clock' | 'low';
/** Why a thread closed a decision without an answer. `superseded` is set only by `replaces`. */
export type CloseReason = 'moot' | 'handed_over' | 'withdrawn' | 'superseded';
/** One message this plugin admitted to the owning thread. */
export interface Delivery {
    /** Request id used on the prompt path; admission accepts it once. Minted as `dui-` + UUID. */
    readonly requestId: SessionRequestId;
    /** `recorded`: stored, not admitted yet. `sent`: accepted by the thread's inbox. `read`: logged as `user/message`. */
    readonly stage: 'recorded' | 'sent' | 'read';
    readonly sentAt?: Instant;
    readonly readAt?: Instant;
}
/** Where an item came from or what replaced it. */
export interface ItemLinks {
    /** Thread title and label the item was handed over or relayed from, for example `{ thread: 'Atlas rollout', label: 'Q10' }`. */
    readonly origin?: {
        readonly thread: string;
        readonly label: string;
    };
    /** Numbers of this thread's decisions this one replaced. */
    readonly supersedes?: readonly number[];
    /** Number of this thread's decision that replaced this one. */
    readonly supersededBy?: number;
}
/** A comment someone posted, for an item about that comment. */
export interface DecisionComment {
    readonly author: string;
    readonly date: string;
    readonly url: string;
    readonly text: string;
}
/** One option. The Host letters options A, B, C in the order given. */
export interface DecisionOption {
    readonly letter: string;
    readonly text: string;
    readonly draftReply?: string;
    readonly irreversible?: boolean;
}
/** The fields a rewrite replaces as one unit; a rewrite that changes any of them raises `revision`. */
export interface DecisionContent {
    readonly title: string;
    /** Short ≤10-word summary for On the Go display. */
    readonly summary?: string;
    readonly comment?: DecisionComment;
    readonly context: string;
    readonly options: readonly DecisionOption[];
    readonly recommendation: {
        readonly option: string;
        readonly reason: string;
    };
}
/** One question with its answer: a Q&A entry (Q3, Q3.1) or a follow-up under a decision (D12.1). */
export interface QaEntry {
    /** 0 is a family's own question; follow-ups count from 1. A decision's follow-ups count from 1. Never reused. */
    readonly index: number;
    /** The human's words, verbatim. */
    readonly question: string;
    /** Short ≤10-word summary of `question` for On the Go display. */
    readonly summary?: string;
    /** Images attached to the question; for view follow-ups, delivered after the words in the same message. */
    readonly images?: readonly AttachedImage[];
    readonly askedAt: Instant;
    readonly askedIn: GivenIn;
    /** Markdown. */
    readonly answer?: string;
    /** Images attached to the answer. */
    readonly answerImages?: readonly AttachedImage[];
    readonly answeredAt?: Instant;
    /** Title of the thread working on the answer; cleared when `answer` is set. */
    readonly dispatchedTo?: string;
    readonly dropped?: {
        readonly at: Instant;
        readonly by: Actor;
    };
    /** On index zero only the answer is archived; the question remains live. */
    readonly archivedAt?: Instant;
    /** Thread and label this one question was relayed from; a family's own origin is in its `links`. */
    readonly origin?: NonNullable<ItemLinks['origin']>;
    /** Present when the question was asked in a view or on the page. */
    readonly delivery?: Delivery;
}
/** One answer the human gave to a decision. A correction is a new answer; earlier ones stay. */
export interface DecisionAnswer {
    readonly id: DecisionAnswerId;
    readonly at: Instant;
    /** The human's words verbatim; for a clicked option, the bare letter. Never parsed by the Host. */
    readonly words: string;
    /** Images attached to typed words in a view; delivered after the words in the same message. */
    readonly images?: readonly AttachedImage[];
    /** Letters clicked in a view, or named by the thread for a chat answer. */
    readonly options: readonly string[];
    /** The item revision the answer was given against. */
    readonly revision: number;
    readonly givenIn: GivenIn;
    /** Title of the thread the answer was typed in, when not the owner. */
    readonly relayedFrom?: string;
    /** Absent for an answer the thread recorded from chat: the thread has read it by definition. */
    readonly delivery?: Delivery;
    /**
     * `undone`: the message was removed from the inbox before the thread read it; the thread is never told.
     * `stop`: the thread had read the answer; `delivery` is the stop order.
     * `too_late`: a stop order was sent, and the thread then reported an irreversible step with `done`.
     * `stoppedAt`: when the stop order took effect. The Host writes it once: when the turn that read the stop order
     * ends, or as soon as the thread has read it, or cannot be given it, while it is not running.
     */
    readonly cancel?: {
        readonly at: Instant;
        readonly kind: 'undone' | 'stop' | 'too_late';
        readonly delivery?: Delivery;
        readonly stoppedAt?: Instant;
    };
}
/** One change to an item. `previous` is kept only on a rewrite. */
export interface HistoryEntry {
    readonly at: Instant;
    readonly by: Actor;
    readonly what: 'raised' | 'rewritten' | 'follow_up_asked' | 'follow_up_answered' | 'follow_up_dispatched' | 'answered' | 'answer_cancelled' | 'acting' | 'done' | 'closed' | 'reopened' | 'dropped' | 'restored' | 'waiting_on' | 'urgency' | 'imported' | 'history_trimmed';
    /**
     * One line: the answer's words, the close reason, the label of the entry concerned; on a drop recorded from chat,
     * the user's words verbatim.
     */
    readonly note?: string;
    /** On a drop: the follow-up it dropped; absent when the whole item was dropped. */
    readonly entryIndex?: number;
    /** The content a rewrite replaced. Trimmed to the first and last rewrite `Config.historyRetentionDays` after the item closes. */
    readonly previous?: DecisionContent;
}
/** A question only the user can answer. Label: `<letter><number>`, for example D12. */
export interface DecisionRecord extends DecisionContent {
    readonly kind: 'decision';
    readonly id: DecisionItemId;
    readonly sessionId: SessionId;
    readonly number: number;
    /** Starts at 1; raised by each rewrite of `DecisionContent`. */
    readonly revision: number;
    readonly followUps: readonly QaEntry[];
    /** Title of the thread still working on the item; the item is then not the user's move. */
    readonly waitingOn?: string;
    readonly state: 'open' | 'answered' | 'dropped' | 'closed';
    /** While `dropped`: the state a restore returns the decision to. */
    readonly droppedFrom?: 'open' | 'answered' | 'closed';
    readonly closeReason?: CloseReason;
    /** One sentence the thread gave with `close` or `reopen`. */
    readonly stateNote?: string;
    readonly answers: readonly DecisionAnswer[];
    /** What the thread is doing or did about the latest answer. `acting` and `done` end the cancel window. */
    readonly consequence?: {
        readonly status: 'acting' | 'done';
        readonly text: string;
        readonly at: Instant;
    };
    readonly urgency?: {
        readonly tier: UrgencyTier;
        readonly reason?: string;
    };
    readonly links: ItemLinks;
    readonly raisedAt: Instant;
    readonly updatedAt: Instant;
    readonly closedAt?: Instant;
    readonly history: readonly HistoryEntry[];
}
/** One of the user's questions and every follow-up to it. Label: Q3; entries Q3, Q3.1, Q3.2. */
export interface QaFamilyRecord {
    readonly kind: 'qa';
    readonly id: DecisionItemId;
    readonly sessionId: SessionId;
    readonly number: number;
    /** `entries[0]` is the question; its `index` is 0. */
    readonly entries: readonly QaEntry[];
    /** What the question concerns, for example `#10342`. */
    readonly about?: string;
    readonly state: 'live' | 'dropped';
    readonly links: ItemLinks;
    readonly raisedAt: Instant;
    readonly updatedAt: Instant;
    readonly history: readonly HistoryEntry[];
}
/** A call the thread made itself, or an instruction the user gave that no decision covers. Label: S14. */
export interface LogEntryRecord {
    readonly kind: 'log';
    readonly id: DecisionItemId;
    readonly sessionId: SessionId;
    readonly number: number;
    readonly entryKind: 'call' | 'instruction';
    readonly title: string;
    /** The call, or the user's words verbatim. */
    readonly text: string;
    readonly reason?: string;
    /** When the call was made or the instruction given. */
    readonly at: Instant;
    /** Number of the earlier log entry this one replaces. */
    readonly replaces?: number;
    readonly loggedAt: Instant;
}
/** Any live item. Table `items`, key `id`. */
export type ItemRecord = DecisionRecord | QaFamilyRecord | LogEntryRecord;
/** Discriminator of a stored item. */
export type ItemKind = ItemRecord['kind'];
/** Why an item left the live table. */
export type ArchiveReason = 'done' | 'closed' | 'dropped' | 'user';
/** Fields added to an archived copy; every field of the live record is retained. */
export interface ArchiveFields {
    readonly archivedAt: Instant;
    readonly archivedReason: ArchiveReason;
}
/** Archive listings also project hidden root answers from live families, without a second stored copy. */
export type ArchivedItemRecord = ItemRecord & ArchiveFields & {
    readonly answerOnly?: true;
};
/** An archived decision, including when a result races with its archival. */
export type ArchivedDecisionRecord = DecisionRecord & ArchiveFields;
/** An archived question family. */
export type ArchivedQaFamilyRecord = QaFamilyRecord & ArchiveFields;
/** Number of archived items of each kind. */
export type ArchiveCounts = Readonly<Record<ItemKind, number>>;
/**
 * Something the user did that the thread has not been told yet; reported on the thread's next tool result,
 * then removed.
 */
export interface ThreadNotice {
    readonly at: Instant;
    /** `answered`, `asked` and `retracted` are actions taken in a view; the delivered message carries only the user's words. */
    readonly what: 'dropped' | 'restored' | 'answered' | 'asked' | 'retracted';
    /** Labels as the thread addresses them: `Q3`, `Q3.1`, `D19`. */
    readonly labels: readonly string[];
    /** With `answered` and `retracted`: the answer concerned. */
    readonly answerId?: DecisionAnswerId;
}
/** One record per thread. Table `threads`, key `sessionId`. */
export interface ThreadRecord {
    readonly sessionId: SessionId;
    /** Whether the tools are declared to this thread's model. */
    readonly enabled: boolean;
    readonly enabledAt?: Instant;
    readonly enabledBy?: 'skill' | 'view';
    /** Label letters, one capital letter each. Defaults D, Q, S. */
    readonly letters: {
        readonly decision: string;
        readonly qa: string;
        readonly log: string;
    };
    /** The next number of each kind; never lowered. */
    readonly next: {
        readonly decision: number;
        readonly qa: number;
        readonly log: number;
    };
    readonly notices: readonly ThreadNotice[];
    /** When the user last opened this thread's Q&A view. */
    readonly qaSeenAt?: Instant;
    /** Set by the importer: where the thread's old files are. */
    readonly legacy?: {
        readonly migratedAt: Instant;
        readonly decisionsPath?: string;
        readonly qaPath?: string;
        readonly logPath?: string;
    };
}
/** Whose move an item is. Only `user` counts on the Decisions tab and the sidebar. */
export type Move = 'user' | 'thread' | 'report' | 'none';
/** The catalog row of one item: everything the tabs, the sidebar, the strip and the page list need. */
export interface ItemSummary {
    readonly id: DecisionItemId;
    readonly sessionId: SessionId;
    readonly kind: ItemKind;
    readonly number: number;
    /** `D12`, `Q3`, `S14`. */
    readonly label: string;
    /** A decision's or log entry's title; for a question, its first 160 characters on one line. */
    readonly title: string;
    /** Short ≤10-word summary for On the Go display. */
    readonly summary?: string;
    readonly state: DecisionRecord['state'] | QaFamilyRecord['state'] | 'logged';
    readonly move: Move;
    readonly urgency?: UrgencyTier;
    /** A question family holds an answer newer than the thread's `qaSeenAt`. */
    readonly unseenAnswer?: boolean;
    readonly raisedAt: Instant;
    /**
     * When the item was imported, present only when the old file gave no time for it: `raisedAt` is then this import
     * time, so show "imported <date>" instead of an age.
     */
    readonly importedAt?: Instant;
    readonly updatedAt: Instant;
}
/** The catalog row of one thread. */
export interface ThreadSummary {
    readonly sessionId: SessionId;
    readonly enabled: boolean;
    readonly letters: ThreadRecord['letters'];
    readonly qaSeenAt?: Instant;
    readonly legacy?: ThreadRecord['legacy'];
}
/** Frames of `decisions/follow`: one baseline, then one frame per stored change, in write order. */
export type DecisionsFollowFrame = {
    readonly type: 'baseline';
    readonly threads: readonly ThreadSummary[];
    readonly items: readonly ItemSummary[];
} | {
    readonly type: 'item';
    readonly item: ItemSummary;
} | {
    readonly type: 'item-removed';
    readonly id: DecisionItemId;
    readonly sessionId: SessionId;
} | {
    readonly type: 'thread';
    readonly thread: ThreadSummary;
} | {
    readonly type: 'thread-removed';
    readonly sessionId: SessionId;
};
/** `decisions/thread`: one thread's record summary and every item body, in number order per kind. */
export interface ThreadView {
    readonly thread: ThreadSummary | null;
    readonly items: readonly ItemRecord[];
}
/** `decisions/archived`: archived items of one thread, or of every thread when `sessionId` is omitted. */
export interface ArchiveListRequest {
    readonly sessionId?: SessionId;
    readonly kind?: ItemKind;
    /** Default 20, capped at 50. */
    readonly limit?: number;
    /** Opaque cursor returned by the previous page; reuse it only with the same filters. */
    readonly cursor?: string;
}
/** One page of archived records, newest `archivedAt` first. */
export interface ArchiveListView {
    readonly items: readonly ArchivedItemRecord[];
    /** Number matching the filters before paging. */
    readonly total: number;
    readonly nextCursor?: string;
}
/** `decisions/archivedCount`: archive counts by kind, optionally restricted to one thread and kind. */
export interface ArchiveCountRequest {
    readonly sessionId?: SessionId;
    readonly kind?: ItemKind;
}
/** `decisions/archive`: explicitly archive a live item for the user with reason `user`. */
export interface ArchiveRequest {
    readonly itemId: DecisionItemId;
}
/** `decisions/archiveEntry`: archive a follow-up, or the reviewed root answer at index zero. */
export interface ArchiveEntryRequest {
    readonly itemId: DecisionItemId;
    readonly entryIndex: number;
    readonly answeredAt?: Instant;
}
/** `decisions/item` form whose archive copy includes its metadata; the string form stays field-free. */
export interface ItemRequest {
    readonly id: DecisionItemId;
    readonly withArchive: true;
}
/** `decisions/answer`. Exactly one of `option` and `text` is given. */
export interface AnswerRequest {
    readonly itemId: DecisionItemId;
    /** The revision the view showed. */
    readonly revision: number;
    /** A clicked letter. */
    readonly option?: string;
    /** Typed text, verbatim; may be empty when `images` is not. */
    readonly text?: string;
    /** Images uploaded to the owning thread, attached to `text`. */
    readonly images?: readonly AttachedImage[];
    readonly from: 'view' | 'page';
    readonly clientTimeZone?: string;
}
/** `stale`: the thread rewrote the item; nothing was recorded and `item` is the new version. `archived`: the thread is archived. */
export type AnswerResult = {
    readonly outcome: 'recorded';
    readonly answerId: DecisionAnswerId;
    readonly item: DecisionRecord;
} | {
    readonly outcome: 'stale' | 'not_open' | 'archived';
    readonly item: DecisionRecord;
};
/** `decisions/cancelAnswer`. */
export interface CancelAnswerRequest {
    readonly itemId: DecisionItemId;
    readonly answerId: DecisionAnswerId;
}
/**
 * `undone`: removed unread, item open again. `stop_sent`: the thread was told to stop, item open again.
 * `too_late`: the thread declared `acting` or `done`; nothing changed.
 */
export interface CancelAnswerResult {
    readonly outcome: 'undone' | 'stop_sent' | 'too_late' | 'not_cancellable';
    readonly item: DecisionRecord;
}
/** `decisions/followUp`: a question under a decision or a question family. */
export interface FollowUpRequest {
    readonly itemId: DecisionItemId;
    /** May be empty when `images` is not. */
    readonly text: string;
    /** Images uploaded to the owning thread, attached to `text`. */
    readonly images?: readonly AttachedImage[];
    readonly from: 'view' | 'page';
    readonly clientTimeZone?: string;
}
/** `decisions/ask`: a new top-level question to a thread. */
export interface AskRequest {
    readonly sessionId: SessionId;
    readonly text: string;
    readonly from: 'view' | 'page';
    readonly clientTimeZone?: string;
}
/** `decisions/sendChat`: deliver a direct user chat message to a thread (steered, not wrapped as QA). */
export interface SendChatRequest {
    readonly sessionId: SessionId;
    readonly text: string;
    readonly from: 'view' | 'page';
    readonly clientTimeZone?: string;
}
/** Result of `sendChat`. */
export interface SendChatResult {
    readonly outcome: 'sent' | 'archived';
}
/** `decisions/transcribe`: speech-to-text request for one recorded audio clip. */
export interface TranscribeRequest {
    readonly audioBase64: string;
    readonly mimeType: string;
    readonly language?: string;
}
/** Result of `transcribe`. */
export interface TranscribeResult {
    readonly text: string;
}
/** `decisions/agents`: read last human turn, last assistant reply/error, and ordering timestamps for On the Go Agents cards. */
export interface AgentsRequest {
    readonly sessionIds: readonly SessionId[];
}
/** Extracted On the Go snapshot for one thread in the Agents deck. */
export interface AgentThreadSnapshot {
    readonly sessionId: SessionId;
    readonly running: boolean;
    readonly lastHumanTurnAt?: number;
    readonly lastAgentTurnAt?: number;
    readonly question?: string;
    readonly answer?: string;
    readonly answerKey?: string;
    readonly errorType?: string;
}
/** Result of `decisions/agents`. */
export interface AgentsView {
    readonly threads: readonly AgentThreadSnapshot[];
}
/**
 * Result of `ask`. `sent`: the thread's inbox holds the message; the store holds nothing for it, and the questions
 * appear when the thread records them. A message that could not be handed over is an error, never `sent`.
 */
export interface AskResult {
    readonly outcome: 'sent' | 'archived';
    readonly item: null;
}
/** Result of `followUp`, where `label` is `D7.2` or `Q4.3`; the type `ask` returns is included for callers that handle both. */
export type QuestionResult = {
    readonly outcome: 'recorded';
    readonly label: string;
    readonly item: DecisionRecord | QaFamilyRecord;
} | {
    readonly outcome: 'not_open' | 'archived';
    readonly item: DecisionRecord | QaFamilyRecord | null;
} | AskResult;
/** `decisions/drop`. `entryIndex` names one follow-up of a question family; omit it for the whole item. */
export interface DropRequest {
    readonly itemId: DecisionItemId;
    readonly entryIndex?: number;
    /** Drop only the root answer of a Q&A family, auto-dropping the family once no live follow-ups remain. */
    readonly answerOnly?: true;
    /** Include archive metadata in the returned record. Omission keeps the released result. */
    readonly withArchive?: boolean;
}
/** `decisions/restore`; a restored result is always the field-free live record. */
export interface RestoreRequest {
    readonly itemId: DecisionItemId;
    readonly entryIndex?: number;
    readonly answerOnly?: true;
}
/** `decisions/history`: answered, dropped and closed decisions, dropped questions and log entries of one thread, newest first. */
export interface HistoryRequest {
    readonly sessionId: SessionId;
    readonly limit?: number;
    readonly cursor?: string;
    /** Include archive metadata in the returned records. Omission keeps the released result. */
    readonly withArchive?: boolean;
}
/** One page of `decisions/history`; `nextCursor` is absent on the last page. */
export interface HistoryView {
    readonly items: readonly (ItemRecord | ArchivedItemRecord)[];
    readonly nextCursor?: string;
}
/** `decisions/export`: Markdown in the layout of the old files. */
export interface ExportRequest {
    readonly sessionId: SessionId;
    /** Current thread title for the exported file's H1, when available. */
    readonly title?: string;
    /**
     * `decisions`: open decisions as `decisions.md` read. `qa`: live questions as `qa.md` read.
     * `log`: the history tables. `item`: one item.
     */
    readonly what: 'decisions' | 'qa' | 'log' | 'item';
    readonly itemId?: DecisionItemId;
}
/** `decisions/import`: create a thread's items with the numbers its files used. */
export interface ImportRequest {
    readonly sessionId: SessionId;
    readonly letters?: Partial<ThreadRecord['letters']>;
    /** The next free number of each kind, as the checker computes it from the file and its log. */
    readonly next: ThreadRecord['next'];
    readonly decisions: readonly ImportedDecision[];
    readonly questions: readonly ImportedQuestion[];
    readonly legacy: NonNullable<ThreadRecord['legacy']>;
    /** Validate and report without writing. */
    readonly dryRun?: boolean;
}
/** One open decision read from a thread's old file, with the number it had there. */
export interface ImportedDecision extends DecisionContent {
    readonly number: number;
    readonly followUps: readonly ImportedEntry[];
    readonly waitingOn?: string;
    readonly urgency?: DecisionRecord['urgency'];
    readonly origin?: ItemLinks['origin'];
    readonly raisedAt?: Instant;
}
/** One question family read from a thread's old file, with the number it had there. */
export interface ImportedQuestion {
    readonly number: number;
    readonly about?: string;
    readonly entries: readonly ImportedEntry[];
    readonly origin?: ItemLinks['origin'];
}
/** One question of an imported family, or one follow-up of an imported decision. */
export interface ImportedEntry {
    readonly index: number;
    readonly question: string;
    readonly summary?: string;
    readonly askedAt?: Instant;
    readonly answer?: string;
    readonly dispatchedTo?: string;
    /** Thread and label this one question was relayed from. */
    readonly origin?: ItemLinks['origin'];
}
/** `refused` when the thread already holds items or was imported before. */
export interface ImportResult {
    readonly outcome: 'imported' | 'dry_run' | 'refused';
    readonly labels: readonly string[];
    readonly problems: readonly string[];
}
//# sourceMappingURL=types.d.ts.map