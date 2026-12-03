# @dsh-external/dsh-decisions

Decisions and Q&A for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). The Host store holds each thread's decisions, question families and logged calls, declares nine tools after the thread loads the `decisions-md` skill, and delivers answers and questions to the owning thread. The Web client adds a Decisions sidebar entry, a global page, and Decisions and Q&A views beside each thread's Chat tab.

## Install

Not published to npm. Link a local checkout, which serves the committed `lib/` output directly:

```sh
dsh plugin --profile web add link:/path/to/dsh-decisions
```

Restart the profile after changing Host code. A rebuilt client bundle hot-swaps without restarting the Host. The patch supplies `timeZone: America/Los_Angeles`. The store remains in the `decisions` domain, version 2 with version 1 accepted, under `$DSH_HOME/storages/decisions`; removing the plugin does not delete it. The default Plugin Manager artwork applies; this package ships no custom icon.

## Remote transport

The `decisions` namespace keeps its `/api` method names and the `decisions/follow` stream. The Host validates all unary request bodies with zod before acting on them. Unknown top-level and nested fields are dropped, matching the in-tree generated layer, so a newer migration script or older client remains compatible while required fields and types retain their coded errors. The client contribution and gateway's decorator-marker dispatch share the parameter names pinned by `tests/host/wire-names.spec.ts`. Result schemas also execute in tests over all 85 records in the committed compatibility fixture data and service-generated thread, item and follow results.

This route relies on decorator-marker dispatch, which the gateway README calls a development fallback. Upstream can restrict that mechanism without changing this package's TypeScript declarations, so the wire-name tests and an end-to-end profile check must run against every new Harness build. Host JavaScript is emitted one file at a time and is never bundled or minified because the dispatch reads parameter names from function source.

## Host storage and archive

The domain holds `threads`, live `items`, and `archive` as one JSON document per record. On first opening a version-1 store, the Host converts appropriate finished records to `archive`, adding only `archivedAt` (the matching history time, or migration time when absent) and `archivedReason`; all original fields and their JSON order are preserved. Dropped decisions and Q&A move unconditionally. A done or closed decision moves when no follow-up is unanswered and the latest non-undone answer has no unread answer or cancellation delivery; older answers and withdrawn stop orders do not hold it. Answered Q&A families and logged calls stay live. A log is archived only by the explicit user request. A failed live delete undoes the archive write; if that rollback fails, the item is pinned archive-only in the running Host. On restart, duplicate records are reconciled: identical values resolve to archive, while conflicting values select the later history/update evidence and back up the other file with `backupRecord` before deleting it. The public `Domain` handle exposes record tables, not the open backend unit: it has no public per-record backup operation that can write old bytes beside this store. The opened unit's `KvUnit.backupRecord` capability is therefore required for conflict recovery; if it has disappeared, migration rejects `DECISIONS_ARCHIVE_FAILED` and leaves both copies unchanged rather than silently deleting either one. `invalidRecords: 'backup-and-skip'` remains in effect.

`decisions/follow` and `decisions/thread` contain live records only. Finished transitions send the released final `item` frame, explicit user archive sends `item-removed`, and restore sends a live `item` frame; no existing result gains a field. `decisions/archived` lists by thread or globally with kind filters, archive-time ordering and cursor paging, and returns `total`. `decisions/archivedCount` supplies counts without loading a page. `decisions/archive` explicitly archives a live item with reason `user`. `decisions/item`, `history`, and `drop` stay field-free unless the request includes `withArchive: true`; `archived`, `archivedCount`, and `archive` always carry archive metadata. Restore reopens done and closed decisions as `update_decision` `reopen` does, returns dropped items to their pre-drop state, and removes only the archive fields from user-archived items. It refuses an archived or missing owning thread and never changes number counters.

`read_decisions` keeps its parameters and includes archived records for `answered`, `closed`, `all`, and by-id reads, prefixed or suffixed with the archive time and reason. `update_decision` `reopen` restores a done or closed decision as today and returns `Dn: open again.`. Other archived done or closed writes ask to reopen first. For a user-archived or dropped record, every tool refuses with `Dn is archived: the user removed it. Only the user can restore it.` Repeated done, close, or drop finishes stay harmless and do not block the rest of a mixed batch. Existing tool names, parameters, descriptions and success sentences are unchanged. Existing deliveries still reach `read` after archival; retries and new sends stop. A done decision remains `too_late` to retract. User archive gives no wake or notice, excludes the item from open reads and prefixes by-id reads with `Archived <time> (user).`; Restore appends a user `restored` history entry. A crash before the live restore write undoes it at the next open. When an archive change and its rollback both fail, writes and Restore on the pinned record report the storage failure and require a Host restart to reconcile its copies; this is not a user archive. Export keeps archived items out of open decision and Q&A lists and uses the existing log sections or individual item export, without introducing a new section.

