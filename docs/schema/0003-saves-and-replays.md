# Saved games and replays

Resuming needs the exact current state. Attract mode also needs the history leading to the final score. Keep a recoverable snapshot and a recording of the run from its first tick. A resumed game continues its original recording.

## SQLite version 1

All fields are required. One tick is 50 milliseconds. Wall time spent paused, in a menu or outside the application never advances a saved game.

| Record | Fields | Purpose |
| --- | --- | --- |
| `runs` | `id INTEGER`, `name TEXT`, `score INTEGER`, `level INTEGER`, `sorted INTEGER`, `recording BLOB` | One completed run. Rank by descending score and ascending ID for ties. |
| `saves` | `name TEXT`, `state BLOB`, `recording BLOB` | Latest resumable state by operator name. Finishing atomically inserts a run and removes the active save. |
| `preferences` | `key TEXT`, `value TEXT` | The selected profile name and the installation's control and audio settings. |

The snapshot is a JSON encoding of the Go yard. The recording holds a version, initial seed, rules and ordered logical switch actions with their tick, switch, direction and control mode. The action array preserves ordering within a tick. The replay regenerates initial cars from the seed. Each new run gets its own copy of the current balance rules.

## Checkpoints

Only the arcade menu can begin a new shift. If a save exists, the game requests confirmation for the active operator. Cancel leaves the checkpoint intact. A duplicate start or replacement command arriving after play begins has no effect.

Write the current state, recorded inputs, scoring changes and run progress together in a transaction after every arrival, departure and level change. A tick with several simultaneous events may persist them together once all have been applied. Also checkpoint periodically, on pause and on exit. Preserve the previous complete checkpoint if a write fails.

Capture the ordered receiving queue, every car and its movement, coupled cars, reservations, pending misroute outcomes, switches and locks, locomotive trips, returning cars, timers, active tracks, progress, score, streak, random generator state, demand surges, time of day and weather.

## Playback checks

The snapshot stores the last release tick so that pausing or closing the game preserves the empty queue countdown. The recording stores the first tick eligible for extra trains in `ExtraTrainsFrom`. New runs start at tick 1. Completed recordings without the field keep their original schedules. When resuming an older save, enable extra trains from the next tick and estimate the last release from the scheduled release and the current interval.

Sequential mode stores which of the four switch rows each rolling car has answered, its reserved track, and the car and switch under the gold circle. Older saves store a count of consecutive answered rows. Convert that count to individual answers on resume. Record each successful up or down move with a signed step and each sequential direction with its car ID. This lets two cars plan different turns at a shared switch. Earlier recordings without a car ID replay their original physical switch actions.

- Save while two cars compete for space, resume, then compare with uninterrupted play. The same cars should couple on the same tracks and earn the same points.
- Restore just after an arrival, departure or level change. No train, award, return or level transition should occur twice.
- Replay a completed run in an isolated simulation. The recorded actions should reproduce its score, car movements, weather and audio cues. Replaying twice must leave the leaderboard, player history and active save unchanged.
- Keep the best run playable across changes to simulation rules. Detect incompatible recording versions before playback.
