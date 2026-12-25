import { MAX_DT, PHASE } from './engine/constants.js';
import { stepSimulation } from './engine/simulation.js';
import { createInitialState, startRun, togglePause } from './engine/state.js';
import { createCanvasRenderer } from './render/canvasRenderer.js';
import { createSoundEngine } from './audio/soundEngine.js';
import { createInputController } from './input/inputController.js';
import { createPersistence } from './storage/persistence.js';
import { createHudController } from './ui/hudController.js';

const appEl = document.getElementById('app');
const canvas = document.getElementById('game-canvas');

const persistence = createPersistence();
let persistedData = persistence.load();
let isNewHighScore = false;

const state = createInitialState({ phase: PHASE.TITLE });
const renderer = createCanvasRenderer(canvas, window);
const soundEngine = createSoundEngine({ muted: persistedData.muted, win: window });
const inputController = createInputController(
  canvas,
  document,
  () => renderer.getLogicalScale()
);

function syncHud() {
  hud.sync(state, persistedData, isNewHighScore);
}

function handleStart() {
  soundEngine.unlock();
  isNewHighScore = false;
  startRun(state);
  syncHud();
}

function handlePause() {
  soundEngine.unlock();
  if (state.phase === PHASE.PLAYING) {
    togglePause(state);
    syncHud();
  }
}

function handleResume() {
  soundEngine.unlock();
  if (state.phase === PHASE.PAUSED) {
    togglePause(state);
    syncHud();
  }
}

function handleRestart() {
  soundEngine.unlock();
  isNewHighScore = false;
  startRun(state);
  syncHud();
}

function handleToggleMute() {
  soundEngine.unlock();
  const nextMuted = !soundEngine.isMuted();
  soundEngine.setMuted(nextMuted);
  persistedData = persistence.setMuted(nextMuted);
  syncHud();
}

const hud = createHudController(document, {
  onStart: handleStart,
  onPause: handlePause,
  onResume: handleResume,
  onRestart: handleRestart,
  onToggleMute: handleToggleMute,
});

// Deferred rAF viewport resize for iOS Safari / orientationchange stability
let resizeRafId = 0;

function measureAndResize() {
  resizeRafId = 0;
  const rect = appEl ? appEl.getBoundingClientRect() : null;
  const width = rect && rect.width > 0 ? rect.width : window.innerWidth;
  const height = rect && rect.height > 0 ? rect.height : window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  renderer.resize(width, height, dpr);
}

function scheduleResize() {
  if (resizeRafId) return;
  resizeRafId = window.requestAnimationFrame(measureAndResize);
}

measureAndResize();
window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleResize);
}

// iOS gesture unlock listeners
function unlockAudioOnGesture() {
  soundEngine.unlock();
}

document.addEventListener('pointerdown', unlockAudioOnGesture, { passive: true });
document.addEventListener('touchstart', unlockAudioOnGesture, { passive: true });
document.addEventListener('keydown', unlockAudioOnGesture);

// Global keyboard shortcuts (Space / Enter / KeyM)
document.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    if (!e.repeat) {
      handleToggleMute();
    }
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    if (state.phase === PHASE.TITLE) {
      handleStart();
    } else if (state.phase === PHASE.PAUSED) {
      handleResume();
    } else if (state.phase === PHASE.GAME_OVER) {
      handleRestart();
    }
    return;
  }

  if (e.code === 'Enter') {
    if (state.phase === PHASE.TITLE) {
      e.preventDefault();
      if (!e.repeat) handleStart();
    } else if (state.phase === PHASE.GAME_OVER) {
      e.preventDefault();
      if (!e.repeat) handleRestart();
    }
  }
});

// Auto-pause & iOS AudioContext recovery on visibilitychange
let lastTimestamp = 0;

document.addEventListener('visibilitychange', () => {
  if (document.hidden || document.visibilityState === 'hidden') {
    if (state.phase === PHASE.PLAYING) {
      togglePause(state);
      syncHud();
    }
  } else {
    lastTimestamp = 0;
    soundEngine.unlock();
  }
});

// Initial HUD sync & synchronous initial frame render
syncHud();
renderer.render(state, 0);

// Main rAF loop
function loop(timestamp) {
  if (!lastTimestamp) {
    lastTimestamp = timestamp;
  }
  const rawDt = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  const dt = rawDt > 0 ? Math.min(rawDt, MAX_DT) : 0;

  const prevPhase = state.phase;
  const input = inputController.consumeFrameInput();

  stepSimulation(state, input, dt);

  if (state.frameEvents.length > 0) {
    soundEngine.playEvents(state.frameEvents);
  }

  if (prevPhase === PHASE.PLAYING && state.phase === PHASE.GAME_OVER) {
    const result = persistence.recordRun({
      score: state.stats.score,
      maxCombo: state.stats.maxCombo,
      orbsCollected: state.stats.orbsCollected,
    });
    persistedData = result.data;
    isNewHighScore = result.isNewHighScore;
    if (isNewHighScore) {
      soundEngine.playNewHighScore();
    }
    syncHud();
  } else if (prevPhase !== state.phase || state.phase === PHASE.PLAYING) {
    syncHud();
  }

  renderer.render(state, dt);
  window.requestAnimationFrame(loop);
}

window.requestAnimationFrame(loop);

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