Before the first v2 start, stop the Host and copy the unit to a separate backup directory, for example `cp -a "$DSH_HOME/storages/decisions" "<backup-root>/decisions-v1"`. **Rollback:** never start a version-1 Host over a migrated store; restore that backup first. Storage stamps each written record with the domain's current version (2); it does not let a table opt into version-1 stamps. A version-1 Host therefore ignores both `archive` and any record rewritten by v2, including a thread record whose counters changed. It can mint duplicate labels by following the items it can still read without seeing the earlier high-water mark. Reopening v2 reads every generation it accepts but does not undo labels or writes made while the old build was running. Keep this pre-upgrade copy separate from every rehearsal copy.

## Configuration

| Field | Default | Semantics |
|---|---|---|
| `skill` | `decisions-md` | Loading this skill enables the nine tools for a top-level thread. |
| `historyRetentionDays` | `30` | Days a closed decision keeps every rewritten content body. |
| `timeZone` | `America/Los_Angeles` in the bundle | IANA zone used in model-facing text and Markdown export; an unknown zone fails at load. |
| `deliveryRetries` | `3` | Background retries after a recorded answer, question or retraction cannot be handed over; range 0–10. |
| `deliveryRetryDelayMs` | `2000` | Delay before the first retry, doubled for each later retry. |

## Development

Use Node 24.22.3 or a supported later release, then run:

```sh
pnpm install
pnpm run build --checkout /path/to/built/deepseek-harness
pnpm check --checkout /path/to/built/deepseek-harness --expect-seam
```

`paths.mjs` maps Harness imports to built declarations in the selected checkout. The check typechecks both production faces, then Host and client/browser tests with `tsconfig.tests.host.json` and `tsconfig.tests.client.json` (separate Cordis service faces, with type declarations for DSH test helpers). It builds in a temporary staging root, compares the generated files byte for byte with `lib/` without changing it, runs Host and client specs with 100% per-file coverage, separately runs the wire-name test, and finishes with the browser suite. Only `pnpm run build` publishes: it renames the completed staging root over `lib/` on the same filesystem and restores the previous directory if publication fails. Append `--no-browser` to `pnpm check --checkout <tree>` to omit only the browser suite for a quick run.

```sh
pnpm test:browser --checkout /path/to/built/deepseek-harness
```

Pass `--expect-seam` to require composer modes: a checkout without them then fails the three supported cases with a plain message. Without the flag, such as a run against plain upstream, those cases keep their printed skips. Each browser case installs the package with `dsh plugin --profile web add link:<repo>` into a new temporary `DSH_HOME`, starts the checkout's CLI and an in-process OpenAI-compatible fake model, signs in through the Host's startup URL, and creates its own thread. Standalone Playwright 1.65.2 drives the installed Chrome channel headlessly at 1280 px and at 390 px with touch input. `/api/decisions/import` seeds larger fixtures; scripted replies drive `raise_decision`, `record_question`, `answer_question` and `update_decision` while recording every model request. No real model provider or credential is used. Every Host, model listener, browser context and registration is stopped and awaited even on failure; failure homes remain under the system temp directory for diagnostics. The suite detects the composer-mode API from the running page and prints the reason for each conditional skip.

`pnpm test` runs both unit suites. `lib/`, including `lib/client.js`, is committed; do not add it to `.gitignore`.

The client stylesheet uses esbuild's native `local-css` loader, so CSS Modules globals compile to browser selectors, including the global page's macOS top clearance. Its single runtime style element is replaced when a new client bundle loads, so style and script hot-swaps cannot retain stale CSS.

`lib/checkout.json` records the actual checked-out DSH commit and the SHA-256 of every inlined DSH input. Committed artifacts use `dsh:/packages/...` for those inputs, never a checkout or home path. The check compares `inlinedSources` and ignores only `checkoutCommit`, so another checkout passes unchanged when the inlined inputs are identical; a different commit solely of its own requires no new plugin commit. Every other generated file still undergoes the full byte comparison. If any input differs, it reports that the client was built against different DSH source and asks for a rebuild and commit. Publication always records the commit of the selected checkout.

Five DSH runtime helpers are inlined because the app module table does not provide `@deepseek-ai/dsh-typert-protocol/remote-info`, `@deepseek-ai/dsh-brand`, `@deepseek-ai/dsh-session/types`, or `@deepseek-ai/dsh-util-workspace-path`: Remote descriptor construction, branded-ID and SessionId schemas, and file-address calculation. They are not type-only imports. Their copies are safe beside the app's copies because these modules own no shared registry or mutable singleton; strings, zod schemas and pure path operations do not rely on cross-copy object identity. Browser packages that the module table does provide remain external.

