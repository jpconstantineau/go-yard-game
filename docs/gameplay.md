# Yardmaster gameplay

Yardmaster is an endless arcade survival game. The player operates a hump yard, building outbound trains while inbound traffic increases.

## Between games

Run attract mode in the yard behind a menu overlay. Show **Yardmaster**, the top ten completed runs across all local players and **New Game**, **Resume** and **Exit**. Loop the highest-scoring completed game with the same sounds, weather, lighting and moving trains as live play. Use an automated demonstration until a player finishes a game. Respect the player's audio settings. Keep replay state separate so watching the demo never changes a saved game, statistics or scores. Require confirmation before a new game replaces that player's active save.

Start each new game mid-shift with four active tracks, several correctly placed cars already on each, two complete inbound trains waiting and staggered arrivals. Award no individual sorting points for starting cars. Offer an optional interactive tutorial and count down before the first release.

## Operating the yard

The yard starts with four active classification tracks, each serving one location. Show all sixteen tracks from the start and keep the physical layout stable as tracks come into service.

Fifteen binary switches form a balanced tree. Each car passes four switches. Start in Sequential mode unless the player has a saved preference. Remember the selected mode across launches for both new and resumed games. The setting applies to all operators on the installation.

In Individual mode, pressing a key toggles its switch. Each switch holds its position until changed. Display the assigned key at the switch and allow players to rebind keys.

| Row from hump | Keys, left to right | Tracks reachable from each switch |
| --- | --- | --- |
| 1 | `5` | 1–16 |
| 2 | `R` `Y` | 1–8, 9–16 |
| 3 | `D` `F` `H` `J` | 1–4, 5–8, 9–12, 13–16 |
| 4 | `Z` `X` `C` `V` `B` `N` `M` `,` | 1–2, 3–4, 5–6, 7–8, 9–10, 11–12, 13–14, 15–16 |

In Sequential mode, the gold circle follows cars in release order. Left and right set a switch and advance immediately, even when confirming its existing direction. With no input, the circle advances as the car passes each switch. Control passes to the next car only when every available choice on the current route has been made or passed. A new launch or a pickup opening a track for a previous car cannot interrupt the current route.

Up and down browse the current car’s route without setting switches. A manual selection stays focused until set, passed or unavailable. Answering a later switch leaves any skipped decisions open. Changing an earlier branch clears choices downstream of the change. If no other car needs a decision, Up can revisit the last available switch. The leading car retains physical priority at a shared switch. A following car can queue a different direction that takes effect when the switch clears. Both modes use the same yard and train schedules.

Multiple cars can roll down the hump at once. Lock a switch as the front wheels enter it and release it when the rear wheels clear it. Early levels should generally have one moving car, building to three or four at advanced levels.

Show the next three cars beside the hump in release order, including car type, destination code and track number. Each rolling car carries a destination code and colour marker matching the track.

The route trace starts enabled. Toggle it with F3, the yard control or Settings. The trace stays solid green along the rails shared with the intended route. It turns dashed red at the first switch that sends the car elsewhere, including forced diversions. After the car passes that switch, the remaining trace stays red. Each trace stops at the nearest car still sharing its rails or the end of the track. The gold outline and launch panel follow the selected car in Sequential mode and the newest car in Individual mode. The launch panel shows the required first direction and time remaining before the switch commits.

## Receiving yard and traffic

Road locomotives drop off complete trains in the receiving yard before going around to collect outbound trains. A dedicated yard locomotive feeds the trains over the hump in arrival order. The release interval is independent of the time between train arrivals.

When the last queued car launches, show a countdown to the next train. After 10 seconds of empty queue time, wait for a scheduled arrival if it is due within the next 10 seconds, including exactly 10 seconds. Otherwise dispatch an extra inbound train immediately. Give it enough fresh cars to cover the gap to the next pickup at the current release rate, up to 24 cars. This arrival saves the game and leaves all pickups, scores and returning cars on their original schedules. A train waiting for space on full tracks already counts as queued.

Choose destinations among active tracks with varying weights. Introduce occasional traffic surges at higher levels. For example, a grain shipment may produce several covered hoppers for Vancouver in quick succession. Tune the schedules for occasional congestion early and more frequent congestion later.

## A trip through the yard

