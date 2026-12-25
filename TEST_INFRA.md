# PULSE RUNNER — E2E Test Infrastructure & Opaque-Box Contracts

## 1. Environment & Tooling
- **Runtime:** Python `3.12.16`
- **Browser Automation:** `playwright 1.65.2` (sync API, pure stdlib runner — no `pytest` dependency)
- **Installed Browsers:** `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright` (`webkit` and `chromium`)
- **Local HTTP Server:** Ephemeral `ThreadingHTTPServer` (`127.0.0.1:0`) serving `/home/antigravity` with strict MIME mappings:
  - `.webmanifest` → `application/manifest+json`
  - `.js`, `.mjs` → `application/javascript; charset=utf-8`
  - `.svg` → `image/svg+xml`
  - `.png` → `image/png`
  - `.css` → `text/css; charset=utf-8`
  - `.html` → `text/html; charset=utf-8`
  - `.json` → `application/json; charset=utf-8`

## 2. Browser Profiles
| Profile | Viewport | DPR | `has_touch` | `is_mobile` | Purpose |
|---|---|---|---|---|---|
| `mobile_iphone` | `390 × 844` | `3` | `True` | `True` | Primary iPhone portrait Retina target |
| `desktop` | `1280 × 800` | `1` | `False` | `False` | Desktop landscape keyboard/mouse fallback |

Both `webkit` and `chromium` are tested across these profiles, with optional `reduced_motion='reduce'` and `add_init_script` overrides for boundary testing.

## 3. Runner CLI (`e2e/run_e2e.py`)
```bash
# List all 51 discovered tests
python3 e2e/run_e2e.py --list

# Run all tiers (1–4) on both webkit and chromium
python3 e2e/run_e2e.py

# Filter by tier and/or browser
python3 e2e/run_e2e.py --tier 1 --browser webkit
python3 e2e/run_e2e.py --tier 2 --browser chromium --verbose

# Point at an already-running server instead of starting the ephemeral server
python3 e2e/run_e2e.py --base-url http://127.0.0.1:8080
```
- Automatically sets `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright` if unset.
- Prints per-test `PASS` / `FAIL` status with duration and failure tracebacks, plus a final summary.
- Exits `0` iff all selected tests pass; exits `1` on any failure.

---

## 4. Opaque-Box UI / DOM / Canvas / Storage / PWA Contracts

All E2E tests are **100% opaque-box** (zero imports from `src/`). M2 implementations (`index.html`, `styles.css`, `src/ui/hudController.js`, `src/render/canvasRenderer.js`, `manifest.webmanifest`, `sw.js`, `assets/*.png`) must conform to these contracts:

### 4.1 Screens & Overlays Visibility
| Selector | Role | Visible When | Hidden When |
|---|---|---|---|
| `[data-screen="title"]` | Title / Start overlay | `phase === 'title'` | `playing`, `paused`, `game_over` |
| `[data-screen="playing"]` | Live gameplay HUD | `phase === 'playing'` (may remain behind `paused` or hide) | `title`, `game_over` |
| `[data-screen="paused"]` | Pause overlay | `phase === 'paused'` | `title`, `playing`, `game_over` |
| `[data-screen="game_over"]` | Game Over summary overlay | `phase === 'game_over'` | `title`, `playing`, `paused` |

- **Hidden state:** `el.hidden === true`, `aria-hidden="true"`, computed `display === 'none'`.
- **Visible state:** `el.hidden === false`, `aria-hidden !== 'true'`, computed `display !== 'none'` and `visibility !== 'hidden'`.

### 4.2 Interactive Controls & Touch Targets
| Selector | Screen | Action | Keyboard Equivalent | Min Touch Target |
|---|---|---|---|---|
| `#game-canvas` (`canvas`) | Always in DOM | Relative touch/pointer drag steering | `Arrow*` / `WASD` | Full arena/viewport |
| `#start-btn` | `[data-screen="title"]` | Starts run (`title` → `playing`) | `Space` / `Enter` on title | `>= 44 × 44` CSS px |
| `#pause-btn` | `[data-screen="playing"]` | Pauses run (`playing` → `paused`) | `KeyP` / `Escape` during `playing` | `>= 44 × 44` CSS px |
| `#resume-btn` | `[data-screen="paused"]` | Resumes run (`paused` → `playing`) | `KeyP` / `Escape` / `Space` during `paused` | `>= 44 × 44` CSS px |
| `#restart-btn` | `[data-screen="game_over"]` | Starts fresh run (`game_over` → `playing`) | `Space` / `Enter` on game over | `>= 44 × 44` CSS px |
| `#mute-btn` | Accessible in HUD / overlays | Toggles audio mute (`aria-pressed="true\|false"`) | `KeyM` (optional) | `>= 44 × 44` CSS px |

