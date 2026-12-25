import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  CHRONO_DURATION,
  CHRONO_TIME_SCALE,
  COMBO_DECAY_SECONDS,
  COMBO_MAX,
  COMBO_MIN,
  COMBO_STEP,
  DIFFICULTY_SCALE_SECONDS,
  EVENT_TYPE,
  GRAZE_BASE_POINTS,
  HAZARD_TYPE,
  LASER_BEAM_DURATION,
  LASER_HALF_WIDTH,
  LASER_TELEGRAPH_DURATION,
  LASER_UNLOCK_SECONDS,
  MAGNET_DURATION,
  MAGNET_PULL_SPEED,
  MAGNET_RADIUS,
  MAX_DT,
  METEOR_BASE_SPEED,
  METEOR_MAX_RADIUS,
  METEOR_MIN_RADIUS,
  ORB_BASE_POINTS,
  ORB_BASE_SPEED,
  ORB_RADIUS,
  ORB_SPAWN_INTERVAL,
  OVERDRIVE_DURATION,
  OVERDRIVE_KILL_POINTS,
  PHASE,
  PLAYER_KEYBOARD_SPEED,
  POWERUP_RADIUS,
  POWERUP_SPAWN_MAX,
  POWERUP_SPAWN_MIN,
  POWERUP_SPEED,
  POWERUP_TYPE,
  SEEKER_BASE_SPEED,
  SEEKER_MAX_VX,
  SEEKER_RADIUS,
  SEEKER_TRACK_ACCEL,
  SEEKER_TRACK_DURATION,
  SEEKER_UNLOCK_SECONDS,
  SHIELD_CLEAR_RADIUS,
  SHIELD_INVULN_SECONDS,
} from './constants.js';
import {
  checkGrazeRing,
  checkSegmentGraze,
  circleIntersectsCircle,
  distanceSquared,
  distanceToSegmentSquared,
} from './collision.js';
import { startRun, togglePause } from './state.js';

export { startRun, togglePause };

