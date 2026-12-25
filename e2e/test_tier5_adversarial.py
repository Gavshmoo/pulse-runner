"""Tier 5: Adversarial E2E tests (3 tests)."""

from __future__ import annotations

from typing import Any

from e2e.helpers import (
    assert_phase_screens,
    assert_touch_target,
    assert_zero_scroll,
    open_page_session,
    play_until_game_over,
    start_game,
    tap_or_click,
)


def _assert_box_within_viewport(page: Any, selector: str) -> None:
    info = page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return { exists: false };
            const r = el.getBoundingClientRect();
            return {
                exists: true,
                width: r.width,
                height: r.height,
                top: r.top,
                left: r.left,
                right: r.right,
                bottom: r.bottom,
                vw: window.innerWidth,
                vh: window.innerHeight,
            };
        }""",
        selector,
    )
    assert info["exists"], f"Element {selector} not found"
    assert info["width"] > 0 and info["height"] > 0, f"Element {selector} has zero size: {info}"
    assert (
        info["top"] >= -0.5
        and info["left"] >= -0.5
        and info["right"] <= info["vw"] + 0.5
        and info["bottom"] <= info["vh"] + 0.5
    ), f"Element {selector} overflows viewport: {info}"


def test_landscape_844x390_overlay_bounds_title_paused_gameover(
    playwright: Any, browser_name: str, base_url: str
) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_timeout(150)

        # Title screen
        assert_phase_screens(page, "title")
        assert_zero_scroll(page)
        _assert_box_within_viewport(page, '[data-screen="title"] .glass-card')
        assert_touch_target(page, "#start-btn")

        # Start -> Playing -> Paused
        tap_or_click(page, "#start-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        tap_or_click(page, "#pause-btn", profile="mobile_iphone")
        assert_phase_screens(page, "paused")
        assert_zero_scroll(page)
        _assert_box_within_viewport(page, '[data-screen="paused"] .glass-card')
        assert_touch_target(page, "#resume-btn")

        # Resume -> Game Over
        tap_or_click(page, "#resume-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        play_until_game_over(page)
        assert_phase_screens(page, "game_over")
        assert_zero_scroll(page)
        _assert_box_within_viewport(page, '[data-screen="game_over"] .glass-card')
        assert_touch_target(page, "#restart-btn")

        errors.assert_no_errors("test_landscape_844x390_overlay_bounds_title_paused_gameover")


def test_audiocontext_interrupted_recovery_on_visibilitychange(
    playwright: Any, browser_name: str, base_url: str
) -> None:
    instrument_audio_js = """
        window.__audioDiag = { resumeCalls: 0, state: 'suspended', instance: null };
        class MockAudioContext {
            constructor() {
                this.state = 'suspended';
                this.currentTime = 0;
                this.destination = {};
                window.__audioDiag.instance = this;
            }
            resume() {
                window.__audioDiag.resumeCalls += 1;
                this.state = 'running';
                window.__audioDiag.state = 'running';
                return Promise.resolve();
            }
            createOscillator() {
                return {
                    type: 'sine',
                    frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
                    connect() {},
                    start() {},
                    stop() {},
                };
            }
            createGain() {
                return {
                    gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
                    connect() {},
                };
            }
        }
        window.AudioContext = MockAudioContext;
        window.webkitAudioContext = MockAudioContext;
    """
    with open_page_session(
        playwright, browser_name, base_url, profile="mobile_iphone", init_scripts=[instrument_audio_js]
    ) as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        diag1 = page.evaluate("() => ({ resumeCalls: window.__audioDiag.resumeCalls, state: window.__audioDiag.instance?.state })")
        assert diag1["resumeCalls"] >= 1
        assert diag1["state"] == "running"

        # Simulate backgrounding + iOS 'interrupted' AudioContext state
        page.evaluate(
            """() => {
                window.__audioDiag.instance.state = 'interrupted';
                window.__audioDiag.state = 'interrupted';
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
                Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
                document.dispatchEvent(new Event('visibilitychange'));
            }"""
        )
        assert_phase_screens(page, "paused", timeout=3000)

        # Simulate foregrounding -> visibilitychange should call unlock() and resume from 'interrupted'
        resumes_before = page.evaluate("() => window.__audioDiag.resumeCalls")
        page.evaluate(
            """() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
                Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
                document.dispatchEvent(new Event('visibilitychange'));
            }"""
        )
        diag2 = page.evaluate("() => ({ resumeCalls: window.__audioDiag.resumeCalls, state: window.__audioDiag.instance?.state })")
        assert diag2["resumeCalls"] > resumes_before, f"Expected resume() on visibilitychange recovery: {diag2}"
        assert diag2["state"] == "running", f"Expected state 'running' after recovery: {diag2}"

        errors.assert_no_errors("test_audiocontext_interrupted_recovery_on_visibilitychange")


def test_midrun_localstorage_quota_exceeded_on_recordrun_and_setmuted(
    playwright: Any, browser_name: str, base_url: str
) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")

        # Inject QuotaExceededError on localStorage.setItem mid-run
        page.evaluate(
            """() => {
                const origProto = Object.getPrototypeOf(window.localStorage);
                const throwQuota = () => { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); };
                try {
                    Object.defineProperty(window.localStorage, 'setItem', { configurable: true, value: throwQuota });
                } catch (_) {
                    origProto.setItem = throwQuota;
                }
            }"""
        )

        # Trigger setMuted mid-run (or pause + mute) without crashing
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        assert page.locator("#mute-btn").get_attribute("aria-pressed") == "true"

        # Finish run -> recordRun hits QuotaExceededError, must still show game_over with zero errors
        play_until_game_over(page)
        assert_phase_screens(page, "game_over")

        errors.assert_no_errors("test_midrun_localstorage_quota_exceeded_on_recordrun_and_setmuted")


TESTS = [
    test_landscape_844x390_overlay_bounds_title_paused_gameover,
    test_audiocontext_interrupted_recovery_on_visibilitychange,
    test_midrun_localstorage_quota_exceeded_on_recordrun_and_setmuted,
]
