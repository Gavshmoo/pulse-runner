"""Tier 2: Boundary & Corner Case E2E tests (10 tests)."""

from __future__ import annotations

import json
from typing import Any

from e2e.helpers import (
    assert_canvas_non_blank,
    assert_phase_screens,
    assert_touch_target,
    assert_zero_scroll,
    get_canvas_data_url,
    get_canvas_metrics,
    get_hud_numbers,
    get_storage_state,
    is_element_visible,
    open_page_session,
    play_until_game_over,
    pointer_drag_canvas,
    start_game,
    tap_or_click,
)


def test_ios_zero_scroll_under_aggressive_swipe_gestures(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        pointer_drag_canvas(page, 195, 780, 195, 40, steps=15)
        pointer_drag_canvas(page, 195, 40, 195, 800, steps=15)
        pointer_drag_canvas(page, 20, 420, 370, 420, steps=15)
        assert_zero_scroll(page)
        errors.assert_no_errors("test_ios_zero_scroll_under_aggressive_swipe_gestures")


def test_dpr_scaling_desktop_1x_vs_mobile_3x(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, d_page, d_err):
        dm = get_canvas_metrics(d_page)
        assert dm["dpr"] == 1, f"Expected desktop dpr=1, got {dm}"
        assert abs(dm["width"] - dm["clientWidth"]) <= 2, f"Expected 1x backing store on desktop: {dm}"
        d_err.assert_no_errors("desktop_1x")

    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, m_page, m_err):
        mm = get_canvas_metrics(m_page)
        assert mm["dpr"] == 3, f"Expected mobile dpr=3, got {mm}"
        assert mm["width"] >= mm["clientWidth"] * 2 - 2, f"Expected >=2x backing store on mobile dpr=3: {mm}"
        m_err.assert_no_errors("mobile_3x")


def test_orientation_and_viewport_resize_portrait_to_landscape(
    playwright: Any, browser_name: str, base_url: str
) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_timeout(150)
        assert_zero_scroll(page)
        assert_touch_target(page, "#pause-btn")
        lm = get_canvas_metrics(page)
        assert lm["clientWidth"] > 0 and lm["clientHeight"] > 0, lm

        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(150)
        assert_zero_scroll(page)
        assert_touch_target(page, "#pause-btn")
        errors.assert_no_errors("test_orientation_and_viewport_resize_portrait_to_landscape")