const POWERUP_LIST = [
  POWERUP_TYPE.SHIELD,
  POWERUP_TYPE.CHRONO,
  POWERUP_TYPE.MAGNET,
  POWERUP_TYPE.OVERDRIVE,
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function defaultRng() {
  return Math.random();
}

function spawnOrb(state, rng) {
  const margin = ORB_RADIUS + 12;
  const x = margin + rng() * (ARENA_WIDTH - margin * 2);
  state.orbs.push({
    id: state.nextEntityId++,
    x,
    y: -ORB_RADIUS,
    vx: (rng() - 0.5) * 30,
    vy: ORB_BASE_SPEED * (0.9 + rng() * 0.25),
    radius: ORB_RADIUS,
  });
}

function spawnPowerUp(state, rng) {
  const margin = POWERUP_RADIUS + 14;
  const x = margin + rng() * (ARENA_WIDTH - margin * 2);
  const typeIndex = Math.min(
    POWERUP_LIST.length - 1,
    Math.floor(rng() * POWERUP_LIST.length)
  );
  state.powerUps.push({
    id: state.nextEntityId++,
    type: POWERUP_LIST[typeIndex],
    x,
    y: -POWERUP_RADIUS,
    vx: 0,
    vy: POWERUP_SPEED,
    radius: POWERUP_RADIUS,
  });
}

function spawnHazard(state, rng) {
  const elapsed = state.stats.elapsedSeconds;
  const speedScale = 1 + (state.difficulty - 1) * 0.35;

  if (elapsed >= LASER_UNLOCK_SECONDS && rng() < 0.22) {
    const yBase = 120 + rng() * (ARENA_HEIGHT - 240);
    const tilt = (rng() - 0.5) * 140;
    const y2 = clamp(yBase + tilt, 60, ARENA_HEIGHT - 60);
    state.hazards.push({
      id: state.nextEntityId++,
      type: HAZARD_TYPE.LASER,
      x1: 0,
      y1: yBase,
      x2: ARENA_WIDTH,
      y2,
      halfWidth: LASER_HALF_WIDTH,
      state: 'telegraph',
      telegraphRemaining: LASER_TELEGRAPH_DURATION,
      activeRemaining: LASER_BEAM_DURATION,
      grazed: false,
    });
    return;
  }

  if (elapsed >= SEEKER_UNLOCK_SECONDS && rng() < 0.35) {
    const margin = SEEKER_RADIUS + 12;
    const x = margin + rng() * (ARENA_WIDTH - margin * 2);
    state.hazards.push({
      id: state.nextEntityId++,
      type: HAZARD_TYPE.SEEKER,
      x,
      y: -SEEKER_RADIUS,
      vx: 0,
      vy: SEEKER_BASE_SPEED * speedScale,
      radius: SEEKER_RADIUS,
      age: 0,
      grazed: false,
    });
    return;
  }

  const radius =
    METEOR_MIN_RADIUS + rng() * (METEOR_MAX_RADIUS - METEOR_MIN_RADIUS);
  const margin = radius + 8;
  const x = margin + rng() * (ARENA_WIDTH - margin * 2);
  state.hazards.push({
    id: state.nextEntityId++,
    type: HAZARD_TYPE.METEOR,
    x,
    y: -radius,
    vx: (rng() - 0.5) * 70,
    vy: METEOR_BASE_SPEED * speedScale * (0.9 + rng() * 0.3),
    radius,
    age: 0,
    grazed: false,
  });
}

function isHazardWithinShieldClear(hazard, px, py, clearRadius) {
  if (hazard.type === HAZARD_TYPE.LASER) {
    return (
      distanceToSegmentSquared(px, py, hazard.x1, hazard.y1, hazard.x2, hazard.y2) <=
      (clearRadius + hazard.halfWidth) * (clearRadius + hazard.halfWidth)
    );
  }
  const sumR = clearRadius + hazard.radius;
  return distanceSquared(px, py, hazard.x, hazard.y) <= sumR * sumR;
}

/**
 * Pure deterministic simulation step.
 * @param {Object} state
 * @param {Object} [input]
 * @param {number} dt
 * @param {() => number} [rng]
 * @returns {Object}
 */
export function stepSimulation(state, input, dt, rng = defaultRng) {
  state.frameEvents = [];

  const safeInput = input || {};
  const random = typeof rng === 'function' ? rng : defaultRng;

  if (safeInput.pausePressed) {
    togglePause(state);
  }

  if (state.phase !== PHASE.PLAYING || !Number.isFinite(dt) || dt <= 0) {
    return state;
  }

  const clampedDt = Math.min(dt, MAX_DT);

  // Advance elapsed time & difficulty
  state.stats.elapsedSeconds += clampedDt;
  state.difficulty = 1 + state.stats.elapsedSeconds / DIFFICULTY_SCALE_SECONDS;

  // Decrement active effect timers
  const effects = state.activeEffects;
  effects.chronoRemaining = Math.max(0, effects.chronoRemaining - clampedDt);
  effects.magnetRemaining = Math.max(0, effects.magnetRemaining - clampedDt);
  effects.overdriveRemaining = Math.max(0, effects.overdriveRemaining - clampedDt);
  effects.invulnRemaining = Math.max(0, effects.invulnRemaining - clampedDt);

  const hazardDt =
    clampedDt * (effects.chronoRemaining > 0 ? CHRONO_TIME_SCALE : 1.0);

  // Combo decay
  if (state.combo.multiplier > COMBO_MIN) {
    state.combo.decayRemaining -= clampedDt;
    if (state.combo.decayRemaining <= 0) {
      state.combo.multiplier = COMBO_MIN;
      state.combo.decayRemaining = 0;
    }
  }

  // Player movement & clamping
  const player = state.player;
  const prevX = player.x;
  const prevY = player.y;

  const moveDx = Number.isFinite(safeInput.moveDx) ? safeInput.moveDx : 0;
  const moveDy = Number.isFinite(safeInput.moveDy) ? safeInput.moveDy : 0;
  let axisX = Number.isFinite(safeInput.axisX) ? safeInput.axisX : 0;
  let axisY = Number.isFinite(safeInput.axisY) ? safeInput.axisY : 0;

  const axisMag = Math.hypot(axisX, axisY);
  if (axisMag > 1) {
    axisX /= axisMag;
    axisY /= axisMag;
  }

  player.x += moveDx + axisX * PLAYER_KEYBOARD_SPEED * clampedDt;
  player.y += moveDy + axisY * PLAYER_KEYBOARD_SPEED * clampedDt;

  player.x = clamp(player.x, player.radius, ARENA_WIDTH - player.radius);
  player.y = clamp(player.y, player.radius, ARENA_HEIGHT - player.radius);

  player.vx = clampedDt > 1e-6 ? (player.x - prevX) / clampedDt : 0;
  player.vy = clampedDt > 1e-6 ? (player.y - prevY) / clampedDt : 0;

  // Orbs update & collection
  const remainingOrbs = [];
  for (let i = 0; i < state.orbs.length; i++) {
    const orb = state.orbs[i];

    if (effects.magnetRemaining > 0) {
      const dx = player.x - orb.x;
      const dy = player.y - orb.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= MAGNET_RADIUS && dist > 0) {
        const step = Math.min(dist, MAGNET_PULL_SPEED * clampedDt);
        orb.x += (dx / dist) * step;
        orb.y += (dy / dist) * step;
      } else {
        orb.x += orb.vx * clampedDt;
        orb.y += orb.vy * clampedDt;
      }
    } else {
      orb.x += orb.vx * clampedDt;
      orb.y += orb.vy * clampedDt;
    }

    if (
      circleIntersectsCircle(
        player.x,
        player.y,
        player.radius,
        orb.x,
        orb.y,
        orb.radius
      )
    ) {
      const points = Math.round(ORB_BASE_POINTS * state.combo.multiplier);
      state.stats.score += points;
      state.stats.orbsCollected += 1;
      if (state.combo.multiplier > COMBO_MIN) {
        state.combo.decayRemaining = COMBO_DECAY_SECONDS;
      }
      state.frameEvents.push({
        type: EVENT_TYPE.ORB_COLLECTED,
        x: orb.x,
        y: orb.y,
        points,
        combo: state.combo.multiplier,
      });
      continue;
    }

    if (
      orb.y <= ARENA_HEIGHT + orb.radius * 2 &&
      orb.x >= -orb.radius * 4 &&
      orb.x <= ARENA_WIDTH + orb.radius * 4
    ) {
      remainingOrbs.push(orb);
    }
  }
  state.orbs = remainingOrbs;

  // Power-ups update & collection
  const remainingPowerUps = [];
  for (let i = 0; i < state.powerUps.length; i++) {
    const pu = state.powerUps[i];
    pu.x += pu.vx * clampedDt;
    pu.y += pu.vy * clampedDt;

    if (
      circleIntersectsCircle(
        player.x,
        player.y,
        player.radius,
        pu.x,
        pu.y,
        pu.radius
      )
    ) {
      if (pu.type === POWERUP_TYPE.SHIELD) {
        effects.shield = true;
      } else if (pu.type === POWERUP_TYPE.CHRONO) {
        effects.chronoRemaining = CHRONO_DURATION;
      } else if (pu.type === POWERUP_TYPE.MAGNET) {
        effects.magnetRemaining = MAGNET_DURATION;
      } else if (pu.type === POWERUP_TYPE.OVERDRIVE) {
        effects.overdriveRemaining = OVERDRIVE_DURATION;
      }
      state.frameEvents.push({
        type: EVENT_TYPE.POWERUP_COLLECTED,
        x: pu.x,
        y: pu.y,
        powerUpType: pu.type,
      });
      continue;
    }

    if (
      pu.y <= ARENA_HEIGHT + pu.radius * 2 &&
      pu.x >= -pu.radius * 4 &&
      pu.x <= ARENA_WIDTH + pu.radius * 4
    ) {
      remainingPowerUps.push(pu);
    }
  }
  state.powerUps = remainingPowerUps;

  // Hazards update & collision
  const survivingHazards = [];
  let shieldBrokenThisFrame = false;

  for (let i = 0; i < state.hazards.length; i++) {
    const h = state.hazards[i];

    if (h.type === HAZARD_TYPE.METEOR) {
      h.age += hazardDt;
      h.x += h.vx * hazardDt;
      h.y += h.vy * hazardDt;
      if (
        h.y > ARENA_HEIGHT + h.radius * 2 ||
        h.x < -h.radius * 4 ||
        h.x > ARENA_WIDTH + h.radius * 4
      ) {
        continue;
      }
    } else if (h.type === HAZARD_TYPE.SEEKER) {
      h.age += hazardDt;
      if (h.age <= SEEKER_TRACK_DURATION) {
        const dx = player.x - h.x;
        const dir = dx === 0 ? 0 : dx > 0 ? 1 : -1;
        h.vx = clamp(
          h.vx + dir * SEEKER_TRACK_ACCEL * hazardDt,
          -SEEKER_MAX_VX,
          SEEKER_MAX_VX
        );
      }
      h.x += h.vx * hazardDt;
      h.y += h.vy * hazardDt;
      if (
        h.y > ARENA_HEIGHT + h.radius * 2 ||
        h.x < -h.radius * 4 ||
        h.x > ARENA_WIDTH + h.radius * 4
      ) {
        continue;
      }
    } else if (h.type === HAZARD_TYPE.LASER) {
      if (h.state === 'telegraph') {
        h.telegraphRemaining -= hazardDt;
        if (h.telegraphRemaining <= 0) {
          h.telegraphRemaining = 0;
          h.state = 'active';
          state.frameEvents.push({
            type: EVENT_TYPE.LASER_FIRE,
            x: (h.x1 + h.x2) * 0.5,
            y: (h.y1 + h.y2) * 0.5,
          });
        }
      } else if (h.state === 'active') {
        h.activeRemaining -= hazardDt;
        if (h.activeRemaining <= 0) {
          continue;
        }
      }
    }

    // Collision / graze evaluation
    let result = { hit: false, grazed: false };
    let eventX = player.x;
    let eventY = player.y;

    if (h.type === HAZARD_TYPE.LASER) {
      if (h.state === 'active') {
        result = checkSegmentGraze(
          player.x,
          player.y,
          player.radius,
          player.grazeRadius,
          h.x1,
          h.y1,
          h.x2,
          h.y2,
          h.halfWidth
        );
        eventX = player.x;
        eventY = player.y;
      }
    } else {
      result = checkGrazeRing(
        player.x,
        player.y,
        player.radius,
        player.grazeRadius,
        h.x,
        h.y,
        h.radius
      );
      eventX = h.x;
      eventY = h.y;
    }

    if (result.hit) {
      if (effects.overdriveRemaining > 0) {
        const points = Math.round(OVERDRIVE_KILL_POINTS * state.combo.multiplier);
        state.stats.score += points;
        state.stats.overdriveKills += 1;
        state.frameEvents.push({
          type: EVENT_TYPE.OVERDRIVE_KILL,
          x: eventX,
          y: eventY,
          points,
          combo: state.combo.multiplier,
        });
        continue;
      }

      if (effects.invulnRemaining <= 0) {
        if (effects.shield) {
          effects.shield = false;
          effects.invulnRemaining = SHIELD_INVULN_SECONDS;
          shieldBrokenThisFrame = true;
          state.frameEvents.push({
            type: EVENT_TYPE.SHIELD_BREAK,
            x: player.x,
            y: player.y,
          });
          // Remove the hitting hazard; radial clear runs after loop
          continue;
        }

        // Game Over
        state.frameEvents.push({
          type: EVENT_TYPE.PLAYER_HIT,
          x: player.x,
          y: player.y,
        });
        state.frameEvents.push({
          type: EVENT_TYPE.GAME_OVER,
          finalScore: state.stats.score,
        });
        state.phase = PHASE.GAME_OVER;
        // Keep remaining hazards as-is (including current) and stop processing
        for (let j = i; j < state.hazards.length; j++) {
          survivingHazards.push(state.hazards[j]);
        }
        state.hazards = survivingHazards;
        return state;
      }
    } else if (
      result.grazed &&
      !h.grazed &&
      effects.invulnRemaining <= 0 &&
      effects.overdriveRemaining <= 0
    ) {
      h.grazed = true;
      state.combo.multiplier = Math.min(
        COMBO_MAX,
        state.combo.multiplier + COMBO_STEP
      );
      state.combo.decayRemaining = COMBO_DECAY_SECONDS;
      state.stats.maxCombo = Math.max(
        state.stats.maxCombo,
        state.combo.multiplier
      );
      state.stats.grazes += 1;
      const points = Math.round(GRAZE_BASE_POINTS * state.combo.multiplier);
      state.stats.score += points;
      state.frameEvents.push({
        type: EVENT_TYPE.GRAZE,
        x: eventX,
        y: eventY,
        points,
        combo: state.combo.multiplier,
      });
    }

    survivingHazards.push(h);
  }

  if (shieldBrokenThisFrame) {
    state.hazards = survivingHazards.filter(
      (h) => !isHazardWithinShieldClear(h, player.x, player.y, SHIELD_CLEAR_RADIUS)
    );
  } else {
    state.hazards = survivingHazards;
  }

  // Spawners (only while PLAYING)
  if (state.phase === PHASE.PLAYING) {
    state.spawners.orbTimer -= clampedDt;
    if (state.spawners.orbTimer <= 0) {
      state.spawners.orbTimer += ORB_SPAWN_INTERVAL;
      spawnOrb(state, random);
    }

    state.spawners.hazardTimer -= hazardDt;
    if (state.spawners.hazardTimer <= 0) {
      const interval = Math.max(
        0.28,
        0.95 / (1 + (state.difficulty - 1) * 0.45)
      );
      state.spawners.hazardTimer += interval;
      spawnHazard(state, random);
    }

    state.spawners.powerUpTimer -= clampedDt;
    if (state.spawners.powerUpTimer <= 0) {
      state.spawners.powerUpTimer +=
        POWERUP_SPAWN_MIN + random() * (POWERUP_SPAWN_MAX - POWERUP_SPAWN_MIN);
      spawnPowerUp(state, random);
    }
  }

  return state;
}
