<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Gameplay lives in `src/game/engine.ts` (imperative Canvas + rAF) and drills in `src/game/scenarios.ts`; React only mounts/overlays — keeps gameplay free of re-renders.
- All persistence is localStorage via `src/lib/store.ts` (useSyncExternalStore with server snapshot) — app must work offline without accounts.
- Sensitivity math only in `src/lib/sens.ts`; never mutate the saved profile without explicit user action.
- PSA comparisons use the existing Canvas engine with fixed benchmark conditions and temporary settings; return results to the finder without saving ordinary history so experimental sensitivities do not pollute coaching evidence.
- Match coaching uses a validated public POST server function and AI Gateway Responses; only explicitly submitted notes and selected local training evidence leave the device, so offline gameplay and account-free use remain unchanged.
- Match-coach input/output schemas and evidence projection live in `src/lib/match-coach.ts`; validate recommended drill IDs and cited sessions before rendering to prevent nonexistent drills or invented evidence references.
- Hit feedback (audio/hitmarkers/particles) lives in `src/game/feedback.ts` as synthesized Web Audio, unlocked on the pointer-lock click — no audio assets, works offline.
- Static crosshair parsing and shared Canvas rendering live in `src/lib/crosshair.ts`; only explicit Apply replaces the saved crosshair so malformed codes cannot mutate settings.
- Combat timing helpers live in `src/game/combat.ts`; engine HUD and drill spread use the same timing/accuracy rules to avoid contradictory feedback, with reset presets explicitly marked as training approximations.
- Shot dispersion/flick-path capture lives in `src/game/analytics.ts` (coords in target radii); only the newest sessions keep detail arrays to stay inside localStorage limits.
- Routine definitions and aggregate math live in `src/lib/routines.ts`; the runner uses the existing Canvas engine, saves each completed drill locally, and auto-advances after a pausable results review. Performance cards are generated on-device and must show only measured values.
- Recoil, strafe/peek bots, hold-drift and calibration math live in `src/game/mechanics.ts` (pure, unit-tested). Scenarios use the optional `afterShot`, `keepAlive` and `summary` hooks; recoil/movement values are training approximations and must stay labelled as such. Calibration never changes saved settings without an explicit Apply.
- The first-person weapon lives in `src/game/viewmodel/` (`skins.ts` data, `anim.ts` pure maths, `model.ts` primitives, `viewmodel.ts` renderer). It is created from `GameView` via dynamic import so three.js stays out of the main bundle, and must degrade silently without WebGL. Keep all models, skins and sounds original; never add assets extracted from commercial games.
