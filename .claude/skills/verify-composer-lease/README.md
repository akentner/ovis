# Verify the composer draft's send lease

**Two tabs can claim the same draft.** Without Web Locks, even two ordinary sends can overlap.
With Web Locks, live claims on a stationary key exclude each other, but a pane move can bring
back text another tab just acknowledged. The boundary checked here is the handoff to `onSend`,
not how many messages the server accepts, replays or types.

| Rule | Observation |
| --- | --- |
| `SentAtMostOnce` | At most one tab hands off the original draft, including after rekeying. The absolute rule also detects an intentional retry after an abandoned lease expires. |
| `AckRemovesOnlySent` | A settlement must not remove a character typed after handoff, even a newly typed copy of the original character. |
| `MoveNeverDuplicates` | The original cannot be stored at both keys with **both** available for a fresh claim (no live lease or held lock on either). This is not the same as at-most-once over time. |
| `AgentOnlyNeverToShell` | An originally marked payload must not be handed to a route that admits a shell: `onSend` must receive the agent-only restriction. It is the client obligation, not a model of terminal execution. |

## What it has found

Each row below is a trace with **no mutation**. Tests in
`src/lib/composerDraft.lease-findings.test.ts` use two real `ComposerDraftStore` instances and
one in-memory storage map. No server, shell, browser or sleeps. The five defects have ordinary
failing assertions, kept separately from the existing green suite. The expiry control is green.

| Config | Trace against the implementation | Regression test |
| --- | --- | --- |
| `finding-http-claim` | Both `claim` calls refresh matching text and pass even the final `begin` lease read before either lease write becomes visible. Both return true. | `hands one draft to at most one unlocked claimant` |
| `finding-http-move` | `move` writes the destination before clearing the source. With neither key locked, a second tab claims the source during the copy; the mover can then claim the destination. | `does not offer a moving draft under both keys without locks` |
| `finding-secure-move` | The first claim section **ends** at handoff. The mover takes the source lock and refreshes source text. The first tab's async `settle` and `end` clear text and lease. The mover's `inFlight(from)` now sees no lease, but `read(from)` still names the text it cached. The new key is claimable. No two lock holders or expiry needed. | `does not revive a draft acknowledged while a source-locked move reads the destination` |
| `finding-ack-edit` | `settle` reads the original. Another tab appends before `set` writes the previously computed empty remainder. The append disappears. | `keeps an append between the acknowledgement read and write` |
| `finding-retyped` | The other tab clears and retypes the same bytes. Neither storage event reaches the sender before settlement. `refresh` sees the original bytes, not the intervening empty box; `pending.edited` is still false. | `keeps an identical retype before either remote storage event arrives` |
| `finding-expired` | A second tab can explicitly claim an abandoned, unchanged draft after 120,000 ms (strictly greater, not equal). This violates absolute at-most-once **by design**, not the live-lease promise. | `allows an explicit retry only after the abandoned claim expires` |

**Quoted drafts:** no unrestricted handoff was found in the marked-draft workload below,
including both lock modes, both tabs and a move. The existing server tests
`server/core/pending-agent-only.test.ts` separately refused all six marked immediate/queue/hold
submissions with a shell in front and recorded no writes. Neither result establishes that
arbitrary input starting with `>` is tagged, or that every lifecycle of a quote is safe.

## What the model covers and assumes

- **Bound.** Two tabs, two keys, one tracked draft, and either an empty destination or a second,
  unrelated draft that must not move. Each tab can hand off the original once. One move attempt,
  one edit episode (append or clear/retype), one nondeterministic abandonment/expiry per sender.
  `Cases` selects bounded workloads, not a Cartesian product: `race` is same-key contention,
  `move` adds rekeying, `edit` interleaves box edits and ACK, `quote` follows marked handoffs.
  `append` isolates a same-tab append; `retype` delays the ACK read until after retyping.
- **Scheduling.** A synchronous method is one turn **of its own tab**, not a transaction across
  tabs. Steps within a method are observable storage boundaries at which the **other** tab can
  run. No same-tab input or storage callback can interrupt a claim, move or settlement. `wait` is
  the gap before the promise resolves. `end` models removal of the lease in the finalizer; no
  new user action by that tab between its `settle` and `end` is needed for a finding.
- **Storage.** `text[k]`, `mark` membership and `lease[k]` represent separate persisted keys.
  Reads/writes on a key are atomic; a read followed by a write is not. A local mark is sticky
  until the box is emptied or read empty. `events` remembers which other tab/key needs a refresh;
  delivery is optional at any later eligible turn, and rereads current storage. Multiple pending
  notifications for the same key are folded together; event order, replacement counters and UI
  rendering are not checked. `refresh` reads irrelevant to a verdict are folded, not modeled
  as permission to run another callback on the same tab.
- **Lease and move.** `StartClaim` checks the lease before reading the draft; `CheckLease` models
  the second check in `begin`. `locked` serializes **per key**, not for the lifetime of the send.
  `carryPaneState` in `paneMove.ts` wraps the move in the **old** key's lock. The plain-HTTP or
  rejected-lock fallback has no such exclusion. Async settlement in `Composer.tsx` runs in the
  promise continuation, not inside another `underSendLock`. `Expire` abstracts the result of
  `sendLease`, not an actual removal: the closed sender will not later acknowledge.
