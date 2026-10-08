# Standard Go

The new `go` category is a separate 19x19 game. The existing `baduk` category
remains 9x9 Mini Baduk, including all existing records, season history and LP.

## Rules

- Black plays first; colours are assigned randomly using the existing match flow.
- White receives 7.5 komi. Chinese-style area scoring counts living stones and
  empty regions bordered exclusively by one colour. Shared regions are neutral.
- Captures, no-suicide and positional superko are enforced. Passes are allowed;
  they do not discard position history.
- Two consecutive passes open score review. Either player can mark or unmark an
  entire connected group as dead. Changing the proposal invalidates both votes.
- Both players must accept the same revision before a normal scored result is
  recorded. Either player can resume play, keeping the original position history.
- Scoring before both players have placed a stone cannot advance records, rank
  placement or LP, and cannot award coins.
- During review the pending player's confirmation clock remains active. Marking
  groups or repeating acceptance does not extend it. The existing timeout,
  resignation and reconnect-loss handling still applies.

Move/capture/group operations use the MIT-licensed
[@sabaki/go-board](https://github.com/SabakiHQ/go-board) library. The online server
and local AI use the same `shared/go-rules.js` implementation. The area-scoring
convention and 7.5 komi are described in the
[British Go Association rules comparison](https://www.britgo.org/rules/compare.html).

## Integration

- Casual rooms, ranked queues, activity counts and casual spectators are isolated
  by category using the existing server infrastructure.
- Rank placement, LP, monthly seasons, archived ladders and profile statistics
  have their own `go` records. Existing accounts receive an empty Unranked record.
- Placement's move-efficiency contribution is scaled by 81/361 to avoid treating
  a typical 19x19 game as an unusually slow 9x9 game. Raw placement move totals
  retain the actual number of stone placements; passes do not inflate them.
- Existing board and individual stone cosmetics, chat, social actions, rewards,
  result sounds and notices are reused.
- Local AI has three tactical difficulty settings and runs in a dedicated worker.
  It is a lightweight practice opponent, not a professional-strength Go engine.
- On touch/narrow screens a tap selects a preview point; the Place Stone action
  confirms it. Desktop mouse play places directly.

## Operations

`GO_TURN_TIMEOUT_MS` optionally configures the new category's move and review
confirmation timer. If absent, it inherits `BADUK_TURN_TIMEOUT_MS` (40,000 ms by
default). No new Railway setting is required. Existing JSON and PostgreSQL storage
create the new category records without renaming or copying Mini Baduk results.

Internal position history stays on the server and is not sent with room updates.
Clients submit scoring actions, coordinates and the displayed revision; the server
calculates the score itself and rejects spectator or stale-revision writes.
