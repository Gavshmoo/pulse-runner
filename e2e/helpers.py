"""Shared opaque-box Playwright helpers, HTTP server, and PNG/DOM/Canvas assertions.

Strictly opaque-box: ZERO imports from ``src/``. All interactions happen via
HTTP, DOM, Canvas, Touch/Pointer/Keyboard events, and Web Storage APIs.
"""

from __future__ import annotations

import base64
import functools
import http.server
import json
import os
import re
import socketserver
import struct
import threading
import zlib
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator

ROOT_DIR = Path(__file__).resolve().parent.parent

PROFILES: dict[str, dict[str, Any]] = {
    "mobile_iphone": {
        "viewport": {"width": 390, "height": 844},
        "device_scale_factor": 3,
        "has_touch": True,
        "is_mobile": True,
    },
    "desktop": {
        "viewport": {"width": 1280, "height": 800},
        "device_scale_factor": 1,
        "has_touch": False,
        "is_mobile": False,
    },
}

MIME_OVERRIDES: dict[str, str] = {
    ".webmanifest": "application/manifest+json",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
}


class _MimeStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Static file handler with strict MIME types for PWA/ES modules."""

    def guess_type(self, path: str) -> str:
        ext = Path(path).suffix.lower()
        if ext in MIME_OVERRIDES:
            return MIME_OVERRIDES[ext]
        return super().guess_type(path)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        # Suppress per-request noise during test runs.
        return


class _ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class StaticSiteServer:
    """Ephemeral local HTTP server serving ``/home/antigravity``."""

    def __init__(self, directory: Path | str = ROOT_DIR) -> None:
        self.directory = str(directory)
        self._server: _ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None

    @property
    def base_url(self) -> str:
        if self._server is None:
            raise RuntimeError("Server is not running")
        host, port = self._server.server_address[:2]
        return f"http://{host}:{port}"

    def start(self) -> str:
        handler = functools.partial(_MimeStaticHandler, directory=self.directory)
        self._server = _ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return self.base_url

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None

    def __enter__(self) -> "StaticSiteServer":
        self.start()
        return self

    def __exit__(self, *args: Any) -> None:
        self.stop()


@dataclass
class ErrorCollector:
    """Collects ``console.error`` and uncaught ``pageerror`` events from a Page."""

    pageerrors: list[str] = field(default_factory=list)
    console_errors: list[str] = field(default_factory=list)

    def attach(self, page: Any) -> None:
        page.on("pageerror", lambda exc: self.pageerrors.append(str(exc)))
        page.on(
            "console",
            lambda msg: self.console_errors.append(msg.text)
            if msg.type == "error"
            else None,
        )

    def clear(self) -> None:
        self.pageerrors.clear()
        self.console_errors.clear()

    def assert_no_errors(self, context_label: str = "") -> None:
        prefix = f"[{context_label}] " if context_label else ""
        if self.pageerrors or self.console_errors:
            details = []
            if self.pageerrors:
                details.append(f"pageerrors={self.pageerrors}")
            if self.console_errors:
                details.append(f"console_errors={self.console_errors}")
            raise AssertionError(f"{prefix}Unexpected browser errors: {'; '.join(details)}")


@contextmanager
def open_page_session(
    playwright: Any,
    browser_name: str,
    base_url: str,
    profile: str = "mobile_iphone",
    reduced_motion: str = "no-preference",
    init_scripts: list[str] | None = None,
    goto: bool = True,
) -> Iterator[tuple[Any, Any, Any, ErrorCollector]]:
    """Launch a browser context & page with the requested profile and error collector."""
    if profile not in PROFILES:
        raise ValueError(f"Unknown profile: {profile}")
    if browser_name not in ("webkit", "chromium"):
        raise ValueError(f"Unsupported browser: {browser_name}")

    launcher = getattr(playwright, browser_name)
    browser = launcher.launch(headless=True)
    try:
        ctx_kwargs = dict(PROFILES[profile])
        ctx_kwargs["reduced_motion"] = reduced_motion
        context = browser.new_context(**ctx_kwargs)
        if init_scripts:
            for script in init_scripts:
                context.add_init_script(script)
        page = context.new_page()
        errors = ErrorCollector()
        errors.attach(page)
        if goto:
            page.goto(base_url, wait_until="domcontentloaded")
            page.wait_for_selector("canvas", state="attached", timeout=5000)
        try:
            yield browser, context, page, errors
        finally:
            context.close()
    finally:
        browser.close()


# ---------------------------------------------------------------------------
# Opaque-Box DOM / Screen / Touch-Target / Zero-Scroll Assertions
# ---------------------------------------------------------------------------


def assert_screen_visible(page: Any, screen_name: str, timeout: int = 5000) -> None:
    """Assert ``[data-screen=screen_name]`` is visible per the M2 visibility contract."""
    page.wait_for_function(
        """(name) => {
            const el = document.querySelector(`[data-screen="${name}"]`);
            if (!el) return false;
            if (el.hidden) return false;
            if (el.getAttribute('aria-hidden') === 'true') return false;
            const cs = getComputedStyle(el);
            return cs.display !== 'none' && cs.visibility !== 'hidden';
        }""",
        arg=screen_name,
        timeout=timeout,
    )


def assert_screen_hidden(page: Any, screen_name: str, timeout: int = 5000) -> None:
    """Assert ``[data-screen=screen_name]`` is hidden per the M2 visibility contract."""
    page.wait_for_function(
        """(name) => {
            const el = document.querySelector(`[data-screen="${name}"]`);
            if (!el) return false;
            if (!el.hidden) return false;
            if (el.getAttribute('aria-hidden') !== 'true') return false;
            return getComputedStyle(el).display === 'none';
        }""",
        arg=screen_name,
        timeout=timeout,
    )


def assert_phase_screens(page: Any, phase: str, timeout: int = 5000) -> None:
    """Assert all 4 ``[data-screen]`` containers match the expected phase."""
    if phase == "title":
        assert_screen_visible(page, "title", timeout)
        assert_screen_hidden(page, "playing", timeout)
        assert_screen_hidden(page, "paused", timeout)
        assert_screen_hidden(page, "game_over", timeout)
    elif phase == "playing":
        assert_screen_visible(page, "playing", timeout)
        assert_screen_hidden(page, "title", timeout)
        assert_screen_hidden(page, "paused", timeout)
        assert_screen_hidden(page, "game_over", timeout)
    elif phase == "paused":
        assert_screen_visible(page, "paused", timeout)
        assert_screen_hidden(page, "title", timeout)
        assert_screen_hidden(page, "game_over", timeout)
    elif phase == "game_over":
        assert_screen_visible(page, "game_over", timeout)
        assert_screen_hidden(page, "title", timeout)
        assert_screen_hidden(page, "playing", timeout)
        assert_screen_hidden(page, "paused", timeout)
    else:
        raise ValueError(f"Unknown phase: {phase}")


def is_element_visible(page: Any, selector: str) -> bool:
    return bool(
        page.evaluate(
            """(sel) => {
                const el = document.querySelector(sel);
                if (!el || el.hidden) return false;
                if (el.getAttribute('aria-hidden') === 'true') return false;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return false;
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            }""",
            selector,
        )
    )


def assert_touch_target(page: Any, selector: str, min_w: int = 44, min_h: int = 44) -> None:
    """Verify control is visible, >=44x44 CSS px, and completely within the viewport."""
    info = page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return { exists: false };
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return {
                exists: true,
                hidden: !!el.hidden,
                display: cs.display,
                visibility: cs.visibility,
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
    assert info["exists"], f"Control {selector} not found in DOM"
    assert not info["hidden"] and info["display"] != "none" and info["visibility"] != "hidden", (
        f"Control {selector} is not visible: {info}"
    )
    assert info["width"] >= min_w and info["height"] >= min_h, (
        f"Control {selector} smaller than {min_w}x{min_h}: {info['width']:.1f}x{info['height']:.1f}"
    )
    assert (
        info["top"] >= -0.5
        and info["left"] >= -0.5
        and info["right"] <= info["vw"] + 0.5
        and info["bottom"] <= info["vh"] + 0.5
    ), f"Control {selector} clips outside viewport: {info}"


def assert_zero_scroll(page: Any) -> None:
    """Assert zero horizontal/vertical overflow and zero scroll offset."""
    metrics = page.evaluate(
        """() => ({
            scrollWidth: document.documentElement.scrollWidth,
            scrollHeight: document.documentElement.scrollHeight,
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            scrollX: window.scrollX,
            scrollY: window.scrollY,
        })"""
    )
    assert metrics["scrollWidth"] <= metrics["innerWidth"], f"Horizontal overflow: {metrics}"
    assert metrics["scrollHeight"] <= metrics["innerHeight"], f"Vertical overflow: {metrics}"
    assert metrics["scrollX"] == 0 and metrics["scrollY"] == 0, f"Window scrolled: {metrics}"


# ---------------------------------------------------------------------------
# Canvas & Pure-Python PNG Helpers
# ---------------------------------------------------------------------------


def get_canvas_metrics(page: Any) -> dict[str, Any]:
    return page.evaluate(
        """() => {
            const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
            if (!c) return null;
            const r = c.getBoundingClientRect();
            return {
                width: c.width,
                height: c.height,
                clientWidth: c.clientWidth,
                clientHeight: c.clientHeight,
                rectWidth: r.width,
                rectHeight: r.height,
                dpr: window.devicePixelRatio || 1,
                touchAction: getComputedStyle(c).touchAction,
            };
        }"""
    )


def get_canvas_data_url(page: Any) -> str:
    return str(
        page.evaluate(
            """() => {
                const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
                return c.toDataURL('image/png');
            }"""
        )
    )


def assert_canvas_animates(page: Any, delay_ms: int = 250) -> None:
    frame_a = get_canvas_data_url(page)
    page.wait_for_timeout(delay_ms)
    frame_b = get_canvas_data_url(page)
    assert frame_a != frame_b, "Expected canvas to animate during gameplay, but frames were identical"


def assert_canvas_freezes(page: Any, delay_ms: int = 250) -> None:
    frame_a = get_canvas_data_url(page)
    page.wait_for_timeout(delay_ms)
    frame_b = get_canvas_data_url(page)
    assert frame_a == frame_b, "Expected canvas to freeze while paused, but frames differed"


def assert_canvas_non_blank(page: Any) -> None:
    """Verify the canvas contains varied pixel colors (not a single solid color or empty)."""
    data_url = get_canvas_data_url(page)
    assert data_url.startswith("data:image/png;base64,"), f"Unexpected canvas data URL: {data_url[:40]}"
    distinct = page.evaluate(
        """() => {
            const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
            const ctx = c.getContext('2d');
            const w = Math.min(c.width, 200);
            const h = Math.min(c.height, 200);
            const sx = Math.max(0, Math.floor((c.width - w) / 2));
            const sy = Math.max(0, Math.floor((c.height - h) / 2));
            const data = ctx.getImageData(sx, sy, w, h).data;
            const seen = new Set();
            for (let i = 0; i < data.length; i += 16) {
                seen.add(`${data[i]},${data[i+1]},${data[i+2]},${data[i+3]}`);
                if (seen.size >= 4) return seen.size;
            }
            return seen.size;
        }"""
    )
    assert distinct >= 3, f"Canvas appears blank or solid color (distinct sampled colors={distinct})"


def _paeth_predictor(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def decode_png_bytes(png_bytes: bytes) -> dict[str, Any]:
    """Pure-Python PNG parser using ``struct`` + ``zlib``.

    Extracts IHDR dimensions, color_type, bit_depth, and reconstructs pixel (0, 0).
    """
    if len(png_bytes) < 24 or png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Invalid PNG signature")

    offset = 8
    width = height = bit_depth = color_type = 0
    idat_chunks: list[bytes] = []
    plte_data: bytes = b""
    trns_data: bytes = b""

    while offset + 8 <= len(png_bytes):
        length, chunk_type = struct.unpack(">I4s", png_bytes[offset : offset + 8])
        offset += 8
        chunk_data = png_bytes[offset : offset + length]
        offset += length + 4  # skip data + CRC

        if chunk_type == b"IHDR":
            width, height, bit_depth, color_type, _, _, _ = struct.unpack(">IIBBBBB", chunk_data)
        elif chunk_type == b"PLTE":
            plte_data = chunk_data
        elif chunk_type == b"tRNS":
            trns_data = chunk_data
        elif chunk_type == b"IDAT":
            idat_chunks.append(chunk_data)
        elif chunk_type == b"IEND":
            break

    if width <= 0 or height <= 0:
        raise ValueError("Missing or invalid IHDR chunk")

    raw = zlib.decompress(b"".join(idat_chunks))
    bpp_map = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
    channels = bpp_map.get(color_type, 4)
    bpp = max(1, (channels * bit_depth + 7) // 8)
    stride = 1 + (width * channels * bit_depth + 7) // 8
    if len(raw) < stride:
        raise ValueError("Truncated IDAT scanline")

    filter_type = raw[0]
    row0 = bytearray(raw[1:stride])
    if filter_type == 1:
        for i in range(bpp, len(row0)):
            row0[i] = (row0[i] + row0[i - bpp]) & 0xFF
    elif filter_type == 2:
        pass  # prior row is all zeros
    elif filter_type == 3:
        for i in range(bpp, len(row0)):
            row0[i] = (row0[i] + (row0[i - bpp] >> 1)) & 0xFF
    elif filter_type == 4:
        for i in range(bpp, len(row0)):
            row0[i] = (row0[i] + _paeth_predictor(row0[i - bpp], 0, 0)) & 0xFF

    if color_type == 6:  # RGBA
        r, g, b, a = row0[0], row0[1], row0[2], row0[3]
    elif color_type == 2:  # RGB
        r, g, b, a = row0[0], row0[1], row0[2], 255
    elif color_type == 3 and plte_data:  # Indexed
        idx = row0[0]
        r, g, b = plte_data[idx * 3 : idx * 3 + 3]
        a = trns_data[idx] if idx < len(trns_data) else 255
    elif color_type == 0:  # Grayscale
        r = g = b = row0[0]
        a = 255
    elif color_type == 4:  # Grayscale + Alpha
        r = g = b = row0[0]
        a = row0[1]
    else:
        r, g, b, a = 0, 0, 0, 255

    return {
        "width": width,
        "height": height,
        "bit_depth": bit_depth,
        "color_type": color_type,
        "top_left_rgba": (r, g, b, a),
    }


# ---------------------------------------------------------------------------
# Input, HUD & Gameplay Helpers
# ---------------------------------------------------------------------------


def tap_or_click(page: Any, selector: str, profile: str = "mobile_iphone") -> None:
    loc = page.locator(selector)
    if profile == "mobile_iphone":
        loc.tap()
    else:
        loc.click()


def start_game(page: Any, profile: str = "mobile_iphone") -> None:
    assert_screen_visible(page, "title")
    tap_or_click(page, "#start-btn", profile=profile)
    assert_phase_screens(page, "playing")


def pointer_drag_canvas(
    page: Any,
    start_x: float,
    start_y: float,
    end_x: float,
    end_y: float,
    steps: int = 12,
    pointer_id: int = 1,
    pointer_type: str = "touch",
    release: bool = True,
) -> None:
    """Dispatch deterministic PointerEvents on ``#game-canvas`` (or ``canvas``)."""
    page.evaluate(
        """({ sx, sy, ex, ey, steps, pointerId, pointerType, release }) => {
            const c = document.querySelector('#game-canvas') || document.querySelector('canvas');
            const mk = (type, x, y) => new PointerEvent(type, {
                bubbles: true,
                cancelable: true,
                pointerId,
                pointerType,
                isPrimary: true,
                clientX: x,
                clientY: y,
                buttons: type === 'pointerup' ? 0 : 1,
            });
            c.dispatchEvent(mk('pointerdown', sx, sy));
            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                c.dispatchEvent(mk('pointermove', sx + (ex - sx) * t, sy + (ey - sy) * t));
            }
            if (release) {
                c.dispatchEvent(mk('pointerup', ex, ey));
            }
        }""",
        {
            "sx": start_x,
            "sy": start_y,
            "ex": end_x,
            "ey": end_y,
            "steps": steps,
            "pointerId": pointer_id,
            "pointerType": pointer_type,
            "release": release,
        },
    )