- **Text and identity.** Tokens 1 and 2 both stand for the same character in the box, 3 is a new
  suffix and 4 belongs to the unrelated draft. Only the oracle distinguishes the origin of
  equal characters when checking what the ACK destroyed. The send workload asks for the original,
  not a second intentional send of newly typed text.
- **Mark boundary.** `quote` starts **after** marked text has been persisted and both tabs have
  adopted the source mark. The destination starts unmarked. It checks copying the separate mark
  before the text, `adoptMark` on a nonempty read, local/persisted `isAgentOnly`, and the flag at
  handoff. This workload ends at handoff/abandonment; concurrent quote creation, post-send
  clear/retype, storage failures, and cold reads racing with deletion are not certified. Plain
  ACK and edit workloads are separate. A `>` character is not itself a provenance mark.
- **Other limits.** No pane retirement, quota/error fallback, attachments, reply-comment queue,
  changes of server generation, receipt deduplication or network execution. Only successful
  candidate moves need be started; a refusal can stutter. This is a safety check, not a proof
  of liveness or a browser timing measurement.

## Run the check

Copy the folder out of the repository; TLC writes beside the model. With Java and the TLC jar
available, run from the repository root (set `TLA2TOOLS_JAR` to the absolute jar path):

```sh
export TMPDIR="$HOME/.cache/ovis-tmp/invariants/composer"
mkdir -p "$TMPDIR"
dir=$(mktemp -d "$TMPDIR/tlc-XXXXXX")
cp -R .claude/skills/verify-composer-lease/. "$dir/"
cd "$dir"
for cfg in *.cfg; do
  name=${cfg%.cfg}
  java -Djava.io.tmpdir="$TMPDIR" -cp "$TLA2TOOLS_JAR" tlc2.TLC -workers 8 \
    -config "$cfg" -metadir "$dir/meta-$name" ComposerLease.tla > "$name.log" 2>&1
  printf '%s: exit %s\n' "$cfg" "$?"
done
```

`view.ts` labels the same actions for `/statechart`. On drift, follow the procedure printed by
`bun test scripts/verify-composer-lease.test.ts`: update the model and view, check every
configuration, then `bun scripts/verify-composer-lease.ts --record`. Do not record pins just to
silence the test. The pins cover the store methods and constants, the storage-event registration,
the composer's claim/ACK and payload, and the actual move lock. They do not prove equivalence.

### Recorded run

TLC 2.19 (tla2tools 1.7.4), Temurin 21, eight workers. States are **distinct states found**;
depth is TLC's search depth, not necessarily the number of states in the printed witness.
Wall time includes startup and excludes waiting for resources. With parallel search, early-stop
counts and witnesses may vary. Passing runs exhausted the graph; a violation stops just that run.

| Config (`.cfg`) | States | Depth | Wall | Verdict |
| --- | ---: | ---: | ---: | --- |
| `ComposerLease` | 805 | 7 | 1.23 s | `MoveNeverDuplicates` violated (first error; all four rules enabled) |
| `finding-http-claim` | 219 | 14 | 1.17 s | `SentAtMostOnce` violated |
| `finding-http-move` | 322 | 9 | 1.21 s | `MoveNeverDuplicates` violated |
| `finding-secure-move` | 1,589 | 26 | 1.99 s | `SentAtMostOnce` violated |
| `finding-ack-edit` | 254 | 13 | 1.17 s | `AckRemovesOnlySent` violated |
| `finding-retyped` | 140 | 13 | 1.17 s | `AckRemovesOnlySent` violated |
| `finding-expired` | 129 | 15 | 1.15 s | `SentAtMostOnce` violated (intended retry) |
| `passing-secure-claim` | 196 | 14 | 1.12 s | No error, stationary live lease |
| `passing-secure-move-keys` | 1,664 | 31 | 1.69 s | No simultaneous claimable copies; see `finding-secure-move` for sequential handoffs |
| `passing-marked` | 3,856 | 25 | 1.48 s | No unrestricted marked handoff |
| `broken-lease` | 187 | 15 | 1.16 s | `SentAtMostOnce` violated |
| `broken-move` | 340 | 12 | 1.21 s | `MoveNeverDuplicates` violated |
| `broken-prefix` | 94 | 14 | 1.11 s | `AckRemovesOnlySent` violated |
| `broken-restriction` | 157 | 8 | 1.26 s | `AgentOnlyNeverToShell` violated |

### Tell a real bug from a wrong model

For each trace, identify the precise key read or written in `composerDraft.ts`, then check the
caller in `Composer.tsx` or `paneMove.ts`. Reject a schedule if it interrupts a synchronous
method with **that same tab's event**, holds a Web Lock past its callback, or assumes that
`storage` carries the old text into `refresh`. Replay ordinary draft races at a shared-map
boundary and assert the public `claim` result or remaining text. `broken-*` configurations
introduce one deliberate model mutation each; they are sensitivity controls, not product bugs.