1. A locomotive arrives from its home location and drops off a train. Each railcar has a visible identity and an intended destination.
2. The player sorts the cars in arrival order. Each classification track builds a train for one destination and shows a countdown to its scheduled departure.
3. Placing a car on the wrong track costs points immediately. A full track cannot accept another car.
4. On each scheduled visit, the locomotive drops off the inbound train and collects the cars waiting for its home location, even if the track is only partly full. The track countdown shows the time until this pickup. Reaching capacity early leaves the track blocked until pickup.
5. A completed train earns points when it leaves. The locomotive travels home and back. Cars that went to the wrong location come back for another sorting attempt on that locomotive's next visit. The delay depends on how far they traveled. See [railcar identity](schema/0001-railcar-identity.md).

For example, Regina's track fills with 18 seconds left on its clock. Three seconds later a Regina car needs a track. Regina is still blocked for 15 seconds. The player must divert that car to a track with room. The Regina locomotive clears the track on its scheduled visit.

## Capacity and interlocks

Use physical length. A track holds about 20 average cars, with room for more short cars or fewer long ones. Evaluate whether the particular car fits. A track too short for an autorack may still have room for a hopper.

For each approaching car, disable any branch that leads only to inactive tracks or tracks without room for that car. Show a red signal and lock indicator, and set the switch toward the available branch. Apply the same rule upstream if a whole group of tracks is unavailable. When no track can accept the next car, hold it at the hump while pickup clocks continue. Resume when it has a safe route.

Reserve space for moving cars in release order. Move reservations as routes change and preserve a safe route for every released car. When two hoppers compete for the last space, the earlier car has priority. A pickup takes only coupled cars. Reservations for cars still rolling remain in force.

When a car passes the first switch that puts the intended track out of reach, record whether that track could have accepted the car at that instant, accounting for earlier reservations. In Sequential mode, preserve a forced diversion if the destination was full when control passed to the next car. A later pickup cannot turn that diversion into a strike. For the full-train bonus, the coupled cars must leave less room than the shortest available car requires.

## Progression

Start at level 1 and advance without pausing after every 20 correct assignments. Display progress within the level. The release cadence and active track count influence the timetable for each new round trip.

| Level | Active tracks | Seconds between cars |
| --- | ---: | ---: |
| 1 | 4 | 8 |
| 2 | 4 | 6 |
| 3 | 6 | 6 |
| 4 | 6 | 5 |
| 5 | 8 | 5 |
| 6 | 8 | 4 |
| 7 | 10 | 4 |
| 8 | 12 | 4 |
| 9 | 14 | 4 |
| 10 | 16 | 4 |
| 11 and above | 16 | Progressively shorter down to 1.75 |

Release frequency drives most of the difficulty increase. Cars accelerate down the hump and slow through retarders before coupling. At level one the default `FirstSwitchSeconds` gives players 3.5 seconds from release to the first switch. The extra approach time decreases by 0.25 seconds each level, reaching the original 1.25-second window at level ten. At higher levels the whole descent gradually speeds up. Old saves, recordings and rules files without this setting keep their original timing. Launch spacing and time between later switches are independent of this extra approach time.

| Stage | Seconds to coupling | Seconds between releases | Typical cars moving |
| --- | ---: | ---: | ---: |
| Beginner | 10.25 | 8 | 1–2 |
| Intermediate | 8 | 4 | 2 |
| Advanced | 7.5 | 2.5 | 3 |
| Expert | 7 | 1.75 | 4 |

## Scoring and game over

Multiply positive awards by the current level. Penalties stay fixed. Score each placement once, including when a returning car is sorted again.

| Event | Base points | Failure streak |
| --- | ---: | --- |
| Correct placement, including a successfully reprocessed car | +10 | Reset to zero |
| Avoidable misroute | −25 | Increase by one |
| Forced misroute | −10 | Unchanged |
| Departure with at least one correct car | +50 | Unchanged |
| All cars on a nonempty departure are correct | +100 additional | Unchanged |
| Full departure with every car correct | +250 additional | Unchanged |

End the run immediately on the third avoidable misroute in the streak. For example, two avoidable misroutes, a forced misroute and one more avoidable misroute end the run. A correct placement after the forced misroute would reset the streak.

At level 2, a full and completely correct train earns (50 + 100 + 250) × 2 = 800 departure points. An empty pickup earns nothing. A mixed train with at least one correct car earns 100 departure points at that level.

