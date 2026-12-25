import {
  COMBO_MIN,
  PHASE,
  PLAYER_GRAZE_RADIUS,
  PLAYER_RADIUS,
  PLAYER_START_X,
  PLAYER_START_Y,
} from './constants.js';

/**
 * Creates a fresh GameState object.
 * @param {Object} [options]
 * @param {string} [options.phase]
 * @returns {Object}
 */
export function createInitialState(options = {}) {
  const initialPhase =
    options && typeof options.phase === 'string' ? options.phase : PHASE.TITLE;

  return {
    phase: initialPhase,
    nextEntityId: 1,
    player: {
      x: PLAYER_START_X,
      y: PLAYER_START_Y,
      vx: 0,
      vy: 0,
      radius: PLAYER_RADIUS,
      grazeRadius: PLAYER_GRAZE_RADIUS,
    },
    hazards: [],
    orbs: [],
    powerUps: [],
    activeEffects: {
      shield: false,
      chronoRemaining: 0,
      magnetRemaining: 0,
      overdriveRemaining: 0,
      invulnRemaining: 0,
    },
    combo: {
      multiplier: COMBO_MIN,
      decayRemaining: 0,
    },
    stats: {
      score: 0,
      elapsedSeconds: 0,
      orbsCollected: 0,
      grazes: 0,
      maxCombo: COMBO_MIN,
      overdriveKills: 0,
    },
    difficulty: 1.0,
    spawners: {
      orbTimer: 0.4,
      hazardTimer: 0.7,
      powerUpTimer: 8.0,
    },
    frameEvents: [],
  };
}

/**
 * Resets run entities/stats and transitions state into PHASE.PLAYING.
 * @param {Object} state
 * @returns {Object}
 */
export function startRun(state) {
  const fresh = createInitialState({ phase: PHASE.PLAYING });
  state.phase = fresh.phase;
  state.nextEntityId = fresh.nextEntityId;
  state.player = fresh.player;
  state.hazards = fresh.hazards;
  state.orbs = fresh.orbs;
  state.powerUps = fresh.powerUps;
  state.activeEffects = fresh.activeEffects;
  state.combo = fresh.combo;
  state.stats = fresh.stats;
  state.difficulty = fresh.difficulty;
  state.spawners = fresh.spawners;
  state.frameEvents = [];
  return state;
}

/**
 * Toggles between PHASE.PLAYING and PHASE.PAUSED.
 * No-op in TITLE or GAME_OVER phases.
 * @param {Object} state
 * @returns {Object}
 */
export function togglePause(state) {
  if (state.phase === PHASE.PLAYING) {
    state.phase = PHASE.PAUSED;
  } else if (state.phase === PHASE.PAUSED) {
    state.phase = PHASE.PLAYING;
  }
  return state;
}
