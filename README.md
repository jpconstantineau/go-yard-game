# Yardmaster

A Windows desktop hump-yard arcade game. Route individual freight cars to sixteen Canadian destinations, keep an eye on pickup clocks and recover misrouted cars when their locomotives return.

## Play

Launch `bin/Yardmaster.exe` after building. The question mark in the arcade menu opens a short practice route. Choose an operator name to keep a separate save. Enter starts a new game. Resume restores your shift after a countdown.

Yardmaster opens maximized. Sequential is the default control mode. Change it in Settings and Yardmaster remembers your choice across launches for all operators, including when you resume a saved shift.

- **Sequential switches** — The gold circle stays with the lead car until you set or pass all its available switches. Press ← or → to choose a direction and advance immediately. If a car ahead still occupies the switch, your choice takes effect when it clears. Press ↑ or ↓ to browse the current route without setting a switch. If no other car needs a decision, ↑ reopens the last available switch.
- **Individual switches** — Use `5`, then `R Y`, then `D F H J`, then `Z X C V B N M ,` from the hump outward. Click a switch or tap its key to reverse it. Dark switches are locked.
- **Route trace** — Press F3 or use Settings to toggle the guide. The line stays solid green until the first switch that sends the car off course, then turns dashed red. Correct that switch to see how far the green line extends. Each line stops at the next car or the end of the track. The gold outline marks the destination shown beside the hump.
- **Camera** — Drag to rotate, scroll to zoom and press Home to reset.
- **Inspect the yard** — Press F2 or click the camera. Cycle through both locomotives, six freight cars, switch fan and grain terminal with the arrow keys. Drag to orbit, scroll to zoom and press Escape to close. A live shift pauses during inspection.
- **Pause** — Press Space or Escape to pause and save. The clock stops while paused or closed.

The first four tracks are Regina, Brandon, Medicine Hat and Lethbridge. Look just left of the hump for the current destination and first-switch countdown. The next three cars appear just right of the hump. New shifts give you 3.5 seconds before the first switch at level one. That window shortens by a quarter second per level until level ten.

When the receiving yard empties, the preview counts down to the next train. After 10 seconds, an extra train arrives unless a scheduled train is due within the next 10 seconds. The pickup clocks keep running as usual.

By default, 20 correct assignments advance you one level. Three consecutive avoidable mistakes end the shift. Each correct assignment resets the mistake count. A forced diversion costs points but leaves the streak unchanged. Saved shifts and replays retain their original scoring and level rules.

## Build on Windows

Use Go 1.26+, Node.js with npm, WebView2, and Wails v3.1.0. To install the matching CLI, run `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.1.0` and ensure the Go bin directory is on PATH. No C toolchain or separate database server is required.

| Command from the repository root | Result |
| --- | --- |
| `wails3 dev` | Native window, frontend hot reload, Go file watcher and background TypeScript check |
| `wails3 build` | Generate bindings, test Go, type-check and bundle the frontend, then write `bin/Yardmaster.exe` |
| `go test -v ./...` | Run the simulation, balance and SQLite tests without the desktop window |

The build installs frontend dependencies from the lockfile. The initial build needs network access. The Windows executable contains the frontend and runs offline.

## Data and tuning

The game keeps SQLite data in `%APPDATA%\Yardmaster\yardmaster.db`. Set `YARDMASTER_HOME` to isolate another installation or test session. Changing operator names selects another profile. Rankings are shared on the same installation.

To tune future shifts, copy [rules.json](rules.json) to the game data directory and edit that copy while the game is closed. Existing saves and recordings keep their original balance rules. Lengths are centimetres. Release intervals and base journey times are seconds. The simulation runs at 20 ticks per second.

The renderer combines locally bundled GLB models of a Western Pacific GP7, an EMD SD40 and six freight cars plus Three.js industrial scenery with scanned surfaces, glTF plants and HDR lighting. The [asset credits](frontend/public/ARTWORK.md) list the sources. The overview uses lower-detail versions of the same models at distance. Train pickups use simplified movements. Web Audio synthesizes machinery, warnings and ambient sounds. Hazardous cargo rules remain future work.

See [gameplay](docs/gameplay.md), the [glossary](GLOSSARY.md), [development notes](docs/development.md) and [save format](docs/schema/0003-saves-and-replays.md).
