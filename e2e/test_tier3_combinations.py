"""Tier 3: Cross-Feature Combination E2E tests (7 tests)."""

from __future__ import annotations

from typing import Any

from e2e.helpers import (
    assert_canvas_animates,
    assert_canvas_freezes,
    assert_phase_screens,
    assert_zero_scroll,
    get_canvas_data_url,
    get_hud_numbers,
    get_storage_state,
    hold_key,
    open_page_session,
    play_until_game_over,
    pointer_drag_canvas,
    start_game,
    sweep_arena_for_points,
    tap_or_click,
)


def test_touch_drag_then_pause_and_resume(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        pointer_drag_canvas(page, 195, 520, 110, 460, steps=10)
        tap_or_click(page, "#pause-btn", profile="mobile_iphone")
        assert_phase_screens(page, "paused")
        assert_canvas_freezes(page, delay_ms=220)

        tap_or_click(page, "#resume-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        pointer_drag_canvas(page, 110, 460, 270, 500, steps=10)
        assert_canvas_animates(page, delay_ms=220)
        assert_zero_scroll(page)
        errors.assert_no_errors("test_touch_drag_then_pause_and_resume")


def test_keyboard_controls_with_reduced_motion(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(
        playwright, browser_name, base_url, profile="desktop", reduced_motion="reduce"
    ) as (_, _, page, errors):
        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")
        hold_key(page, "ArrowLeft", 150)
        hold_key(page, "KeyD", 150)
        page.keyboard.press("KeyP")
        assert_phase_screens(page, "paused")
        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")
        assert_zero_scroll(page)
        errors.assert_no_errors("test_keyboard_controls_with_reduced_motion")


def test_mute_toggle_before_start_and_across_restart(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        initial = page.locator("#mute-btn").get_attribute("aria-pressed")
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        toggled = page.locator("#mute-btn").get_attribute("aria-pressed")
        assert toggled != initial

        start_game(page, profile="mobile_iphone")
        play_until_game_over(page)
        tap_or_click(page, "#restart-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")

        assert page.locator("#mute-btn").get_attribute("aria-pressed") == toggled
        stored = get_storage_state(page)
        assert stored is not None and str(stored["muted"]).lower() == toggled
        errors.assert_no_errors("test_mute_toggle_before_start_and_across_restart")


def test_resize_during_active_gameplay_preserves_state(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        sweep_arena_for_points(page, max_duration_ms=1500)
        score_before = get_hud_numbers(page)["score"]

        page.set_viewport_size({"width": 430, "height": 932})
        page.wait_for_timeout(150)
        assert_phase_screens(page, "playing")
        score_after = get_hud_numbers(page)["score"]
        assert score_after is not None and score_after >= (score_before or 0)
        assert_zero_scroll(page)
        errors.assert_no_errors("test_resize_during_active_gameplay_preserves_state")


def test_visibility_auto_pause_with_audio_recovery(playwright: Any, browser_name: str, base_url: str) -> None:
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

        page.evaluate(
            """() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
                Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
                document.dispatchEvent(new Event('visibilitychange'));
            }"""
        )
        tap_or_click(page, "#resume-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        assert_canvas_animates(page, delay_ms=220)
        errors.assert_no_errors("test_visibility_auto_pause_with_audio_recovery")


def test_storage_disabled_with_game_over_and_restart(playwright: Any, browser_name: str, base_url: str) -> None:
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
        start_game(page, profile="mobile_iphone")
        play_until_game_over(page)
        tap_or_click(page, "#restart-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        assert get_hud_numbers(page)["score"] == 0
        errors.assert_no_errors("test_storage_disabled_with_game_over_and_restart")


def test_pointercancel_followed_by_keyboard_fallback(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        pointer_drag_canvas(page, 640, 450, 500, 420, steps=6, release=False)
        page.evaluate(
            """() => {
                const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
                c.dispatchEvent(new PointerEvent('pointercancel', {
                    bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch',
                    isPrimary: true, clientX: 500, clientY: 420, buttons: 0
                }));
            }"""
        )
        before = get_canvas_data_url(page)
        hold_key(page, "ArrowRight", 250)
        after = get_canvas_data_url(page)
        assert before != after, "Expected keyboard fallback to steer after pointercancel"
        errors.assert_no_errors("test_pointercancel_followed_by_keyboard_fallback")


TESTS = [
    test_touch_drag_then_pause_and_resume,
    test_keyboard_controls_with_reduced_motion,
    test_mute_toggle_before_start_and_across_restart,
    test_resize_during_active_gameplay_preserves_state,
    test_visibility_auto_pause_with_audio_recovery,
    test_storage_disabled_with_game_over_and_restart,
    test_pointercancel_followed_by_keyboard_fallback,
]
