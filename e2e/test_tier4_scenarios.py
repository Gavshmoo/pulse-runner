"""Tier 4: Real-World Application Scenario E2E tests (4 tests)."""

from __future__ import annotations

import json
import urllib.request
from typing import Any

from e2e.helpers import (
    assert_phase_screens,
    assert_zero_scroll,
    decode_png_bytes,
    get_hud_numbers,
    get_storage_state,
    hold_key,
    is_element_visible,
    open_page_session,
    play_until_game_over,
    pointer_drag_canvas,
    start_game,
    sweep_arena_for_points,
    tap_or_click,
)


def test_e2e_mobile_iphone_play_score_gameover_replay(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        assert_phase_screens(page, "title")
        tap_or_click(page, "#start-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")

        # Touch-drag sweeps across arena to collect orbs / graze hazards
        pointer_drag_canvas(page, 195, 520, 70, 460, steps=12)
        pointer_drag_canvas(page, 70, 460, 320, 460, steps=14)
        pointer_drag_canvas(page, 320, 460, 120, 420, steps=12)
        assert_zero_scroll(page)

        play_until_game_over(page)
        hud = get_hud_numbers(page)
        assert hud["finalScore"] is not None and hud["finalScore"] >= 0
        assert hud["bestCombo"] is not None and hud["bestCombo"] >= 1.0

        stored = get_storage_state(page)
        assert stored is not None and stored["totalRuns"] >= 1
        if hud["finalScore"] > 0:
            assert stored["highScore"] >= hud["finalScore"]
            assert is_element_visible(page, "#new-high-score-badge")

        tap_or_click(page, "#restart-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        replay_hud = get_hud_numbers(page)
        assert replay_hud["score"] == 0, f"Expected reset score 0, got {replay_hud}"
        assert replay_hud["combo"] == 1.0, f"Expected reset combo 1.0x, got {replay_hud}"
        errors.assert_no_errors("test_e2e_mobile_iphone_play_score_gameover_replay")


def test_e2e_desktop_keyboard_play_pause_gameover_replay(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        assert_phase_screens(page, "title")
        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")

        hold_key(page, "ArrowLeft", 200)
        hold_key(page, "KeyD", 250)
        page.keyboard.press("KeyP")
        assert_phase_screens(page, "paused")
        page.keyboard.press("Escape")
        assert_phase_screens(page, "playing")

        sweep_arena_for_points(page, max_duration_ms=4000)
        play_until_game_over(page)
        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")
        assert get_hud_numbers(page)["score"] == 0
        errors.assert_no_errors("test_e2e_desktop_keyboard_play_pause_gameover_replay")


def test_e2e_persistence_across_browser_reload(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        muted_val = page.locator("#mute-btn").get_attribute("aria-pressed")

        start_game(page, profile="mobile_iphone")
        play_until_game_over(page, sweep_first=True)
        before_reload = get_storage_state(page)
        assert before_reload is not None and before_reload["totalRuns"] >= 1

        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#start-btn", state="attached", timeout=5000)
        assert_phase_screens(page, "title")

        after_reload = get_storage_state(page)
        assert after_reload == before_reload, f"Persistence lost on reload: {before_reload} vs {after_reload}"
        assert page.locator("#mute-btn").get_attribute("aria-pressed") == muted_val
        assert get_hud_numbers(page)["highScore"] == before_reload["highScore"]
        errors.assert_no_errors("test_e2e_persistence_across_browser_reload")


def test_e2e_pwa_offline_shell_and_assets_check(playwright: Any, browser_name: str, base_url: str) -> None:
    with urllib.request.urlopen(f"{base_url}/manifest.webmanifest", timeout=5) as resp:
        assert resp.status == 200
        manifest = json.loads(resp.read().decode("utf-8"))
        assert manifest.get("display") == "standalone"

    for icon_path in ("assets/apple-touch-icon.png", "assets/icon-192.png", "assets/icon-512.png"):
        with urllib.request.urlopen(f"{base_url}/{icon_path}", timeout=5) as resp:
            assert resp.status == 200
            decode_png_bytes(resp.read())

    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, context, page, errors):
        sw_ready = page.evaluate(
            """async () => {
                if (!('serviceWorker' in navigator)) return false;
                const reg = await Promise.race([
                    navigator.serviceWorker.ready,
                    new Promise((resolve) => setTimeout(() => resolve(null), 5000)),
                ]);
                return !!reg;
            }"""
        )
        assert sw_ready is True, f"Service Worker failed to become ready in {browser_name}"
        context.set_offline(True)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector('[data-screen="title"]', state="attached", timeout=5000)
        assert_phase_screens(page, "title")
        context.set_offline(False)
        errors.assert_no_errors("test_e2e_pwa_offline_shell_and_assets_check")


TESTS = [
    test_e2e_mobile_iphone_play_score_gameover_replay,
    test_e2e_desktop_keyboard_play_pause_gameover_replay,
    test_e2e_persistence_across_browser_reload,
    test_e2e_pwa_offline_shell_and_assets_check,
]