[DSH PR #4](https://github.com/cmsflash/deepseek-harness/pull/4) adds the composer-mode API and `plain` input prop in `packages/client/ui-conversation`. Composer modes let a selected conversation view reuse the docked chat input with its own draft, placeholder and send operation. The `plain` prop keeps the editor and send action while hiding attachments, commands, references, and model, permission and plan controls. The Q&A view uses a composer mode to take over the thread's docked composer. Without composer modes, it keeps the ordinary chat composer unchanged and offers only its own follow-up boxes, as described below.

## Markdown and images

Decisions, Q&A, expanded global rows and global Q&A results use the shared `MarkdownText` renderer. Native code fences, syntax highlighting, math, tables, task lists, footnotes and localized controls work from built-in primitives; custom code/render delegates are forwarded from the owner when available. Copy and line-wrapping controls retain the file viewer's behavior. Typed questions and answers remain verbatim text, and option rows stay unselectable buttons.

Local image destinations are decoded once and use the authenticated `/api/file` route, so a real PNG displays through the same Host loader as chat and the file viewer. Relative or malformed destinations remain inert alt text; failed loads fall back to that text. Optional owner delegates supply file previews and their localized labels, context-menu bindings, custom fence renderers and recognized inline-code file mentions. Unrecognized file tokens and missing providers stay ordinary code or text. No additional Cordis image service or injection is required.

When `dsh-mermaid` is installed, its document-wide observer handles settled `mermaid` fences in item bodies, global rows and Q&A, just as it does in chat. This needs only the same built-in `.md-code-block` wrapper and language; there is no plugin import, copied diagram renderer, added Cordis service or inject entry. Without it, the fence remains an ordinary code block. Rendering is lazy near the viewport, retaining the installed plugin's theme, width handling and zoom control. The client puts a leading fence below its field label so it opens a real block; the Host's export text is unchanged. Ordinary inline Markdown links in option rows still open, but fenced content stays literal and cannot produce a diagram, while all option text remains unselectable.

## Client section

The client result parsers in [remote-results.ts](src/host/remote-results.ts) strip unknown object keys from future Host responses at every depth, while keeping current required fields. Request schemas, Host result generation and the list of client injections are unchanged.

The sidebar entry is called **Decisions**. Thread tabs are Chat, Decisions, Q&A, then Trajectory. Each view shows an ordinary count paragraph, not a tab count, dot or pill: `Open decisions: {count}` and `Live questions: {count}`, shown whenever that visit lists at least one item, including `0` while only markers remain and omitted only in the empty state. The global page shows the same information across threads. "Open in thread" performs ordinary thread navigation; it does not select or scroll to an item.

Answers shrink in place to a marker with the local undo arrow. Clicking it retracts the answer if cancellation is still allowed and returns the item's options. Only clicks in the answered item's own document container are guarded for 500 ms against acting on the marker or a neighbouring option; unrelated controls still respond at once. Follow-up boxes are separate from the bottom composer. The global Q&A heading gives live families and unseen-answer totals. The catalog reopens its stream with capped back-off after a Host restart, keeping the existing rows visible until the new baseline arrives. Its notice says "Live updates stopped. Reconnecting…" instead of asking for a reload.

The thread's open-count line counts all listed open decisions, regardless of whose move is next, and excludes nested Reports and held markers. The global page's header counts all non-archived open decisions across threads. Global answered rows shrink to the marker's own height at their existing top, with rows below free to move up.

Open decisions and live Q&A families have an always-visible archive icon beside their heading. Clicking it calls `decisions/archive` once without confirmation, removes the item without a marker, and does not wake the thread; the item is available to Restore in the same view's **Archived** disclosure. Counts use `decisions/archivedCount`, and bodies load through `decisions/archived` only after that disclosure opens. Archived records are read-only, use the same item Markdown, say when and why they were archived, and have one Restore button with the item's label. Restore lets the ordinary live stream reinsert the item by number, then moves focus to it. The global page uses **Archived items** for these records and **Archived threads** for the existing read-only section, so the two cannot be confused. Archive disclosures and records share the live items' document column, including grouped Reports and touch layouts. On a Host without the new requests, these controls are absent and the live interface is unchanged.

Archive support is probed once per stream connection and again after a reconnect. A failed or unknown `archivedCount` response leaves the released interface unchanged, so mixed-version deployments do not draw archive controls or send opt-in archive requests. Live-page refreshes preserve every already loaded archive page. Items read as finished remain in their held rows when the stream reconnects during a visit, including the final consequence text. The `move` field describes responsibility, not archive eligibility: only an explicit archive count or an opt-in `decisions/item` response proves that a record is archived.

With `ui-conversation` composer modes available, the Q&A bottom input is the app's resident composer in the `decisions-qa` mode. Its accessible textbox name is `Ask a question…`; it has only the send button and sends `QA: "…"` through `decisions/ask` before clearing. The text draft is separate from the chat draft, and the card matches the ordinary composer at desktop and phone widths.

On an upstream build without `composerModes`, the plugin detects the missing property and skips only that registration. A non-function register is skipped likewise; a register that throws produces one warning and no Q&A input without taking down the other views. Q&A still renders its list and per-family follow-up boxes, **with no Q&A-owned bottom input**. The ordinary chat composer remains in place and sends ordinary chat; no substitute input is drawn.

The browser bundle inlines the hand-written Remote contribution and Host Markdown writer through `@dsh-external/dsh-decisions/remote`. `dsh.client` includes all ten in-tree inject entries. All other app-provided modules are resolved from the Web module table. The client graph must include no Host index, LLM, storage or Node-built-in import; `tests/client/client-build-assets.client.spec.ts` asserts that from the bundle metadata.