Every visible control button must measure `>= 44 × 44` CSS px and lie completely inside `[0, innerWidth] × [0, innerHeight]`.

### 4.3 HUD & Game-Over Readouts
| Selector | Location | Contract |
|---|---|---|
| `#score-value` | `[data-screen="playing"]` | Integer score text (e.g., `"0"`, `"150"`). Resets to `"0"` on new run. |
| `#combo-value` | `[data-screen="playing"]` | Multiplier text containing a float in `[1.0, 8.0]` (e.g., `"1.0x"`). |
| `#high-score-value` | `[data-screen="title"]` / HUD | Integer high score synced with `pulse_runner_v1.highScore`. |
| `#final-score-value` | `[data-screen="game_over"]` | Integer final score for the completed run. |
| `#best-combo-value` | `[data-screen="game_over"]` | Float best combo achieved (e.g., `"2.5x"`). |
| `#new-high-score-badge` | `[data-screen="game_over"]` | Visible iff `isNewHighScore === true`; hidden otherwise. |
| `[data-powerup="shield"]` | `[data-screen="playing"]` | Hidden when inactive; visible with `data-active="true"` when active. |
| `[data-powerup="chrono"]` | `[data-screen="playing"]` | Hidden when inactive; visible with remaining time when active. |
| `[data-powerup="magnet"]` | `[data-screen="playing"]` | Hidden when inactive; visible with remaining time when active. |
| `[data-powerup="overdrive"]` | `[data-screen="playing"]` | Hidden when inactive; visible with remaining time when active. |

### 4.4 `localStorage` Persistence (`pulse_runner_v1`)
```json
{
  "version": 1,
  "highScore": 0,
  "bestCombo": 1,
  "totalRuns": 0,
  "totalOrbs": 0,
  "muted": false
}
```
If `localStorage.getItem` or `setItem` throws (`SecurityError`, `QuotaExceededError`), the app must boot, play, mute, and end runs with zero uncaught `pageerror`s.

### 4.5 iOS Viewport, Zero-Scroll & Canvas DPR
- `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">`
- `html, body` enforce `position: fixed; inset: 0; overflow: hidden; overscroll-behavior: none;` with `100dvh` height and `env(safe-area-inset-*)` padding.
- `canvas` enforces `touch-action: none` and non-zero `clientWidth` / `clientHeight`.
- `@media (prefers-reduced-motion: reduce)` rule present in `styles.css`.
- Zero-scroll invariant: `scrollWidth <= innerWidth`, `scrollHeight <= innerHeight`, `scrollX === 0`, `scrollY === 0`.
- Retina DPR scaling: on `dpr=3` mobile, `canvas.width > canvas.clientWidth` and `canvas.height > canvas.clientHeight`.

### 4.6 PWA, Manifest, Service Worker & Assets
- `<link rel="manifest" href="manifest.webmanifest">`, `apple-mobile-web-app-capable`, `black-translucent`, `apple-mobile-web-app-title`, `<link rel="apple-touch-icon" sizes="180x180" href="assets/apple-touch-icon.png">`.
- `manifest.webmanifest`: HTTP 200, `application/manifest+json`, `display: "standalone"`, `192x192` and `512x512` PNG icons.
- `assets/apple-touch-icon.png` (`180×180`, opaque corner pixel), `assets/icon-192.png` (`192×192`), `assets/icon-512.png` (`512×512`).
- `sw.js`: HTTP 200, valid JS, registers cleanly via `navigator.serviceWorker`, caches app shell for offline reload.

---

## 5. Tier 1–4 Test Matrix (51 Tests Total)

| Tier | Module | Count | Scope |
|---|---|---|---|
| **Tier 1** | `e2e/test_tier1_features.py` | **30** | Feature Coverage across Areas A–F (5 tests per area covering all 13 `PROJECT.md` features) |
| **Tier 2** | `e2e/test_tier2_boundaries.py` | **10** | Boundary & Corner Cases (iOS zero-scroll swipes, DPR 1x vs 3x, portrait↔landscape resize, `pointercancel`, multi-touch, `visibilitychange` auto-pause, storage error fallback, `prefers-reduced-motion`, missing `AudioContext`, high-score non-overwrite) |
| **Tier 3** | `e2e/test_tier3_combinations.py` | **7** | Cross-Feature Combinations (touch+pause/resume, keyboard+reduced-motion, mute+restart, resize+playing, visibility+audio recovery, storage-disabled+restart, `pointercancel`+keyboard fallback) |
| **Tier 4** | `e2e/test_tier4_scenarios.py` | **4** | Real-World E2E Scenarios (full iPhone touch session, full desktop keyboard session, reload persistence, PWA offline shell via Service Worker) |
| **Total** | | **51** | |
