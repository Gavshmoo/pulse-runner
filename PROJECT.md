# Project: PULSE RUNNER

## Overview
**PULSE RUNNER** is a mobile-first, 60fps neon sci-fi endless arcade game built for iPhone Mobile Safari and installable as an offline-ready PWA. Players steer a glowing pulse craft with one-thumb relative touch drag (or keyboard fallback), collect energy orbs, graze red hazards for combo multipliers, grab 4 distinct power-ups, and survive an escalating surge with procedural Web Audio SFX and local high-score persistence.

## Architecture
- **Zero-Build Native ES Modules**: Vanilla JavaScript ES Modules (`"type": "module"`) requiring no bundler, runnable directly in iOS Safari, Chromium, WebKit, and Node.js `v22.23.5` (`node --test`).
- **Pure Engine / I-O Separation**:
  - `src/engine/` is 100% pure, deterministic, zero-DOM, and Node-testable (`stepSimulation(state, input, dt, rng)`).
  - Instead of calling audio or canvas APIs inside simulation, `stepSimulation` appends structured `SimulationEvent` objects to `state.frameEvents`, which `src/main.js` dispatches to `soundEngine` and `canvasRenderer`.
  - `src/render/`, `src/audio/`, `src/input/`, `src/storage/`, and `src/ui/` implement clean browser I/O adapters around the engine.
- **Virtual Coordinate Space**: Logical arena `390 × 844` (standard iPhone portrait aspect ratio). `canvasRenderer` scales/letterboxes cleanly to any viewport with capped Retina DPR (`Math.min(dpr, 2)` or safe pixel budget) and `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`. `inputController` maps screen CSS pixel deltas to logical arena units.

## Code Layout
```text
/home/antigravity/
├── index.html                  # App shell, iOS/PWA meta tags, HUD & overlay DOM
├── styles.css                  # Safe-area responsive layout, neon glassmorphism UI
├── manifest.webmanifest        # PWA manifest (standalone, portrait, opaque PNG icons)
├── sw.js                       # Service worker for offline static asset caching
├── package.json                # { "type": "module", "scripts": { "test": "node --test tests/*.test.js" } }
├── assets/
│   ├── icon.svg                # Vector app icon
│   ├── apple-touch-icon.png    # 180x180 opaque PNG for iOS Home Screen
│   ├── icon-192.png            # 192x192 opaque PNG for PWA manifest
│   └── icon-512.png            # 512x512 opaque PNG for PWA manifest
├── src/
│   ├── main.js                 # Composition root, rAF loop, visibility auto-pause, SW register
│   ├── engine/                 # Pure deterministic simulation (zero DOM)
│   │   ├── constants.js        # Balance constants, palette, ARENA_WIDTH/HEIGHT, enums
│   │   ├── rng.js              # Seedable mulberry32 PRNG
│   │   ├── collision.js        # Circle-circle, graze ring, circle-line-segment geometry
│   │   ├── state.js            # createInitialState(options) factory
│   │   └── simulation.js       # stepSimulation(state, input, dt, rng)
│   ├── render/
│   │   └── canvasRenderer.js   # Retina DPR Canvas 2D renderer, particles, screen shake, reduced-motion
│   ├── audio/
│   │   └── soundEngine.js      # Procedural Web Audio API SFX, iOS gesture unlock & interrupted recovery
│   ├── input/
│   │   └── inputController.js  # Relative pointer/touch drag (pointerId-tracked) + keyboard fallback
│   ├── storage/
│   │   └── persistence.js      # Versioned localStorage wrapper (pulse_runner_v1) with injectable storage
│   └── ui/
│       └── hudController.js    # Safe-area HUD & Title/Pause/Game-Over overlay binding
└── tests/
    ├── simulation.test.js      # Core loop, scoring, combo, power-ups, difficulty, game over
    ├── collision.test.js       # Geometry & graze edge cases
    └── persistence.test.js     # Storage read/write/fallback & high-score update tests
```

