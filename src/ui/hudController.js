import { PHASE } from '../engine/constants.js';

function setVisible(el, visible) {
  if (!el) return;
  el.hidden = !visible;
  el.setAttribute('aria-hidden', visible ? 'false' : 'true');
}

function setPowerUpBadge(badge, active, timerText) {
  if (!badge) return;
  setVisible(badge, active);
  if (active) {
    badge.setAttribute('data-active', 'true');
    const timerEl = badge.querySelector('.powerup-timer');
    if (timerEl && timerText !== undefined) {
      timerEl.textContent = timerText;
    }
  } else {
    badge.removeAttribute('data-active');
  }
}

export function createHudController(doc, handlers = {}) {
  const titleScreen = doc.querySelector('[data-screen="title"]');
  const playingScreen = doc.querySelector('[data-screen="playing"]');
  const pausedScreen = doc.querySelector('[data-screen="paused"]');
  const gameOverScreen = doc.querySelector('[data-screen="game_over"]');

  const startBtn = doc.getElementById('start-btn');
  const pauseBtn = doc.getElementById('pause-btn');
  const resumeBtn = doc.getElementById('resume-btn');
  const restartBtn = doc.getElementById('restart-btn');
  const muteBtn = doc.getElementById('mute-btn');

  const scoreValue = doc.getElementById('score-value');
  const comboValue = doc.getElementById('combo-value');
  const highScoreValue = doc.getElementById('high-score-value');
  const finalScoreValue = doc.getElementById('final-score-value');
  const bestComboValue = doc.getElementById('best-combo-value');
  const newHighScoreBadge = doc.getElementById('new-high-score-badge');

  const shieldBadge = doc.querySelector('[data-powerup="shield"]');
  const chronoBadge = doc.querySelector('[data-powerup="chrono"]');
  const magnetBadge = doc.querySelector('[data-powerup="magnet"]');
  const overdriveBadge = doc.querySelector('[data-powerup="overdrive"]');

  if (startBtn && typeof handlers.onStart === 'function') {
    startBtn.addEventListener('click', handlers.onStart);
  }
  if (pauseBtn && typeof handlers.onPause === 'function') {
    pauseBtn.addEventListener('click', handlers.onPause);
  }
  if (resumeBtn && typeof handlers.onResume === 'function') {
    resumeBtn.addEventListener('click', handlers.onResume);
  }
  if (restartBtn && typeof handlers.onRestart === 'function') {
    restartBtn.addEventListener('click', handlers.onRestart);
  }
  if (muteBtn && typeof handlers.onToggleMute === 'function') {
    muteBtn.addEventListener('click', handlers.onToggleMute);
  }

  function sync(state, persistedData = {}, isNewHighScore = false) {
    const phase = state ? state.phase : PHASE.TITLE;
    const stats = (state && state.stats) || {};
    const combo = (state && state.combo) || {};
    const effects = (state && state.activeEffects) || {};

    setVisible(titleScreen, phase === PHASE.TITLE);
    setVisible(playingScreen, phase === PHASE.PLAYING);
    setVisible(pausedScreen, phase === PHASE.PAUSED);
    setVisible(gameOverScreen, phase === PHASE.GAME_OVER);

    if (scoreValue) {
      scoreValue.textContent = String(Math.floor(stats.score || 0));
    }
    if (comboValue) {
      comboValue.textContent = `${Number(combo.multiplier || 1).toFixed(1)}x`;
    }
    if (highScoreValue) {
      highScoreValue.textContent = String(
        Math.floor(persistedData.highScore || 0)
      );
    }
    if (finalScoreValue) {
      finalScoreValue.textContent = String(Math.floor(stats.score || 0));
    }
    if (bestComboValue) {
      bestComboValue.textContent = `${Math.max(
        1,
        Number(stats.maxCombo || 1)
      ).toFixed(1)}x`;
    }

    setVisible(
      newHighScoreBadge,
      phase === PHASE.GAME_OVER && Boolean(isNewHighScore)
    );

    if (muteBtn) {
      muteBtn.setAttribute(
        'aria-pressed',
        persistedData.muted ? 'true' : 'false'
      );
    }

    setPowerUpBadge(shieldBadge, Boolean(effects.shield), 'ACTIVE');
    setPowerUpBadge(
      chronoBadge,
      (effects.chronoRemaining || 0) > 0,
      `${Number(effects.chronoRemaining || 0).toFixed(1)}s`
    );
    setPowerUpBadge(
      magnetBadge,
      (effects.magnetRemaining || 0) > 0,
      `${Number(effects.magnetRemaining || 0).toFixed(1)}s`
    );
    setPowerUpBadge(
      overdriveBadge,
      (effects.overdriveRemaining || 0) > 0,
      `${Number(effects.overdriveRemaining || 0).toFixed(1)}s`
    );
  }

  return {
    sync,
  };
}