def test_pointercancel_releases_drag_cleanly(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        page.evaluate(
            """() => {
                const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
                c.dispatchEvent(new PointerEvent('pointerdown', {
                    bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch',
                    isPrimary: true, clientX: 195, clientY: 500, buttons: 1
                }));
                c.dispatchEvent(new PointerEvent('pointermove', {
                    bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch',
                    isPrimary: true, clientX: 120, clientY: 460, buttons: 1
                }));
                c.dispatchEvent(new PointerEvent('pointercancel', {
                    bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch',
                    isPrimary: true, clientX: 120, clientY: 460, buttons: 0
                }));
            }"""
        )
        page.wait_for_timeout(150)
        assert_canvas_non_blank(page)
        errors.assert_no_errors("test_pointercancel_releases_drag_cleanly")


def test_multi_touch_second_pointer_does_not_crash(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        page.evaluate(
            """() => {
                const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
                const send = (type, id, x, y, primary, buttons) => c.dispatchEvent(new PointerEvent(type, {
                    bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch',
                    isPrimary: primary, clientX: x, clientY: y, buttons
                }));
                send('pointerdown', 1, 195, 500, true, 1);
                send('pointerdown', 2, 260, 420, false, 1);
                send('pointermove', 2, 300, 400, false, 1);
                send('pointerup', 2, 300, 400, false, 0);
                send('pointermove', 1, 150, 480, true, 1);
                send('pointerup', 1, 150, 480, true, 0);
            }"""
        )
        page.wait_for_timeout(150)
        assert_canvas_non_blank(page)
        errors.assert_no_errors("test_multi_touch_second_pointer_does_not_crash")


def test_visibilitychange_auto_pauses_playing_game(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        page.evaluate(
            """() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
                Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
                document.dispatchEvent(new Event('visibilitychange'));
            }"""
        )
        assert_phase_screens(page, "paused", timeout=3000)
        errors.assert_no_errors("test_visibilitychange_auto_pauses_playing_game")


def test_storage_unavailable_fallback_no_errors(playwright: Any, browser_name: str, base_url: str) -> None:
    disable_storage_js = """
        const throwErr = () => { throw new DOMException('Blocked', 'SecurityError'); };
        Object.defineProperty(window, 'localStorage', {
            configurable: true,
            value: {
                getItem: throwErr,
                setItem: throwErr,
                removeItem: throwErr,
                clear: throwErr,
                key: () => null,
                length: 0,
            }
        });
    """
    with open_page_session(
        playwright, browser_name, base_url, profile="mobile_iphone", init_scripts=[disable_storage_js]
    ) as (_, _, page, errors):
        assert_phase_screens(page, "title")
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        start_game(page, profile="mobile_iphone")
        play_until_game_over(page)
        errors.assert_no_errors("test_storage_unavailable_fallback_no_errors")


def test_prefers_reduced_motion_emulation(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(
        playwright, browser_name, base_url, profile="mobile_iphone", reduced_motion="reduce"
    ) as (_, _, page, errors):
        matches = page.evaluate("() => window.matchMedia('(prefers-reduced-motion: reduce)').matches")
        assert matches is True, "Expected prefers-reduced-motion: reduce to be active"
        has_css_rule = page.evaluate(
            """() => {
                for (const sheet of document.styleSheets) {
                    try {
                        for (const rule of sheet.cssRules) {
                            if (rule.conditionText && rule.conditionText.includes('prefers-reduced-motion')) {
                                return true;
                            }
                        }
                    } catch (_) {}
                }
                return false;
            }"""
        )
        assert has_css_rule, "Expected @media (prefers-reduced-motion: reduce) rule in stylesheets"
        start_game(page, profile="mobile_iphone")
        page.wait_for_timeout(200)
        assert_canvas_non_blank(page)
        errors.assert_no_errors("test_prefers_reduced_motion_emulation")


def test_audiocontext_absent_headless_fallback(playwright: Any, browser_name: str, base_url: str) -> None:
    no_audio_js = """
        delete window.AudioContext;
        delete window.webkitAudioContext;
    """
    with open_page_session(
        playwright, browser_name, base_url, profile="mobile_iphone", init_scripts=[no_audio_js]
    ) as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        tap_or_click(page, "#pause-btn", profile="mobile_iphone")
        assert_phase_screens(page, "paused")
        tap_or_click(page, "#resume-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        play_until_game_over(page)
        errors.assert_no_errors("test_audiocontext_absent_headless_fallback")


def test_high_score_not_overwritten_by_lower_score(playwright: Any, browser_name: str, base_url: str) -> None:
    seed = json.dumps(
        {"version": 1, "highScore": 999999, "bestCombo": 4.0, "totalRuns": 5, "totalOrbs": 50, "muted": False}
    )
    init_js = f"window.localStorage.setItem('pulse_runner_v1', {json.dumps(seed)});"
    with open_page_session(
        playwright, browser_name, base_url, profile="mobile_iphone", init_scripts=[init_js]
    ) as (_, _, page, errors):
        assert get_hud_numbers(page)["highScore"] == 999999
        start_game(page, profile="mobile_iphone")
        play_until_game_over(page)
        stored = get_storage_state(page)
        assert stored is not None and stored["highScore"] == 999999, f"High score overwritten: {stored}"
        assert not is_element_visible(page, "#new-high-score-badge"), (
            "#new-high-score-badge should stay hidden when highScore is not beaten"
        )
        errors.assert_no_errors("test_high_score_not_overwritten_by_lower_score")


TESTS = [
    test_ios_zero_scroll_under_aggressive_swipe_gestures,
    test_dpr_scaling_desktop_1x_vs_mobile_3x,
    test_orientation_and_viewport_resize_portrait_to_landscape,
    test_pointercancel_releases_drag_cleanly,
    test_multi_touch_second_pointer_does_not_crash,
    test_visibilitychange_auto_pauses_playing_game,
    test_storage_unavailable_fallback_no_errors,
    test_prefers_reduced_motion_emulation,
    test_audiocontext_absent_headless_fallback,
    test_high_score_not_overwritten_by_lower_score,
]