def mouse_drag_canvas(
    page: Any,
    start_x: float,
    start_y: float,
    end_x: float,
    end_y: float,
    steps: int = 10,
) -> None:
    page.mouse.move(start_x, start_y)
    page.mouse.down()
    page.mouse.move(end_x, end_y, steps=steps)
    page.mouse.up()


def hold_key(page: Any, key: str, duration_ms: int = 250) -> None:
    page.keyboard.down(key)
    page.wait_for_timeout(duration_ms)
    page.keyboard.up(key)


def get_hud_numbers(page: Any) -> dict[str, Any]:
    """Read opaque-box HUD & Game-Over numbers from the DOM."""
    raw = page.evaluate(
        """() => {
            const txt = (sel) => {
                const el = document.querySelector(sel);
                return el ? el.textContent.trim() : '';
            };
            return {
                scoreText: txt('#score-value'),
                comboText: txt('#combo-value'),
                highScoreText: txt('#high-score-value'),
                finalScoreText: txt('#final-score-value'),
                bestComboText: txt('#best-combo-value'),
            };
        }"""
    )

    def _parse_int(s: str) -> int | None:
        m = re.search(r"-?\d+", s.replace(",", ""))
        return int(m.group(0)) if m else None

    def _parse_float(s: str) -> float | None:
        m = re.search(r"\d+(?:\.\d+)?", s)
        return float(m.group(0)) if m else None

    return {
        **raw,
        "score": _parse_int(raw["scoreText"]),
        "combo": _parse_float(raw["comboText"]),
        "highScore": _parse_int(raw["highScoreText"]),
        "finalScore": _parse_int(raw["finalScoreText"]),
        "bestCombo": _parse_float(raw["bestComboText"]),
    }


