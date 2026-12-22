# Sorting attempts

One car can generate several placements. Two placements on the same wrong track can incur different penalties depending on whether the intended track had space at the time. Preserve the outcome of each attempt for scoring and game statistics, since a later pickup can erase the evidence of congestion.

## Proposed fields

This table describes a future queryable history. Version 1 keeps pending decisions and counters in the saved yard and reconstructs individual attempts by replaying a completed run.

All fields below are required. A run and its attempt number together identify a placement. Each placement refers to one [railcar](0001-railcar-identity.md) in that run.

| Field | SQLite type | Meaning |
| --- | --- | --- |
| `run_id` | INTEGER | Run containing this attempt |
| `attempt_number` | INTEGER | Positive sequence number in scoring order within the run |
| `car_id` | INTEGER | Car being sorted, including a car coming back for reprocessing |
| `track_id` | INTEGER | Classification track that received the car |
| `outcome` | TEXT | One of `correct`, `avoidable_misroute` or `forced_misroute` |
| `level` | INTEGER | Level used for scoring this placement |
| `points_delta` | INTEGER | Signed points awarded or deducted for this placement |

The intended destination comes from the car. A correct placement credits 10 times the level, increments progress once and clears the failure streak. An avoidable misroute deducts 25 points and increments the streak. A forced misroute deducts 10 points and preserves the streak. A departure is a separate scoring event.

Determine whether the intended track had space when the car passes the first switch that takes it away from its intended route. Subtract reservations for earlier cars. In Sequential mode, also preserve a forced diversion established when the player finishes the route and hands off to another car. Preserve the decision while the car is still moving, including across saves. Score it once when the car couples. A subsequent pickup cannot change the recorded outcome.