## Feature Inventory
Every Survey feature assigned a milestone (none unassigned).

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Deterministic Simulation Engine | Pure `stepSimulation(state, input, dt, rng)` with clamped `dt`, `PHASE` state machine (`title`, `playing`, `paused`, `game_over`), and `frameEvents` | M1 | survey_2 |
| 2 | Core Movement & Arena Bounds | Logical `390×844` arena; relative drag delta (`moveDx, moveDy`) + keyboard velocity (`axisX, axisY`) clamped to arena | M1 | survey_2 |
| 3 | Hazard Types & Progressive Difficulty | Pulse Meteor (linear), Seeker Dart (unlocks 10s, tracks X), Laser Sweep (unlocks 22s, 0.8s telegraph + 0.45s beam); `difficulty = 1 + elapsed/25` | M1 | survey_2 |
| 4 | Orbs, Near-Miss Graze & Combo Multiplier | Orbs (`+10 × combo`), Graze ring (`+5 × combo` + `+0.25x` once per hazard), Combo `1.0x–8.0x` with 3.5s decay | M1 | survey_2 |
| 5 | Four Power-Ups | Shield (absorbs 1 hit + radial clear + 1.2s i-frames), Chrono (0.45x hazard speed 5s), Magnet (220px pull 6s), Overdrive (4.5s invuln + ram kills `+25 × combo`) | M1 | survey_2 |
| 6 | Local High-Score & Stats Persistence | `localStorage` (`pulse_runner_v1`) storing `highScore`, `bestCombo`, `totalRuns`, `totalOrbs`, `muted` with safe `try/catch` fallback | M1 | survey_2 |
| 7 | Retina DPR Canvas 2D Renderer | Deep-space synthwave visuals, ship/trail, glowing orbs/hazards/lasers, event-driven particles, screen shake, `prefers-reduced-motion` support, capped DPR + `setTransform` | M2 | survey_2, survey_3 |
| 8 | iOS-Safe Touch & Keyboard Input | `pointerId`-tracked `pointerdown`/`move`/`up`/`cancel`, `{ passive: false }` `touchmove` & `gesturestart` `preventDefault()`, plus `WASD`/`Arrow`/`Space`/`P`/`Escape` | M2 | survey_2, survey_3 |
| 9 | Procedural Web Audio Engine | Synthesized SFX for all `frameEvents`, iOS gesture unlock, `"suspended"` & `"interrupted"` recovery on `visibilitychange`, mute toggle, headless no-op fallback | M2 | survey_2, survey_3 |
| 10 | Safe-Area HUD & Overlays | Title screen, live HUD (score, combo bar, active power-up timers, >=44px mute/pause buttons), auto-pause on `visibilitychange`, Pause & Game Over overlays | M2 | survey_2, survey_3 |
| 11 | iOS Viewport & Zero-Scroll Layout | `viewport-fit=cover`, `position: fixed; inset: 0; height: 100dvh; overflow: hidden; overscroll-behavior: none; touch-action: none`, `env(safe-area-inset-*)`, `-webkit-touch-callout: none` | M2 | survey_3 |
| 12 | PWA & Home Screen Support | `manifest.webmanifest`, `apple-mobile-web-app-capable`, `black-translucent`, opaque 180×180 `apple-touch-icon.png` + 192/512 PNGs, offline `sw.js` | M2 | survey_2, survey_3 |
| 13 | E2E Mobile & Desktop Verification | Automated Playwright E2E suite (WebKit & Chromium mobile viewports + touch/keyboard) passing Tiers 1–4 + Tier 5 adversarial hardening | M3 | survey_1, survey_3 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | Core Engine & Persistence | `package.json`, `src/engine/*`, `src/storage/persistence.js`, `tests/*.test.js` | none | DONE (19/19 unit tests pass, CLEAN audit) |
| 2 | Renderer, Audio, Input, UI & PWA | `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, `assets/*`, `src/render/*`, `src/audio/*`, `src/input/*`, `src/ui/*`, `src/main.js` | M1 | DONE (19/19 unit + Playwright live pass, CLEAN audit) |
| 3 | Final Milestone (E2E Pass & Tier 5) | Pass 100% of E2E Tiers 1–4 (`TEST_READY.md`), then Tier 5 adversarial coverage hardening | M1, M2, E2E Track | DONE (30/30 unit tests, 108/108 E2E Tiers 1–5 WebKit+Chromium, Whole-Project CLEAN audit, Tier 5 no remaining gaps) |

## Interface Contracts

### `src/engine/constants.js`
- `ARENA_WIDTH = 390`, `ARENA_HEIGHT = 844`
- `PHASE = { TITLE: 'title', PLAYING: 'playing', PAUSED: 'paused', GAME_OVER: 'game_over' }`
- `POWERUP_TYPE = { SHIELD: 'shield', CHRONO: 'chrono', MAGNET: 'magnet', OVERDRIVE: 'overdrive' }`
- `HAZARD_TYPE = { METEOR: 'meteor', SEEKER: 'seeker', LASER: 'laser' }`

### `src/input/inputController.js` → `simulation.js`
- `InputState`: `{ moveDx: number, moveDy: number, axisX: number, axisY: number, pausePressed: boolean }`
- `createInputController(element, doc, getScale)` → `{ consumeFrameInput(): InputState, destroy(): void }`
- `consumeFrameInput()` returns `InputState` and resets `moveDx`, `moveDy`, `pausePressed` to `0`/`false`.

### `src/engine/state.js` & `src/engine/simulation.js`
- `createInitialState(options?)` → `GameState`
- `startRun(state)` → resets run entities/stats and sets `state.phase = PHASE.PLAYING`
- `togglePause(state)` → toggles between `PLAYING` and `PAUSED`
- `stepSimulation(state, input, dt, rng)` → clears `state.frameEvents`, advances simulation for clamped `dt <= 0.05`, appends `SimulationEvent` objects (`orb_collected`, `graze`, `powerup_collected`, `shield_break`, `overdrive_kill`, `laser_fire`, `player_hit`, `game_over`), returns `state`.
- `state.stats`: `{ score, elapsedSeconds, orbsCollected, grazes, maxCombo, overdriveKills }`
- `state.activeEffects`: `{ shield: boolean, chronoRemaining: number, magnetRemaining: number, overdriveRemaining: number, invulnRemaining: number }`

### `src/render/canvasRenderer.js`
- `createCanvasRenderer(canvas, win?)` → `{ resize(width, height, dpr), render(state, dt), getLogicalScale() }`

### `src/audio/soundEngine.js`
- `createSoundEngine({ muted })` → `{ unlock(), setMuted(bool), isMuted(), playEvents(events), playNewHighScore() }`

### `src/storage/persistence.js`
- `createPersistence(storage?)` → `{ load(), save(data), recordRun({ score, maxCombo, orbsCollected }), setMuted(bool) }`
- `recordRun` returns `{ data, isNewHighScore }`.

### `src/ui/hudController.js`
- `createHudController(doc, handlers)` where `handlers = { onStart, onPause, onResume, onRestart, onToggleMute }` → `{ sync(state, persistedData, isNewHighScore) }`.