def get_storage_state(page: Any, key: str = "pulse_runner_v1") -> dict[str, Any] | None:
    raw = page.evaluate("(k) => window.localStorage.getItem(k)", key)
    if raw is None:
        return None
    return json.loads(raw)


def sweep_arena_for_points(page: Any, max_duration_ms: int = 8000) -> int:
    """Steer left/right across the arena until ``#score-value > 0`` or timeout."""
    elapsed = 0
    step_ms = 220
    directions = ["ArrowLeft", "ArrowRight", "ArrowRight", "ArrowLeft"]
    idx = 0
    while elapsed < max_duration_ms:
        hud = get_hud_numbers(page)
        if hud["score"] is not None and hud["score"] > 0:
            return hud["score"]
        if is_element_visible(page, '[data-screen="game_over"]'):
            return hud["finalScore"] or 0
        key = directions[idx % len(directions)]
        hold_key(page, key, step_ms)
        elapsed += step_ms
        idx += 1
    return get_hud_numbers(page)["score"] or 0


def play_until_game_over(page: Any, timeout_ms: int = 75000, sweep_first: bool = False) -> None:
    """Play actively (or hold position) until ``[data-screen='game_over']`` appears."""
    if sweep_first:
        sweep_arena_for_points(page, max_duration_ms=4500)
        if is_element_visible(page, '[data-screen="game_over"]'):
            assert_phase_screens(page, "game_over", timeout=2000)
            return

    # Wait for hazards / Seeker Darts to collide with the player
    page.wait_for_function(
        """() => {
            const el = document.querySelector('[data-screen="game_over"]');
            return !!el && !el.hidden && getComputedStyle(el).display !== 'none';
        }""",
        timeout=timeout_ms,
    )
    assert_phase_screens(page, "game_over", timeout=2000)
