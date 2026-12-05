# Crosshair Lab — Browser FPS Aim Trainer (Valorant-focused)

## Run
```
bun install
bun run dev   # http://localhost:8080
```
No account needed: settings and history are stored in localStorage. Only the optional AI match coach sends data (explicitly submitted notes plus selected local stats) to a server function.

## Features
- 15 playable drills (Canvas + Pointer Lock): Microshot Precision, Passive Flow, Flick & Stop, Vertical Control, Smooth Tracking, Track Switching, Ordered Target Switch, Click Timing, Angle Switch & Return, Reaction Test, Crosshair Placement, Pre-Aim Sequence, Angle Clearing (with per-round review), First-Bullet Accuracy, Move/Stop/Shoot (WASD).
- Real sensitivity: deg/count = yaw × sens (Valorant 0.07, CS2 0.022, OW2 0.0066) or custom cm/360. Converter, measured-360 comparison, physical DPI estimator, in-trainer 360 test. Sensitivity only changes when you press Save/Apply.
- Easy/Medium/Hard/Custom difficulty + benchmark mode (fixed seed) for day-to-day comparison.
- Separate metrics: accuracy, median/avg acquisition, reaction (movement onset), overshoot/undershoot, corrections, tracking time-on-target, switch & reacquire time, vertical vs horizontal accuracy, placement error, headshot rate, frame-time spikes.
- Routine playlists (`/routines`): 10-minute pre-ranked warmup, adaptive weakness circuit and rank-targeted circuits with auto-advance, an aggregate scorecard and a shareable performance card (score, accuracy, median reaction, eDPI).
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
- `src/lib/routines.ts` — routine definitions and aggregate math. `src/routes/*` — Dashboard, Play, Library, Routines, Calibration, Stats, Plan, Settings.