## Setting and destinations

The fictional Canadian Prairie yard serves real cities. Use original railway liveries, grain elevators, industrial facilities, farmland and open skies. Compress round-trip times while preserving the relative travel distances.

| Track | Location | Code |
| ---: | --- | --- |
| 1 | Regina | REG |
| 2 | Moose Jaw | MJW |
| 3 | Saskatoon | SAS |
| 4 | Winnipeg | WPG |
| 5 | Brandon | BRN |
| 6 | Thunder Bay | THB |
| 7 | Calgary | CGY |
| 8 | Edmonton | EDM |
| 9 | Medicine Hat | MDH |
| 10 | Vancouver | VAN |
| 11 | Kamloops | KAM |
| 12 | Prince George | PRG |
| 13 | Lethbridge | LET |
| 14 | Red Deer | RDR |
| 15 | Yorkton | YKT |
| 16 | Prince Albert | PAT |

## Presentation

Use an elevated photorealistic 3D view from the hump looking downhill. Keep the camera stable during play, with optional mouse zoom and rotation and a shortcut to restore the default view. Show distinctive car types, numbers, weathering, moving switch points, ballast, sleepers, industrial scenery, lighting, shadows and locomotive exhaust. Keep destination labels, capacity gauges and pickup clocks readable at every zoom. Show level progress, score and failure streak above the yard.

Cycle through daylight, dusk, night and dawn. Use yard floodlights and locomotive headlights after dark. Include clear conditions, rain with reflective surfaces, and blowing snow. Weather affects the scene only in the initial game. Handling, timing and scoring remain consistent across conditions.

Use positional sound for engines, wheel clatter, switch mechanisms, brakes, couplers, retarders and horns. Include environmental sounds and a subtle warning on a misroute. Give machinery, ambience, alerts and optional music independent volume controls. Music starts off.

## Application and storage

Use Go for the simulation, Wails v3 for the desktop application, Three.js for WebGL rendering, and SQLite for local storage. Persist player profiles, high scores, personal records, game statistics, unlocked levels, saves, settings, and definitions of railcars, locations and locomotives. Use versioned migrations and editable definitions for rolling stock, routes, assets, scoring, weather, track layout and difficulty.

Save at every level change, train arrival and departure. Also save periodically, on pause and on exit. While closed, the yard clock stands still. Resume the entire simulation after a brief countdown. See [saved games and replays](schema/0003-saves-and-replays.md).

Allow for optional hazardous material classifications in the car data. Defer segregation rules until the base game has been playtested and balanced.

## Timing and throughput

A misroute occupies one trip to the wrong yard, a sorting period of about the same length, and a trip home. A 60-second leg gives a 180-second absence from departure until arrival back at the receiving yard. Waiting for the first pickup and waiting in the receiving queue are additional delays.

For a continuous cut of 20 cars, the first car starts at time zero. The last couples after 19 release intervals plus one rolling time. For evenly mixed freight, expected cars per destination equal the number of cars processed divided by the number of active destinations. To average 15 cars on 16 tracks, process 240 cars, equivalent to twelve 20-car trains. At 4 seconds per car this takes 16 minutes of steady traffic. Stagger pickups to keep trains moving throughout that period. Actual departure loads depend on capacity, the starting cars, misroutes and traffic surges.

For new departures, multiply each route's base one-way time by the larger of 1 and (active tracks × seconds per release ÷ 18). The three legs take equal time. Existing countdowns remain unchanged. The denominator is a playtest tuning value. Inbound train sizes vary with expected demand and receiving yard backlog.

### Balance measurements

`TestDepartureLoads` runs an automated operator for three simulated hours at each fixed level, discarding the first 30 minutes. The operator selects the correct branch when possible. These samples use seed 42. The hold rate measures ticks beyond a scheduled release with no car released, including both empty queues and lack of space.

| Level | Active tracks | Time for 20 uninterrupted cars | Pickups measured | Mean cars per pickup | Hold rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 4 | 160 s | 95 | 11.7 | 0.0% |
| 6 | 8 | 84 s | 183 | 12.2 | 0.4% |
| 10 | 16 | 84 s | 163 | 13.0 | 0.9% |
| 16 | 16 | 40.25 s | 382 | 13.4 | 0.6% |
