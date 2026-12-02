# Synthetic Thread: open decisions

## D3. Reply to the service owner

**Comment.** [Reviewer One, Nov 18, 12:27 AM PST](<https://example.test/comments/3>): "The alert misses one failing route."

**Context.** The new alert passes its gateway probe while the route serves errors. Rechecking needs one reply, not another incident thread.

| Route | Result |
|---|---|
| Public | Healthy |
| Direct | Failing |

**Options.**
- (A) Start a new thread with the alert finding.
- (B) Reply in the existing incident thread.
- (C) Change nothing.

**Draft reply.**
- (A) New thread: the direct probe fails while the gateway probe stays healthy.
- (B) The direct probe is the repro; the gateway probe cannot see this failure.

**Recommendation.** (A): It is a new alert finding with a concrete repro.

## D8. Choose the artifact retention policy

**Context.** The worker stores one current manifest and one previous generation. Keeping a third copy uses unnecessary space; deleting the previous generation makes rollback harder.

**Options.**
- (A) Keep the current and previous manifests.
- (B) Keep only the current manifest.
- (C) Change nothing while the storage study runs.

**Draft reply.** (A) Keep exactly two generations and test rollback.

**Follow-ups.**

**Q (Nov 28, 9:30 PM PST).** Does this cover the log files too?

**A.** No. The log files already have their own retention policy.

**Q (Nov 28, 10:04 PM PST).** Can the storage owner confirm the estimate?

**A.** Dispatched to Storage Owner.

**Recommendation.** (A): It preserves rollback at a bounded cost.
