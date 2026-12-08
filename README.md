# Crosshair Lab — Browser FPS Aim Trainer (Valorant-focused)

## Run
```
bun install
bun run dev   # http://localhost:8080
```
No account needed: settings and history are stored in localStorage. Only the optional AI match coach sends data (explicitly submitted notes plus selected local stats) to a server function.

## Features
- 19 playable drills (Canvas + Pointer Lock): Microshot Precision, Passive Flow, Flick & Stop, Vertical Control, Smooth Tracking, Track Switching, Ordered Target Switch, Click Timing, Angle Switch & Return, Reaction Test, Crosshair Placement, Pre-Aim Sequence, Angle Clearing (with per-round review), First-Bullet Accuracy, Move/Stop/Shoot (WASD), Burst & Reset, Counter-Strafe Duel, Peek Duel and a Movement Feel Calibration.
- Real sensitivity: deg/count = yaw × sens (Valorant 0.07, CS2 0.022, OW2 0.0066) or custom cm/360. Converter, measured-360 comparison, physical DPI estimator, in-trainer 360 test. Sensitivity only changes when you press Save/Apply.
- Easy/Medium/Hard/Custom difficulty + benchmark mode (fixed seed) for day-to-day comparison.
- Separate metrics: accuracy, median/avg acquisition, reaction (movement onset), overshoot/undershoot, corrections, tracking time-on-target, switch & reacquire time, vertical vs horizontal accuracy, placement error, headshot rate, frame-time spikes.
- Routine playlists (`/routines`): 10-minute pre-ranked warmup, adaptive weakness circuit and rank-targeted circuits with auto-advance, an aggregate scorecard and a shareable performance card (score, accuracy, median reaction, eDPI).
- Recoil and bot mechanics (training approximations, not Valorant's real tables): **Burst & Reset** (view climb + bloom, per-bullet hit rates, spray count), **Counter-Strafe Duel** (ADAD bot that counter-strafes; scores shots fired as it stops), **Peek Duel** (shoulder and jiggle peeks; wasted shots at a hidden enemy), and **hold-drift** (crosshair jitter, error and height bias while holding an angle) on Crosshair Placement, Pre-Aim, Angle Clearing and Peek Duel.
- **Movement Feel Calibration**: strafe, stop and click when you'd trust the shot (marker hidden); Apply sets the accurate-speed threshold and optionally fits friction to your stop time.
- Gunshot and kill sounds (Settings → Feedback): built-in synthesized sounds, or choose your own audio file per slot. Custom files stay in your browser (IndexedDB) and are never uploaded or committed. No third-party game audio or models are bundled.
- **First-person 3D weapon** (Settings → Display): a hand and rifle drawn with Three.js over the game, with fire kick, muzzle flash, sway, walk bob and an inspect animation (F). Five original skins (patterns, glow), a right/left-handed option and a live preview; each skin has its own synthesized gunshot via Gunshot → "Match my skin". Three.js loads on demand, and the game works without WebGL. Models, skins and sounds are original — no third-party game assets are included.
- PSA sensitivity finder (paired 30-second tests), Valorant crosshair import, movement/tap-timing guides, hit sounds and hitmarkers.
- Post-session shot dispersion map and flick-path review; AI match-notes coach with drill recommendations grounded in your stats.
- Statistics (trends, weekly consistency, difficulty breakdown, PBs) and a rule-based coach with a daily 30–45 min plan.

## Limitations (honest)
- Browsers cannot read hardware DPI; DPI is configured or estimated.
- `movementX` is 1:1 with mouse counts only when OS acceleration is off (Chromium's `unadjustedMovement` helps).
- Projection, FOV (Hor+ from your reference aspect) and movement physics approximate, but do not replicate, Valorant's engine. Input latency is higher than native.
- Grip pressure and similar physical factors are not measured.

## Architecture
- `src/game/engine.ts` — rAF loop, camera, projection, hit tests, telemetry, rendering (no React re-renders during play).
- `src/game/scenarios.ts` — drill definitions (spawn/update/hit hooks).
- `src/lib/sens.ts` — sensitivity math. `src/lib/store.ts` — localStorage store. `src/lib/coach.ts` — coaching rules.
- `src/game/mechanics.ts` — pure recoil, bot, hold-drift and calibration logic. `src/lib/routines.ts` — routine definitions and aggregate math. `src/routes/*` — Dashboard, Play, Library, Routines, Calibration, Stats, Plan, Settings.

## Optional local GLB viewmodels

The existing original 3D gun, arm, five skins, and UI remain the default. To preview your own models without uploading them, open **Settings → Display → Optional local GLB models**, choose a `.glb` for the **weapon** and/or **arm**, then start a drill. Imports are temporary for the current browser session and do not sync to GitHub, the server, or other devices. Each file is limited to 160 MiB. The loader picks one visible variant from multi-variant GLBs, normalizes its size, and applies the existing fire/inspect/bob animation to the rig. Imported rifles are oriented to face forward in first person. Character-arm exports with hands hanging in a rest pose (including the supplied Hush Arm GLB) cannot naturally hold a rifle without skeletal posing. The importer skips those incompatible arms and hides the old primitive arm cylinders on custom rifles rather than displaying disconnected parts. The original built-in weapon and hands remain unchanged. Files with incompatible rigs, orientations, or materials may need preparation in Blender; imported models do not include animation clips. You must have permission to use any imported models; do not commit or deploy extracted third-party game assets.

## Weapon timing approximation

First-Bullet Accuracy, Burst & Reset, movement and duel drills now enforce an approximate weapon firing interval (Vandal 9.75 shots/s, Phantom 11 shots/s). Other aim drills stay uncapped. These rates and simulated movement, recoil and hit detection do **not** reproduce Riot's gameplay engine, networking, spread tables or hit registration.
