# Yardmaster development plan

The Windows desktop application uses Wails v3. Go owns the simulation, rules, input order, scoring and SQLite storage through `modernc.org/sqlite`. TypeScript and React handle menus and the heads-up display. Live games and attract mode share a Three.js renderer and Web Audio engine.

The renderer in `frontend/src/yard.ts` controls the camera, weather, lights and train positions. In `frontend/src/render`, `fleet.ts` loads the eight locally packaged GLBs, selects detail by distance and batches instances, `track.ts` sweeps the rail profiles, and `industry.ts` builds the industrial sites and scatters vegetation. `materials.ts` batches parts and reporting marks and blends the local material scans. `lens.ts` applies depth effects in close views on hardware with floating-point render targets. Vite packages the [art library](../frontend/public/ARTWORK.md) for offline use. F2 opens a separate inspection siding without adding vehicles to the simulation.

## Measuring graphics startup

Measure two intervals separately in a production build with a fresh `YARDMASTER_HOME`. Time the webview from navigation to the first painted menu, then time New Game from input to the first yard frame with the countdown. Keep the resolution and time spent on the menu consistent. Compare with the same GPU and repeat for a warm profile. Capture images in a separate run since reading pixels back from the GPU can stall rendering.

The initial close-up and gameplay require different shader programs. The close-up uses the lens render target and the locomotive spotlight. Gameplay draws directly to the screen with that spotlight off. Batch compilation for the close-up after binding its target, then prepare the gameplay variants once the menu is visible. Compiling before the target and lighting are set can leave the driver compiling again at the first draw.

## Track alignment and rolling stock

The two groups of eight tracks follow the general arrangement in [Sakasita, Track Geometry, figures 1 and 12](https://rosap.ntl.bts.gov/view/dot/75568/dot_75568_DS1.pdf). [Railroad Classification Yard Technology Manual, chapter 11](https://rosap.ntl.bts.gov/view/dot/32572/dot_32572_DS1.pdf#page=119) informed the choice of No. 7 equilateral turnouts, the 14-foot spacing within each set of four tracks and the curvature target. Service lanes separate sets. The geometry is a game adaptation. No particular yard is reproduced.

The shared path in `alignment.ts` integrates changes in heading, approximates arc length with samples and places each car along the chord between the two truck centres. The Go simulation defines when the car crosses a switch. The renderer interpolates distance between these ticks and brakes to a stop on the chosen track. The time scale remains accelerated for gameplay.

Each GLB contains Detail and Distance nodes with embedded textures. Mesh dimensions are normalized by axis, with the long axis along Z and the wheel tread at Y zero. Runtime scale comes from the model table and the car length stored in the run. No network access or model conversion is needed for a new build. Run `node --test frontend/tests/alignment.test.mjs` with Node 22.18+ to check curve radii, turnout angles, route continuity and packaged assets.

## Build targets

After installing the [prerequisites](../README.md), use one command per workflow.

- `wails3 dev` starts the native app and Vite, generates TypeScript bindings from the Go services and watches for changes. Run the TypeScript checker alongside the development server so edits appear without waiting for a full check.
- `wails3 build` refreshes bindings, checks TypeScript, runs the Go tests, bundles the frontend and produces the Windows executable. A failed check stops the build.

Both Windows builds embed [Yardmaster.ico](../build/windows/Yardmaster.ico) using Wails’ Windows resource generator. The executable supplies the icon for the window, taskbar and desktop shortcuts. After changing the [gold switch](../frontend/src/mark.svg), run `./build/windows/MakeIcon.ps1` in PowerShell on Windows to refresh all ten icon sizes before building. The converter expects a single stroked path in the original 48 × 40 view box.

See the [Wails build guide](https://v3.wails.io/guides/build/building/), [Wails service bindings](https://v3.wails.io/quick-start/first-app/) and [Vite TypeScript guidance](https://vite.dev/guide/features.html#transpile-only).

## Acceptance checks

Use automated Go tests for routing, interlocks, scheduling, scoring, replay and SQLite recovery. Use Computer Use to play the actual Windows desktop application. Keep test profiles and scores separate from the player's data.

1. Observe the arcade overlay, audible demo and top ten. Start a game and verify the countdown and first three previews.
2. Operate individual switches, then try sequential controls. Confirm that a locked switch cannot move under a car and that simultaneous cars remain readable.
3. Follow a correctly routed car and a misroute. Check score, streak, a timed pickup and a returning car.
4. Pause, close, reopen and resume. Check that moving cars and timers continue from the save after the countdown.
5. Finish a game. Verify the leaderboard, audible replay and return to live play. Confirm that watching a replay cannot create another high score.
6. Check zoom, camera reset, readable labels at night and in bad weather, and the independent sound controls.

## Windows verification

The Windows build ran on Go 1.26.5 and Wails 3.1.0 with WebView2. Both development and release workflows launched successfully. The development TypeScript watcher reported zero errors. All eight Go tests and `go vet ./...` passed.

The original desktop play-test in a separate data directory covered the demonstration, keyboard start, individual and sequential controls, scoring, pause, exit, reopening, resume, the departure bonus and game over. The saved game returned with the same moving Lethbridge car, one strike, −25 points and 18 seconds to the Regina pickup. A correct placement cleared the strike. Regina departed for 150 points. Under the original five-strike rules the 180-point completed run appeared in first place. The release build reopened in best-run replay mode with that result still present.

For the updated Sequential controls, a level 16 test save slowed two moving cars for visual inspection. The gold circle followed Regina through the third and fourth switches, then moved to Prince Albert's first switch with the destination card and track outline. The HUD showed three strike slots and a 20-car level. Automated tests exercise the same handoff at full speed, including a run with no input and three cars sharing switches.

The initial view hid the ends of the tracks behind the clocks. The revised camera showed the waiting cars and the full switch tree. Automated tests covered the long shift, replay equality, remote returns, capacity, level changes and cross-profile rankings. The complete weather cycle, audio output, tutorial and every camera angle still need manual verification.
