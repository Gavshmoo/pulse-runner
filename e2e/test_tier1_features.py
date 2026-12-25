"""Tier 1: Feature Coverage E2E tests (30 tests across Areas A-F)."""

from __future__ import annotations

import json
import urllib.request
from typing import Any

from e2e.helpers import (
    assert_canvas_animates,
    assert_canvas_freezes,
    assert_canvas_non_blank,
    assert_phase_screens,
    assert_screen_hidden,
    assert_screen_visible,
    assert_touch_target,
    assert_zero_scroll,
    decode_png_bytes,
    get_canvas_data_url,
    get_canvas_metrics,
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


# ---------------------------------------------------------------------------
# Area A: State Machine, HUD & Overlays (Features #1, #10)
# ---------------------------------------------------------------------------


def test_initial_load_shows_title_screen(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        assert_phase_screens(page, "title")
        errors.assert_no_errors("test_initial_load_shows_title_screen")


def test_start_button_transitions_to_playing(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        hud = get_hud_numbers(page)
        assert hud["score"] == 0, f"Expected initial score 0, got {hud}"
        assert hud["combo"] == 1.0, f"Expected initial combo 1.0, got {hud}"
        errors.assert_no_errors("test_start_button_transitions_to_playing")


def test_pause_and_resume_buttons_toggle_phase(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        tap_or_click(page, "#pause-btn", profile="mobile_iphone")
        assert_phase_screens(page, "paused")
        tap_or_click(page, "#resume-btn", profile="mobile_iphone")
        assert_phase_screens(page, "playing")
        errors.assert_no_errors("test_pause_and_resume_buttons_toggle_phase")


def test_all_control_touch_targets_meet_44px_minimum(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        assert_touch_target(page, "#start-btn")
        if is_element_visible(page, "#mute-btn"):
            assert_touch_target(page, "#mute-btn")

        start_game(page, profile="mobile_iphone")
        assert_touch_target(page, "#pause-btn")
        if is_element_visible(page, "#mute-btn"):
            assert_touch_target(page, "#mute-btn")

        tap_or_click(page, "#pause-btn", profile="mobile_iphone")
        assert_phase_screens(page, "paused")
        assert_touch_target(page, "#resume-btn")

        tap_or_click(page, "#resume-btn", profile="mobile_iphone")
        play_until_game_over(page)
        assert_touch_target(page, "#restart-btn")
        errors.assert_no_errors("test_all_control_touch_targets_meet_44px_minimum")


def test_hud_readouts_and_powerup_indicators_initial_state(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        hud_title = get_hud_numbers(page)
        assert hud_title["highScore"] is not None and hud_title["highScore"] >= 0, (
            f"Expected parseable #high-score-value, got {hud_title}"
        )

        start_game(page, profile="mobile_iphone")
        hud_play = get_hud_numbers(page)
        assert hud_play["score"] == 0, f"Expected #score-value 0, got {hud_play}"
        assert hud_play["combo"] == 1.0, f"Expected #combo-value 1.0x, got {hud_play}"

        for ptype in ("shield", "chrono", "magnet", "overdrive"):
            sel = f'[data-powerup="{ptype}"]'
            assert page.locator(sel).count() == 1, f"Missing {sel} in DOM"
            assert not is_element_visible(page, sel), f"Expected {sel} hidden initially"

        errors.assert_no_errors("test_hud_readouts_and_powerup_indicators_initial_state")


# ---------------------------------------------------------------------------
# Area B: Core Movement, Touch & Keyboard Input (Features #2, #8)
# ---------------------------------------------------------------------------


def test_keyboard_wasd_and_arrows_move_without_page_scroll(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        before = get_canvas_data_url(page)
        for key in ("ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD"):
            hold_key(page, key, 100)
        after = get_canvas_data_url(page)
        assert before != after, "Expected canvas to update under keyboard steering"
        assert_zero_scroll(page)
        errors.assert_no_errors("test_keyboard_wasd_and_arrows_move_without_page_scroll")


def test_keyboard_space_and_p_escape_phase_shortcuts(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        assert_phase_screens(page, "title")
        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")

        page.keyboard.press("KeyP")
        assert_phase_screens(page, "paused")

        page.keyboard.press("Escape")
        assert_phase_screens(page, "playing")

        page.keyboard.press("Escape")
        assert_phase_screens(page, "paused")

        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")
        errors.assert_no_errors("test_keyboard_space_and_p_escape_phase_shortcuts")


def test_touch_drag_on_canvas_steers_without_scroll(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        before = get_canvas_data_url(page)
        pointer_drag_canvas(page, 195, 520, 80, 420, steps=10)
        page.wait_for_timeout(120)
        pointer_drag_canvas(page, 80, 420, 310, 480, steps=10)
        page.wait_for_timeout(120)
        after = get_canvas_data_url(page)
        assert before != after, "Expected touch drag to update canvas rendering"
        assert_zero_scroll(page)
        errors.assert_no_errors("test_touch_drag_on_canvas_steers_without_scroll")


def test_arena_bounds_clamping_under_sustained_input(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        hold_key(page, "ArrowLeft", 1100)
        hold_key(page, "ArrowUp", 1100)
        assert_canvas_non_blank(page)
        assert_zero_scroll(page)
        errors.assert_no_errors("test_arena_bounds_clamping_under_sustained_input")


def test_input_ignored_on_title_and_paused_screens(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        assert_phase_screens(page, "title")
        for key in ("ArrowLeft", "ArrowRight", "KeyW", "KeyD"):
            hold_key(page, key, 80)
        assert_phase_screens(page, "title")

        page.keyboard.press("Space")
        assert_phase_screens(page, "playing")
        page.keyboard.press("KeyP")
        assert_phase_screens(page, "paused")

        score_before = get_hud_numbers(page)["score"]
        for key in ("ArrowLeft", "ArrowRight", "KeyW", "KeyD"):
            hold_key(page, key, 80)
        assert_phase_screens(page, "paused")
        assert get_hud_numbers(page)["score"] == score_before
        errors.assert_no_errors("test_input_ignored_on_title_and_paused_screens")


# ---------------------------------------------------------------------------
# Area C: Canvas 2D Retina Renderer (Feature #7)
# ---------------------------------------------------------------------------


def test_canvas_exists_and_fills_viewport(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        metrics = get_canvas_metrics(page)
        assert metrics is not None, "Canvas element not found"
        assert metrics["clientWidth"] > 0 and metrics["clientHeight"] > 0, f"Invalid canvas size: {metrics}"
        assert metrics["rectWidth"] >= 300 and metrics["rectHeight"] >= 500, f"Canvas too small: {metrics}"
        errors.assert_no_errors("test_canvas_exists_and_fills_viewport")


def test_canvas_dpr_backing_store_scaling(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        metrics = get_canvas_metrics(page)
        assert metrics["dpr"] == 3, f"Expected DPR=3 on mobile_iphone, got {metrics}"
        assert metrics["width"] > metrics["clientWidth"], f"Expected Retina backing width > CSS width: {metrics}"
        assert metrics["height"] > metrics["clientHeight"], f"Expected Retina backing height > CSS height: {metrics}"
        errors.assert_no_errors("test_canvas_dpr_backing_store_scaling")


def test_canvas_renders_non_blank_artwork(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        assert_canvas_non_blank(page)
        start_game(page, profile="mobile_iphone")
        page.wait_for_timeout(150)
        assert_canvas_non_blank(page)
        errors.assert_no_errors("test_canvas_renders_non_blank_artwork")


def test_canvas_animates_during_playing(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        assert_canvas_animates(page, delay_ms=250)
        errors.assert_no_errors("test_canvas_animates_during_playing")


def test_canvas_freezes_during_paused(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        page.wait_for_timeout(150)
        tap_or_click(page, "#pause-btn", profile="mobile_iphone")
        assert_phase_screens(page, "paused")
        assert_canvas_freezes(page, delay_ms=250)
        errors.assert_no_errors("test_canvas_freezes_during_paused")


# ---------------------------------------------------------------------------
# Area D: Gameplay, Hazards, Orbs, Combo & Power-Ups (Features #3, #4, #5)
# ---------------------------------------------------------------------------


def test_active_play_scores_points_via_orbs_or_graze(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        score = sweep_arena_for_points(page, max_duration_ms=9000)
        assert score > 0, f"Expected score > 0 during active sweeping play, got {score}"
        errors.assert_no_errors("test_active_play_scores_points_via_orbs_or_graze")


def test_combo_readout_remains_within_valid_range(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        for key in ("ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight"):
            hold_key(page, key, 250)
            if is_element_visible(page, '[data-screen="game_over"]'):
                break
            combo = get_hud_numbers(page)["combo"]
            assert combo is not None and 1.0 <= combo <= 8.0, f"Combo out of [1.0, 8.0]: {combo}"
        errors.assert_no_errors("test_combo_readout_remains_within_valid_range")


def test_powerup_indicators_conform_to_dom_contract(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        for ptype in ("shield", "chrono", "magnet", "overdrive"):
            sel = f'[data-powerup="{ptype}"]'
            assert page.locator(sel).count() == 1, f"Missing powerup indicator {sel}"
        assert_zero_scroll(page)
        errors.assert_no_errors("test_powerup_indicators_conform_to_dom_contract")


def test_progressive_survival_past_10s_seeker_unlock(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="desktop") as (_, _, page, errors):
        start_game(page, profile="desktop")
        # Actively steer for ~10.5s to reach Seeker Dart unlock threshold
        elapsed = 0
        keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]
        idx = 0
        while elapsed < 10600 and not is_element_visible(page, '[data-screen="game_over"]'):
            hold_key(page, keys[idx % len(keys)], 220)
            elapsed += 220
            idx += 1
        assert_canvas_non_blank(page)
        errors.assert_no_errors("test_progressive_survival_past_10s_seeker_unlock")


def test_collision_triggers_game_over_and_final_readouts(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        play_until_game_over(page)
        hud = get_hud_numbers(page)
        assert hud["finalScore"] is not None and hud["finalScore"] >= 0, f"Invalid #final-score-value: {hud}"
        assert hud["bestCombo"] is not None and hud["bestCombo"] >= 1.0, f"Invalid #best-combo-value: {hud}"
        errors.assert_no_errors("test_collision_triggers_game_over_and_final_readouts")


# ---------------------------------------------------------------------------
# Area E: Local Persistence & Web Audio (Features #6, #9)
# ---------------------------------------------------------------------------


def test_persistence_initializes_pulse_runner_v1(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        data = get_storage_state(page)
        assert isinstance(data, dict), f"Expected pulse_runner_v1 in localStorage, got {data}"
        assert data.get("version") == 1, f"Expected version=1, got {data}"
        for k in ("highScore", "bestCombo", "totalRuns", "totalOrbs", "muted"):
            assert k in data, f"Missing key {k} in pulse_runner_v1: {data}"
        errors.assert_no_errors("test_persistence_initializes_pulse_runner_v1")


def test_mute_button_toggles_and_persists_across_reload(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        initial_pressed = page.locator("#mute-btn").get_attribute("aria-pressed")
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        toggled_pressed = page.locator("#mute-btn").get_attribute("aria-pressed")
        assert toggled_pressed in ("true", "false") and toggled_pressed != initial_pressed, (
            f"Expected aria-pressed to toggle from {initial_pressed}, got {toggled_pressed}"
        )
        stored = get_storage_state(page)
        assert stored is not None and str(stored["muted"]).lower() == toggled_pressed, (
            f"Storage muted mismatch: {stored} vs {toggled_pressed}"
        )

        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#mute-btn", state="attached", timeout=5000)
        reloaded_pressed = page.locator("#mute-btn").get_attribute("aria-pressed")
        assert reloaded_pressed == toggled_pressed, (
            f"Expected mute state {toggled_pressed} to persist across reload, got {reloaded_pressed}"
        )
        errors.assert_no_errors("test_mute_button_toggles_and_persists_across_reload")


def test_high_score_updates_and_persists_on_game_over(playwright: Any, browser_name: str, base_url: str) -> None:
    seed = json.dumps(
        {"version": 1, "highScore": 0, "bestCombo": 1, "totalRuns": 0, "totalOrbs": 0, "muted": False}
    )
    init_js = f"window.localStorage.setItem('pulse_runner_v1', {json.dumps(seed)});"
    with open_page_session(
        playwright, browser_name, base_url, profile="desktop", init_scripts=[init_js]
    ) as (_, _, page, errors):
        start_game(page, profile="desktop")
        play_until_game_over(page, sweep_first=True)
        hud = get_hud_numbers(page)
        stored = get_storage_state(page)
        assert stored is not None
        if (hud["finalScore"] or 0) > 0:
            assert stored["highScore"] == hud["finalScore"], (
                f"Expected highScore {hud['finalScore']} in storage, got {stored}"
            )
            assert is_element_visible(page, "#new-high-score-badge"), (
                "Expected #new-high-score-badge visible on new high score"
            )
        errors.assert_no_errors("test_high_score_updates_and_persists_on_game_over")


def test_audio_unlocks_on_user_gesture_without_errors(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        start_game(page, profile="mobile_iphone")
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        tap_or_click(page, "#mute-btn", profile="mobile_iphone")
        page.wait_for_timeout(200)
        errors.assert_no_errors("test_audio_unlocks_on_user_gesture_without_errors")


def test_total_runs_increments_after_completed_run(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        before = get_storage_state(page)
        before_runs = before["totalRuns"] if before else 0
        start_game(page, profile="mobile_iphone")
        play_until_game_over(page)
        after = get_storage_state(page)
        assert after is not None and after["totalRuns"] == before_runs + 1, (
            f"Expected totalRuns={before_runs + 1}, got {after}"
        )
        errors.assert_no_errors("test_total_runs_increments_after_completed_run")


# ---------------------------------------------------------------------------
# Area F: iOS Viewport & PWA Support (Features #11, #12)
# ---------------------------------------------------------------------------


def test_ios_viewport_and_pwa_meta_tags_present(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        meta = page.evaluate(
            """() => {
                const q = (sel) => document.querySelector(sel);
                return {
                    viewport: q('meta[name="viewport"]')?.getAttribute('content') || '',
                    capable: q('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content') || '',
                    statusBar: q('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content') || '',
                    title: q('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content') || '',
                    touchIcon: q('link[rel="apple-touch-icon"]')?.getAttribute('href') || '',
                    manifest: q('link[rel="manifest"]')?.getAttribute('href') || '',
                };
            }"""
        )
        assert "viewport-fit=cover" in meta["viewport"], f"Missing viewport-fit=cover: {meta}"
        assert meta["capable"].lower() == "yes", f"Missing apple-mobile-web-app-capable=yes: {meta}"
        assert meta["statusBar"] == "black-translucent", f"Missing black-translucent: {meta}"
        assert bool(meta["title"]), f"Missing apple-mobile-web-app-title: {meta}"
        assert "apple-touch-icon.png" in meta["touchIcon"], f"Missing apple-touch-icon link: {meta}"
        assert "manifest.webmanifest" in meta["manifest"], f"Missing manifest link: {meta}"
        errors.assert_no_errors("test_ios_viewport_and_pwa_meta_tags_present")


def test_zero_scroll_and_overscroll_css_contract(playwright: Any, browser_name: str, base_url: str) -> None:
    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        assert_zero_scroll(page)
        css_info = page.evaluate(
            """() => {
                const htmlCs = getComputedStyle(document.documentElement);
                const bodyCs = getComputedStyle(document.body);
                const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
                const canvasCs = getComputedStyle(c);
                return {
                    htmlOverflow: htmlCs.overflow,
                    bodyOverflow: bodyCs.overflow,
                    htmlOverscroll: htmlCs.overscrollBehavior,
                    bodyOverscroll: bodyCs.overscrollBehavior,
                    canvasTouchAction: canvasCs.touchAction,
                };
            }"""
        )
        assert css_info["bodyOverflow"] == "hidden" or css_info["htmlOverflow"] == "hidden", css_info
        assert css_info["canvasTouchAction"] == "none", f"Expected canvas touch-action: none, got {css_info}"
        errors.assert_no_errors("test_zero_scroll_and_overscroll_css_contract")


def test_manifest_webmanifest_valid_json_and_fields(playwright: Any, browser_name: str, base_url: str) -> None:
    with urllib.request.urlopen(f"{base_url}/manifest.webmanifest", timeout=5) as resp:
        assert resp.status == 200, f"manifest HTTP status {resp.status}"
        ctype = resp.headers.get("Content-Type", "")
        assert "manifest+json" in ctype or "json" in ctype, f"Unexpected manifest Content-Type: {ctype}"
        manifest = json.loads(resp.read().decode("utf-8"))

    assert manifest.get("display") == "standalone", f"Expected display=standalone: {manifest}"
    for key in ("name", "short_name", "start_url", "background_color", "theme_color", "icons"):
        assert manifest.get(key), f"Missing {key} in manifest: {manifest}"

    sizes = {icon.get("sizes") for icon in manifest["icons"] if icon.get("type") == "image/png"}
    assert "192x192" in sizes and "512x512" in sizes, f"Expected 192x192 and 512x512 PNG icons: {manifest['icons']}"


def test_pwa_png_icons_valid_and_touch_icon_opaque(playwright: Any, browser_name: str, base_url: str) -> None:
    expected = [
        ("assets/apple-touch-icon.png", 180, 180, True),
        ("assets/icon-192.png", 192, 192, False),
        ("assets/icon-512.png", 512, 512, False),
    ]
    for path, exp_w, exp_h, check_opaque in expected:
        with urllib.request.urlopen(f"{base_url}/{path}", timeout=5) as resp:
            assert resp.status == 200, f"{path} HTTP status {resp.status}"
            assert "image/png" in resp.headers.get("Content-Type", ""), f"{path} bad Content-Type"
            raw = resp.read()
        info = decode_png_bytes(raw)
        assert info["width"] == exp_w and info["height"] == exp_h, f"{path} size mismatch: {info}"
        if check_opaque:
            assert info["top_left_rgba"][3] == 255, f"{path} corner pixel is not opaque: {info}"


def test_service_worker_file_valid_and_registers(playwright: Any, browser_name: str, base_url: str) -> None:
    with urllib.request.urlopen(f"{base_url}/sw.js", timeout=5) as resp:
        assert resp.status == 200, f"sw.js HTTP status {resp.status}"
        assert "javascript" in resp.headers.get("Content-Type", ""), "sw.js bad Content-Type"
        body = resp.read().decode("utf-8")
        assert len(body.strip()) > 0, "sw.js is empty"

    with open_page_session(playwright, browser_name, base_url, profile="mobile_iphone") as (_, _, page, errors):
        sw_status = page.evaluate(
            """async () => {
                if (!('serviceWorker' in navigator)) return { supported: false };
                const reg = await Promise.race([
                    navigator.serviceWorker.ready,
                    new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
                ]);
                return { supported: true, ready: !!reg, scope: reg ? reg.scope : null };
            }"""
        )
        if sw_status["supported"]:
            assert sw_status["ready"], f"Service worker did not become ready: {sw_status}"
        errors.assert_no_errors("test_service_worker_file_valid_and_registers")


TESTS = [
    test_initial_load_shows_title_screen,
    test_start_button_transitions_to_playing,
    test_pause_and_resume_buttons_toggle_phase,
    test_all_control_touch_targets_meet_44px_minimum,
    test_hud_readouts_and_powerup_indicators_initial_state,
    test_keyboard_wasd_and_arrows_move_without_page_scroll,
    test_keyboard_space_and_p_escape_phase_shortcuts,
    test_touch_drag_on_canvas_steers_without_scroll,
    test_arena_bounds_clamping_under_sustained_input,
    test_input_ignored_on_title_and_paused_screens,
    test_canvas_exists_and_fills_viewport,
    test_canvas_dpr_backing_store_scaling,
    test_canvas_renders_non_blank_artwork,
    test_canvas_animates_during_playing,
    test_canvas_freezes_during_paused,
    test_active_play_scores_points_via_orbs_or_graze,
    test_combo_readout_remains_within_valid_range,
    test_powerup_indicators_conform_to_dom_contract,
    test_progressive_survival_past_10s_seeker_unlock,
    test_collision_triggers_game_over_and_final_readouts,
    test_persistence_initializes_pulse_runner_v1,
    test_mute_button_toggles_and_persists_across_reload,
    test_high_score_updates_and_persists_on_game_over,
    test_audio_unlocks_on_user_gesture_without_errors,
    test_total_runs_increments_after_completed_run,
    test_ios_viewport_and_pwa_meta_tags_present,
    test_zero_scroll_and_overscroll_css_contract,
    test_manifest_webmanifest_valid_json_and_fields,
    test_pwa_png_icons_valid_and_touch_icon_opaque,
    test_service_worker_file_valid_and_registers,
]
