import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EVENT_TYPE, PHASE } from '../src/engine/constants.js';
import { createInitialState, startRun } from '../src/engine/state.js';
import { createInputController } from '../src/input/inputController.js';
import { createSoundEngine } from '../src/audio/soundEngine.js';
import { createCanvasRenderer } from '../src/render/canvasRenderer.js';
import { createHudController } from '../src/ui/hudController.js';

function createEventTargetStub() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      const set = listeners.get(type);
      if (set) set.delete(fn);
    },
    dispatch(type, event = {}) {
      const set = listeners.get(type);
      if (!set) return;
      const ev = {
        preventDefault() {},
        ...event,
      };
      for (const fn of [...set]) {
        fn(ev);
      }
    },
    listenerCount(type) {
      return listeners.has(type) ? listeners.get(type).size : 0;
    },
  };
}

describe('inputController', () => {
  it('handles invalid getScale values, non-finite coordinates, secondary pointers, and pointer/blur releases', () => {
    const el = createEventTargetStub();
    const doc = createEventTargetStub();
    const win = createEventTargetStub();
    doc.defaultView = win;

    let scale = 0;
    const input = createInputController(el, doc, () => scale);

    // Invalid scales (0, -1, NaN, Infinity) fall back to 1
    for (const badScale of [0, -1, Number.NaN, Infinity]) {
      scale = badScale;
      el.dispatch('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
      el.dispatch('pointermove', { pointerId: 1, clientX: 112, clientY: 108 });
      el.dispatch('pointerup', { pointerId: 1 });
      const res = input.consumeFrameInput();
      assert.equal(res.moveDx, 12);
      assert.equal(res.moveDy, 8);
    }

    // Non-finite clientX / clientY are ignored and do not poison pendingDx/pendingDy
    scale = 2;
    el.dispatch('pointerdown', { pointerId: 1, clientX: Number.NaN, clientY: 100 });
    el.dispatch('pointermove', { pointerId: 1, clientX: 120, clientY: 120 });
    assert.deepEqual(input.consumeFrameInput(), {
      moveDx: 0,
      moveDy: 0,
      axisX: 0,
      axisY: 0,
      pausePressed: false,
    });

    el.dispatch('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    el.dispatch('pointermove', { pointerId: 1, clientX: Infinity, clientY: 120 });
    el.dispatch('pointermove', { pointerId: 1, clientX: 110, clientY: 120 });
    const afterValid = input.consumeFrameInput();
    assert.equal(afterValid.moveDx, 5);
    assert.equal(afterValid.moveDy, 10);

    // Secondary pointerdown while primary pointer is held is ignored
    el.dispatch('pointerdown', { pointerId: 2, clientX: 200, clientY: 200 });
    el.dispatch('pointermove', { pointerId: 2, clientX: 250, clientY: 250 });
    const secMove = input.consumeFrameInput();
    assert.equal(secMove.moveDx, 0);
    assert.equal(secMove.moveDy, 0);

    // pointercancel / lostpointercapture release active pointer
    el.dispatch('pointercancel', { pointerId: 1 });
    el.dispatch('pointermove', { pointerId: 1, clientX: 140, clientY: 140 });
    assert.equal(input.consumeFrameInput().moveDx, 0);

    el.dispatch('pointerdown', { pointerId: 3, clientX: 50, clientY: 50 });
    el.dispatch('lostpointercapture', { pointerId: 3 });
    el.dispatch('pointermove', { pointerId: 3, clientX: 80, clientY: 80 });
    assert.equal(input.consumeFrameInput().moveDx, 0);

    // blur clears pressedKeys and activePointers
    el.dispatch('pointerdown', { pointerId: 4, clientX: 10, clientY: 10 });
    doc.dispatch('keydown', { code: 'ArrowRight', repeat: false });
    win.dispatch('blur');
    const afterBlur = input.consumeFrameInput();
    assert.equal(afterBlur.axisX, 0);
    el.dispatch('pointermove', { pointerId: 4, clientX: 30, clientY: 30 });
    assert.equal(input.consumeFrameInput().moveDx, 0);

    input.destroy();
  });

  it('ignores repeat KeyP/Escape and cleans up all listeners on destroy()', () => {
    const el = createEventTargetStub();
    const doc = createEventTargetStub();
    const win = createEventTargetStub();
    doc.defaultView = win;

    const input = createInputController(el, doc, () => 1);

    doc.dispatch('keydown', { code: 'KeyP', repeat: true });
    assert.equal(input.consumeFrameInput().pausePressed, false);

    doc.dispatch('keydown', { code: 'Escape', repeat: true });
    assert.equal(input.consumeFrameInput().pausePressed, false);

    doc.dispatch('keydown', { code: 'KeyP', repeat: false });
    assert.equal(input.consumeFrameInput().pausePressed, true);

    doc.dispatch('keydown', { code: 'Escape', repeat: false });
    assert.equal(input.consumeFrameInput().pausePressed, true);

    assert.ok(el.listenerCount('pointerdown') > 0);
    assert.ok(doc.listenerCount('keydown') > 0);
    assert.ok(win.listenerCount('blur') > 0);

    input.destroy();

    assert.equal(el.listenerCount('pointerdown'), 0);
    assert.equal(el.listenerCount('pointermove'), 0);
    assert.equal(el.listenerCount('pointerup'), 0);
    assert.equal(el.listenerCount('pointercancel'), 0);
    assert.equal(el.listenerCount('lostpointercapture'), 0);
    assert.equal(el.listenerCount('touchmove'), 0);
    assert.equal(doc.listenerCount('keydown'), 0);
    assert.equal(doc.listenerCount('keyup'), 0);
    assert.equal(win.listenerCount('blur'), 0);
  });
});

describe('soundEngine', () => {
  function createMockAudioContext(initialState = 'suspended', { rejectResume = false } = {}) {
    const tones = [];
    let resumeCalls = 0;
    const ctx = {
      state: initialState,
      currentTime: 1.0,
      destination: {},
      resume() {
        resumeCalls += 1;
        if (rejectResume) {
          return Promise.reject(new Error('NotAllowedError'));
        }
        ctx.state = 'running';
        return Promise.resolve();
      },
      createOscillator() {
        const osc = {
          type: 'sine',
          frequency: {
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
          start(t) {
            tones.push({ type: osc.type, start: t });
          },
          stop() {},
        };
        return osc;
      },
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      },
    };
    return { ctx, tones, getResumeCalls: () => resumeCalls };
  }

  it('recovers from suspended and interrupted states, handles rejected resume, and handles rapid setMuted', async () => {
    const mock = createMockAudioContext('suspended');
    const engine = createSoundEngine({
      muted: false,
      win: {
        AudioContext: function MockAudio() {
          return mock.ctx;
        },
      },
    });

    engine.unlock();
    assert.equal(mock.getResumeCalls(), 1);
    assert.equal(mock.ctx.state, 'running');

    // Simulate iOS 'interrupted' state
    mock.ctx.state = 'interrupted';
    engine.unlock();
    assert.equal(mock.getResumeCalls(), 2);
    assert.equal(mock.ctx.state, 'running');

    // Rapid setMuted
    engine.setMuted(true);
    assert.equal(engine.isMuted(), true);
    engine.setMuted(false);
    assert.equal(engine.isMuted(), false);

    // Rejected resume() promise does not throw unhandled rejection
    const rejMock = createMockAudioContext('suspended', { rejectResume: true });
    const rejEngine = createSoundEngine({
      win: {
        AudioContext: function MockRejectAudio() {
          return rejMock.ctx;
        },
      },
    });
    assert.doesNotThrow(() => rejEngine.unlock());
    await new Promise((r) => setTimeout(r, 10));
  });

  it('plays all 8 EVENT_TYPEs, playNewHighScore(), and safely ignores empty/null/unknown events', () => {
    const mock = createMockAudioContext('running');
    const engine = createSoundEngine({
      muted: false,
      win: {
        AudioContext: function MockAudio() {
          return mock.ctx;
        },
      },
    });

    engine.playEvents([]);
    assert.equal(mock.tones.length, 0);

    engine.playEvents([null, { type: 'unknown_event' }]);
    assert.equal(mock.tones.length, 0);

    const allEvents = [
      { type: EVENT_TYPE.ORB_COLLECTED, combo: 2 },
      { type: EVENT_TYPE.GRAZE },
      { type: EVENT_TYPE.POWERUP_COLLECTED },
      { type: EVENT_TYPE.SHIELD_BREAK },
      { type: EVENT_TYPE.OVERDRIVE_KILL },
      { type: EVENT_TYPE.LASER_FIRE },
      { type: EVENT_TYPE.PLAYER_HIT },
      { type: EVENT_TYPE.GAME_OVER },
    ];
    engine.playEvents(allEvents);
    // POWERUP_COLLECTED plays 2 tones, GAME_OVER plays 2 tones, others play 1 => 10 tones
    assert.equal(mock.tones.length, 10);

    const beforeHighScore = mock.tones.length;
    engine.playNewHighScore();
    assert.equal(mock.tones.length, beforeHighScore + 4);
  });
});

describe('canvasRenderer', () => {
  function createMockCanvas() {
    const arcCalls = [];
    const ctx = {
      setTransform() {},
      fillRect() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      beginPath() {},
      rect() {},
      clip() {},
      createLinearGradient() {
        return { addColorStop() {} };
      },
      moveTo() {},
      lineTo() {},
      closePath() {},
      stroke() {},
      fill() {},
      arc(x, y, r) {
        arcCalls.push({ x, y, r, fillStyle: ctx.fillStyle });
      },
      strokeRect() {},
      setLineDash() {},
      fillText() {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: '',
      textBaseline: '',
    };
    const canvas = {
      width: 0,
      height: 0,
      style: { width: '', height: '' },
      getContext() {
        return ctx;
      },
    };
    return { canvas, ctx, arcCalls };
  }

  it('caps DPR > 2, caps MAX_CANVAS_PIXELS, clamps 0x0 resize to 1x1, and toggles reduced-motion dynamically', () => {
    const { canvas } = createMockCanvas();
    let changeHandler = null;
    const motionQuery = {
      matches: false,
      addEventListener(type, fn) {
        if (type === 'change') changeHandler = fn;
      },
    };
    const renderer = createCanvasRenderer(canvas, {
      matchMedia: () => motionQuery,
    });

    // DPR > 2 capped to 2
    renderer.resize(390, 844, 4);
    assert.equal(canvas.width, 780);
    assert.equal(canvas.height, 1688);

    // MAX_CANVAS_PIXELS (16,000,000) capping on huge canvas
    renderer.resize(4000, 4000, 2);
    assert.ok(canvas.width * canvas.height <= 16_000_000 + 8000);
    assert.equal(canvas.width, 4000);
    assert.equal(canvas.height, 4000);

    // 0x0 resize clamped to 1x1
    renderer.resize(0, 0, 2);
    assert.equal(canvas.style.width, '1px');
    assert.equal(canvas.style.height, '1px');
    assert.equal(canvas.width, 2);
    assert.equal(canvas.height, 2);

    // Dynamic matchMedia change toggles reducedMotion without throwing
    assert.ok(typeof changeHandler === 'function');
    changeHandler({ matches: true });
    const state = startRun(createInitialState());
    state.frameEvents = [{ type: EVENT_TYPE.SHIELD_BREAK, x: 100, y: 100 }];
    renderer.render(state, 0.016);
    changeHandler({ matches: false });
    renderer.render(state, 0.016);
  });

  it('clears trail on GAME_OVER so stale death-location trail does not render after restart', () => {
    const { canvas, arcCalls } = createMockCanvas();
    const renderer = createCanvasRenderer(canvas, {
      matchMedia: () => ({ matches: false, addEventListener() {} }),
    });
    renderer.resize(390, 844, 1);

    const state = startRun(createInitialState());
    state.player.x = 50;
    state.player.y = 120;
    renderer.render(state, 0.016);
    state.player.x = 55;
    state.player.y = 125;
    renderer.render(state, 0.016);

    // Transition to GAME_OVER -> trail must be cleared
    state.phase = PHASE.GAME_OVER;
    renderer.render(state, 0.016);

    // Restart at default center (195, ~700)
    startRun(state);
    arcCalls.length = 0;
    renderer.render(state, 0.016);

    // No arc should be drawn near the old death location (50, 120)
    const staleTrailArc = arcCalls.find(
      (a) => Math.abs(a.x - 50) < 1 && Math.abs(a.y - 120) < 1
    );
    assert.equal(staleTrailArc, undefined);
  });
});

describe('hudController', () => {
  function createMockElement(id = '') {
    const attrs = new Map();
    const listeners = new Map();
    return {
      id,
      hidden: false,
      textContent: '',
      _children: new Map(),
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      },
      querySelector(sel) {
        return this._children.get(sel) || null;
      },
      click() {
        const fn = listeners.get('click');
        if (fn) fn();
      },
    };
  }

  function createMockDoc() {
    const byId = new Map();
    const bySel = new Map();

    for (const screen of ['title', 'playing', 'paused', 'game_over']) {
      bySel.set(`[data-screen="${screen}"]`, createMockElement());
    }
    for (const pu of ['shield', 'chrono', 'magnet', 'overdrive']) {
      const badge = createMockElement();
      badge._children.set('.powerup-timer', createMockElement());
      bySel.set(`[data-powerup="${pu}"]`, badge);
    }
    for (const id of [
      'start-btn',
      'pause-btn',
      'resume-btn',
      'restart-btn',
      'mute-btn',
      'score-value',
      'combo-value',
      'high-score-value',
      'final-score-value',
      'best-combo-value',
      'new-high-score-badge',
    ]) {
      byId.set(id, createMockElement(id));
    }

    return {
      byId,
      bySel,
      getElementById(id) {
        return byId.get(id) || null;
      },
      querySelector(sel) {
        return bySel.get(sel) || null;
      },
    };
  }

  it('syncs all 4 PHASEs, new-high-score badge, mute aria-pressed, and all 4 power-up badges/timers', () => {
    const doc = createMockDoc();
    let started = false;
    const hud = createHudController(doc, {
      onStart: () => {
        started = true;
      },
    });
    doc.getElementById('start-btn').click();
    assert.equal(started, true);

    const state = createInitialState();

    // TITLE
    hud.sync(state, { highScore: 500, muted: true }, false);
    assert.equal(doc.querySelector('[data-screen="title"]').hidden, false);
    assert.equal(doc.querySelector('[data-screen="title"]').getAttribute('aria-hidden'), 'false');
    assert.equal(doc.querySelector('[data-screen="playing"]').hidden, true);
    assert.equal(doc.querySelector('[data-screen="playing"]').getAttribute('aria-hidden'), 'true');
    assert.equal(doc.getElementById('mute-btn').getAttribute('aria-pressed'), 'true');
    assert.equal(doc.getElementById('high-score-value').textContent, '500');

    // PLAYING with all 4 power-ups active
    startRun(state);
    state.stats.score = 123;
    state.combo.multiplier = 2.5;
    state.activeEffects.shield = true;
    state.activeEffects.chronoRemaining = 3.24;
    state.activeEffects.magnetRemaining = 4.5;
    state.activeEffects.overdriveRemaining = 1.8;

    hud.sync(state, { highScore: 500, muted: false }, false);
    assert.equal(doc.querySelector('[data-screen="playing"]').hidden, false);
    assert.equal(doc.querySelector('[data-screen="title"]').hidden, true);
    assert.equal(doc.getElementById('mute-btn').getAttribute('aria-pressed'), 'false');
    assert.equal(doc.getElementById('score-value').textContent, '123');
    assert.equal(doc.getElementById('combo-value').textContent, '2.5x');

    for (const [pu, expectedTimer] of [
      ['shield', 'ACTIVE'],
      ['chrono', '3.2s'],
      ['magnet', '4.5s'],
      ['overdrive', '1.8s'],
    ]) {
      const badge = doc.querySelector(`[data-powerup="${pu}"]`);
      assert.equal(badge.hidden, false);
      assert.equal(badge.getAttribute('aria-hidden'), 'false');
      assert.equal(badge.getAttribute('data-active'), 'true');
      assert.equal(badge.querySelector('.powerup-timer').textContent, expectedTimer);
    }

    // PAUSED
    state.phase = PHASE.PAUSED;
    hud.sync(state, { highScore: 500, muted: false }, false);
    assert.equal(doc.querySelector('[data-screen="paused"]').hidden, false);
    assert.equal(doc.querySelector('[data-screen="playing"]').hidden, true);

    // GAME_OVER with isNewHighScore = true vs false
    state.phase = PHASE.GAME_OVER;
    state.stats.score = 999;
    state.stats.maxCombo = 4.5;
    hud.sync(state, { highScore: 999, muted: false }, true);
    assert.equal(doc.querySelector('[data-screen="game_over"]').hidden, false);
    assert.equal(doc.getElementById('new-high-score-badge').hidden, false);
    assert.equal(doc.getElementById('final-score-value').textContent, '999');
    assert.equal(doc.getElementById('best-combo-value').textContent, '4.5x');

    hud.sync(state, { highScore: 999, muted: false }, false);
    assert.equal(doc.getElementById('new-high-score-badge').hidden, true);
    assert.equal(doc.getElementById('new-high-score-badge').getAttribute('aria-hidden'), 'true');
  });
});
