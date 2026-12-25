# PULSE RUNNER — E2E Test Suite Ready (`TEST_READY.md`)

**Status:** READY FOR M3 VERIFICATION  
**Track:** Dual Track — E2E Testing Track  
**Infrastructure Doc:** `/home/antigravity/TEST_INFRA.md`  
**Runner:** `/home/antigravity/e2e/run_e2e.py`

## 1. Suite Summary
- **Total Tests:** `51` opaque-box tests (`102` browser executions when run across both `webkit` and `chromium`)
  - **Tier 1 (`e2e/test_tier1_features.py`):** `30` tests (Areas A–F, `>= 5` tests per major feature area covering all 13 features in `PROJECT.md`)
  - **Tier 2 (`e2e/test_tier2_boundaries.py`):** `10` tests (iOS zero-scroll swipe, DPR 1x vs 3x, portrait↔landscape resize, `pointercancel`, multi-touch, `visibilitychange` auto-pause, `localStorage` error fallback, `prefers-reduced-motion`, missing `AudioContext`, high-score retention)
  - **Tier 3 (`e2e/test_tier3_combinations.py`):** `7` tests (pairwise cross-feature combinations)
  - **Tier 4 (`e2e/test_tier4_scenarios.py`):** `4` tests (full iPhone touch session, desktop keyboard session, reload persistence, PWA manifest/icons/offline SW reload)
- **Browser Targets:** `webkit` (iOS Safari engine) and `chromium` from `/opt/ms-playwright` (`playwright 1.65.2`)
- **Viewport Profiles:**
  - `mobile_iphone`: `390×844`, `device_scale_factor=3`, `has_touch=True`, `is_mobile=True`
  - `desktop`: `1280×800`, `device_scale_factor=1`, `has_touch=False`

## 2. How to Run (M3)
```bash
# List all 51 tests
python3 e2e/run_e2e.py --list

# Run full E2E suite across WebKit and Chromium (starts local HTTP server automatically)
python3 e2e/run_e2e.py --tier all --browser all --verbose

# Run specific tier or browser
python3 e2e/run_e2e.py --tier 1 --browser webkit
python3 e2e/run_e2e.py --tier 4 --browser chromium
```

## 3. Verification Gate Results
- **Syntax & Discovery:** `python3 -m py_compile e2e/*.py` (exit `0`), `python3 e2e/run_e2e.py --list` (exit `0`, `51` tests).
- **Reviewers (2/2 APPROVE):** Verified 100% opaque-box isolation (zero `src/` imports), valid Playwright `1.65.2` APIs, non-flaky `wait_for_function` polling, and 1:1 coverage of `PROJECT.md § Feature Inventory`.
- **Challengers (2/2 CONFIRMED):**
  - Positive harness in `/tmp`: `62/62` executions passed across Tiers 1–4 in `webkit` and `chromium`.
  - Adversarial broken harness in `/tmp`: `30/30` Tier 1 tests failed (exit `1`), confirming non-vacuous regression detection; `StaticSiteServer` MIME headers verified.
- **Forensic Auditor:** `CLEAN` (intermediate track audit on `TEST_INFRA.md` and `e2e/`).
