import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  CHRONO_DURATION,
  CHRONO_TIME_SCALE,
  COMBO_DECAY_SECONDS,
  COMBO_MAX,
  COMBO_MIN,
  EVENT_TYPE,
  HAZARD_TYPE,
  LASER_BEAM_DURATION,
  LASER_HALF_WIDTH,
  LASER_TELEGRAPH_DURATION,
  LASER_UNLOCK_SECONDS,
  MAGNET_DURATION,
  MAX_DT,
  OVERDRIVE_DURATION,
  OVERDRIVE_KILL_POINTS,
  PHASE,
  PLAYER_KEYBOARD_SPEED,
  POWERUP_RADIUS,
  POWERUP_TYPE,
  SEEKER_RADIUS,
  SEEKER_UNLOCK_SECONDS,
  SHIELD_CLEAR_RADIUS,
  SHIELD_INVULN_SECONDS,
} from '../src/engine/constants.js';
import { createRng } from '../src/engine/rng.js';
import { createInitialState, startRun, togglePause } from '../src/engine/state.js';
import { stepSimulation } from '../src/engine/simulation.js';

describe('simulation engine', () => {
  it('is deterministic for identical seed and inputs, and clamps/ignores invalid dt', () => {
    const s1 = startRun(createInitialState());
    const s2 = startRun(createInitialState());
    const rng1 = createRng(42);
    const rng2 = createRng(42);

    for (let i = 0; i < 60; i++) {
      const input = { axisX: i % 2 === 0 ? 1 : -1, axisY: 0 };
      stepSimulation(s1, input, 1 / 60, rng1);
      stepSimulation(s2, input, 1 / 60, rng2);
    }

    assert.deepEqual(s1, s2);

    // dt clamping: dt = 1.0 clamps to MAX_DT (0.05)
    const sClamped = startRun(createInitialState());
    stepSimulation(sClamped, {}, 1.0, createRng(7));
    assert.equal(sClamped.stats.elapsedSeconds, MAX_DT);

    // dt <= 0 or NaN is a no-op and clears frameEvents
    sClamped.frameEvents = [{ type: 'dummy' }];
    stepSimulation(sClamped, {}, 0, createRng(7));
    assert.deepEqual(sClamped.frameEvents, []);
    assert.equal(sClamped.stats.elapsedSeconds, MAX_DT);

    stepSimulation(sClamped, {}, -0.1, createRng(7));
    assert.equal(sClamped.stats.elapsedSeconds, MAX_DT);

    stepSimulation(sClamped, {}, Number.NaN, createRng(7));
    assert.equal(sClamped.stats.elapsedSeconds, MAX_DT);
  });

  it('respects phase transitions and pause toggling', () => {
    const state = createInitialState();
    assert.equal(state.phase, PHASE.TITLE);

    // Does not advance in TITLE
    stepSimulation(state, { axisX: 1 }, 0.05, createRng(1));
    assert.equal(state.stats.elapsedSeconds, 0);

    // togglePause is a no-op in TITLE
    togglePause(state);
    assert.equal(state.phase, PHASE.TITLE);

    startRun(state);
    assert.equal(state.phase, PHASE.PLAYING);

    // pausePressed toggles PLAYING -> PAUSED -> PLAYING
    stepSimulation(state, { pausePressed: true }, 0.05, createRng(1));
    assert.equal(state.phase, PHASE.PAUSED);
    assert.equal(state.stats.elapsedSeconds, 0);

    stepSimulation(state, {}, 0.05, createRng(1));
    assert.equal(state.stats.elapsedSeconds, 0);

    stepSimulation(state, { pausePressed: true }, 0.05, createRng(1));
    assert.equal(state.phase, PHASE.PLAYING);
    assert.ok(state.stats.elapsedSeconds > 0);
  });

  it('handles relative drag, normalized diagonal keyboard movement, and arena clamping', () => {
    const state = startRun(createInitialState());
    const startX = state.player.x;
    const startY = state.player.y;

    // Relative drag
    stepSimulation(state, { moveDx: 25, moveDy: -40 }, 0.02, createRng(1));
    assert.equal(state.player.x, startX + 25);
    assert.equal(state.player.y, startY - 40);

    // Normalized diagonal keyboard movement
    const sDiag = startRun(createInitialState());
    const dt = 0.05;
    stepSimulation(sDiag, { axisX: 1, axisY: 1 }, dt, createRng(1));
    const expectedDelta = (PLAYER_KEYBOARD_SPEED * dt) / Math.SQRT2;
    assert.ok(Math.abs(sDiag.player.x - (startX + expectedDelta)) < 1e-6);
    assert.ok(Math.abs(sDiag.player.y - (startY + expectedDelta)) < 1e-6);

    // Clamping at all 4 boundaries
    stepSimulation(sDiag, { moveDx: -10000, moveDy: -10000 }, 0.016, createRng(1));
    assert.equal(sDiag.player.x, sDiag.player.radius);
    assert.equal(sDiag.player.y, sDiag.player.radius);

    stepSimulation(sDiag, { moveDx: 10000, moveDy: 10000 }, 0.016, createRng(1));
    assert.equal(sDiag.player.x, ARENA_WIDTH - sDiag.player.radius);
    assert.equal(sDiag.player.y, ARENA_HEIGHT - sDiag.player.radius);
  });

  it('collects orbs, awards combo-scaled points, and emits orb_collected', () => {
    const state = startRun(createInitialState());
    state.combo.multiplier = 2.0;
    state.combo.decayRemaining = 1.0;
    state.orbs.push({
      id: 99,
      x: state.player.x,
      y: state.player.y,
      vx: 0,
      vy: 0,
      radius: 10,
    });

    stepSimulation(state, {}, 0.016, createRng(1));
    assert.equal(state.stats.orbsCollected, 1);
    assert.equal(state.stats.score, 20);
    assert.equal(state.orbs.length, 0);
    assert.equal(state.combo.decayRemaining, COMBO_DECAY_SECONDS);
    assert.equal(state.frameEvents.length, 1);
    assert.equal(state.frameEvents[0].type, EVENT_TYPE.ORB_COLLECTED);
    assert.equal(state.frameEvents[0].points, 20);
  });

  it('awards single graze per hazard, caps combo at 8.0x, skips graze when invuln/overdrive, and decays combo after 3.5s', () => {
    const state = startRun(createInitialState());
    // Place meteor in graze ring (player radius 13, graze 38, meteor radius 10 => dist 30 is graze)
    state.hazards.push({
      id: 50,
      type: HAZARD_TYPE.METEOR,
      x: state.player.x + 30,
      y: state.player.y,
      vx: 0,
      vy: 0,
      radius: 10,
      age: 0,
      grazed: false,
    });

    stepSimulation(state, {}, 0.016, createRng(1));
    assert.equal(state.stats.grazes, 1);
    assert.equal(state.combo.multiplier, 1.25);
    assert.equal(state.stats.maxCombo, 1.25);
    assert.equal(state.stats.score, Math.round(5 * 1.25));
    assert.equal(state.frameEvents.some((e) => e.type === EVENT_TYPE.GRAZE), true);

    // Next frame: same hazard must not double-graze
    stepSimulation(state, {}, 0.016, createRng(1));
    assert.equal(state.stats.grazes, 1);

    // Combo cap at COMBO_MAX (8.0)
    state.combo.multiplier = COMBO_MAX;
    state.hazards.push({
      id: 51,
      type: HAZARD_TYPE.METEOR,
      x: state.player.x - 30,
      y: state.player.y,
      vx: 0,
      vy: 0,
      radius: 10,
      age: 0,
      grazed: false,
    });
    stepSimulation(state, {}, 0.016, createRng(1));
    assert.equal(state.combo.multiplier, COMBO_MAX);

    // No graze during invuln
    state.activeEffects.invulnRemaining = 1.0;
    state.hazards.push({
      id: 52,
      type: HAZARD_TYPE.METEOR,
      x: state.player.x,
      y: state.player.y + 30,
      vx: 0,
      vy: 0,
      radius: 10,
      age: 0,
      grazed: false,
    });
    const grazesBefore = state.stats.grazes;
    stepSimulation(state, {}, 0.016, createRng(1));
    assert.equal(state.stats.grazes, grazesBefore);

    // Decay back to 1.0x after 3.5s
    state.activeEffects.invulnRemaining = 0;
    state.hazards = [];
    state.combo.multiplier = 2.5;
    state.combo.decayRemaining = 0.04;
    stepSimulation(state, {}, 0.05, createRng(1));
    assert.equal(state.combo.multiplier, COMBO_MIN);
    assert.equal(state.combo.decayRemaining, 0);
  });

  it('scales difficulty, tracks seekers, and transitions lasers from telegraph to active', () => {
    const state = startRun(createInitialState());
    state.stats.elapsedSeconds = 25;
    stepSimulation(state, {}, 0.05, createRng(1));
    assert.ok(Math.abs(state.difficulty - (1 + 25.05 / 25)) < 1e-9);

    // Seeker tracks player X
    const sSeeker = startRun(createInitialState());
    sSeeker.hazards.push({
      id: 10,
      type: HAZARD_TYPE.SEEKER,
      x: 50,
      y: 100,
      vx: 0,
      vy: 200,
      radius: SEEKER_RADIUS,
      age: 0,
      grazed: false,
    });
    stepSimulation(sSeeker, {}, 0.05, createRng(1));
    assert.ok(sSeeker.hazards[0].vx > 0);

    // Laser telegraph (0.8s) -> active (0.45s) -> removed
    const sLaser = startRun(createInitialState());
    sLaser.hazards.push({
      id: 20,
      type: HAZARD_TYPE.LASER,
      x1: 0,
      y1: sLaser.player.y,
      x2: ARENA_WIDTH,
      y2: sLaser.player.y,
      halfWidth: LASER_HALF_WIDTH,
      state: 'telegraph',
      telegraphRemaining: 0.03,
      activeRemaining: LASER_BEAM_DURATION,
      grazed: false,
    });

    // While still in telegraph, no collision even though overlapping player
    sLaser.hazards[0].telegraphRemaining = LASER_TELEGRAPH_DURATION;
    stepSimulation(sLaser, {}, 0.05, createRng(1));
    assert.equal(sLaser.phase, PHASE.PLAYING);
    assert.equal(sLaser.hazards[0].state, 'telegraph');

    // Trigger transition to active -> fires laser_fire and hits player
    sLaser.hazards[0].telegraphRemaining = 0.02;
    stepSimulation(sLaser, {}, 0.05, createRng(1));
    assert.equal(
      sLaser.frameEvents.some((e) => e.type === EVENT_TYPE.LASER_FIRE),
      true
    );
    assert.equal(sLaser.phase, PHASE.GAME_OVER);
  });

  it('supports all 4 power-ups: Shield, Chrono, Magnet, Overdrive', () => {
    // 1. Shield: absorbs hit, clears hazards within 160px, grants 1.2s i-frames, emits shield_break
    const sShield = startRun(createInitialState());
    sShield.powerUps.push({
      id: 1,
      type: POWERUP_TYPE.SHIELD,
      x: sShield.player.x,
      y: sShield.player.y,
      vx: 0,
      vy: 0,
      radius: 15,
    });
    stepSimulation(sShield, {}, 0.016, createRng(1));
    assert.equal(sShield.activeEffects.shield, true);

    // Add hitting meteor, nearby meteor (within 160px), and far meteor (beyond 160px)
    sShield.hazards.push(
      {
        id: 2,
        type: HAZARD_TYPE.METEOR,
        x: sShield.player.x,
        y: sShield.player.y,
        vx: 0,
        vy: 0,
        radius: 14,
        age: 0,
        grazed: false,
      },
      {
        id: 3,
        type: HAZARD_TYPE.METEOR,
        x: sShield.player.x + 100,
        y: sShield.player.y,
        vx: 0,
        vy: 0,
        radius: 14,
        age: 0,
        grazed: false,
      },
      {
        id: 4,
        type: HAZARD_TYPE.METEOR,
        x: sShield.player.x,
        y: sShield.player.y - (SHIELD_CLEAR_RADIUS + 40),
        vx: 0,
        vy: 0,
        radius: 14,
        age: 0,
        grazed: false,
      }
    );
    stepSimulation(sShield, {}, 0.016, createRng(1));
    assert.equal(sShield.phase, PHASE.PLAYING);
    assert.equal(sShield.activeEffects.shield, false);
    assert.equal(sShield.activeEffects.invulnRemaining, SHIELD_INVULN_SECONDS);
    assert.equal(sShield.hazards.length, 1);
    assert.equal(sShield.hazards[0].id, 4);
    assert.equal(
      sShield.frameEvents.some((e) => e.type === EVENT_TYPE.SHIELD_BREAK),
      true
    );

    // 2. Chrono: slows hazard movement to 0.45x
    const sChrono = startRun(createInitialState());
    sChrono.powerUps.push({
      id: 1,
      type: POWERUP_TYPE.CHRONO,
      x: sChrono.player.x,
      y: sChrono.player.y,
      vx: 0,
      vy: 0,
      radius: 15,
    });
    sChrono.hazards.push({
      id: 2,
      type: HAZARD_TYPE.METEOR,
      x: 50,
      y: 100,
      vx: 0,
      vy: 200,
      radius: 14,
      age: 0,
      grazed: false,
    });
    stepSimulation(sChrono, {}, 0.05, createRng(1));
    assert.equal(sChrono.activeEffects.chronoRemaining, CHRONO_DURATION);
    stepSimulation(sChrono, {}, 0.05, createRng(1));
    const expectedY = 100 + 200 * 0.05 + 200 * 0.05 * CHRONO_TIME_SCALE;
    assert.ok(Math.abs(sChrono.hazards[0].y - expectedY) < 1e-6);

    // 3. Magnet: pulls orbs within 220px toward player
    const sMagnet = startRun(createInitialState());
    sMagnet.activeEffects.magnetRemaining = MAGNET_DURATION;
    sMagnet.orbs.push({
      id: 1,
      x: sMagnet.player.x + 150,
      y: sMagnet.player.y,
      vx: 0,
      vy: 140,
      radius: 10,
    });
    stepSimulation(sMagnet, {}, 0.05, createRng(1));
    assert.ok(sMagnet.orbs[0].x < sMagnet.player.x + 150);

    // 4. Overdrive: destroys collided hazards for +25 * combo + overdrive_kill
    const sOverdrive = startRun(createInitialState());
    sOverdrive.activeEffects.overdriveRemaining = OVERDRIVE_DURATION;
    sOverdrive.combo.multiplier = 2.0;
    sOverdrive.combo.decayRemaining = COMBO_DECAY_SECONDS;
    sOverdrive.hazards.push({
      id: 1,
      type: HAZARD_TYPE.METEOR,
      x: sOverdrive.player.x,
      y: sOverdrive.player.y,
      vx: 0,
      vy: 0,
      radius: 14,
      age: 0,
      grazed: false,
    });
    stepSimulation(sOverdrive, {}, 0.016, createRng(1));
    assert.equal(sOverdrive.phase, PHASE.PLAYING);
    assert.equal(sOverdrive.stats.overdriveKills, 1);
    assert.equal(sOverdrive.stats.score, 50);
    assert.equal(sOverdrive.hazards.length, 0);
    assert.equal(
      sOverdrive.frameEvents.some((e) => e.type === EVENT_TYPE.OVERDRIVE_KILL),
      true
    );
  });

  it('triggers game_over on unshielded non-invuln hit', () => {
    const state = startRun(createInitialState());
    state.stats.score = 120;
    state.hazards.push({
      id: 1,
      type: HAZARD_TYPE.METEOR,
      x: state.player.x,
      y: state.player.y,
      vx: 0,
      vy: 0,
      radius: 14,
      age: 0,
      grazed: false,
    });

    stepSimulation(state, {}, 0.016, createRng(1));
    assert.equal(state.phase, PHASE.GAME_OVER);
    assert.equal(
      state.frameEvents.some((e) => e.type === EVENT_TYPE.PLAYER_HIT),
      true
    );
    const goEvent = state.frameEvents.find(
      (e) => e.type === EVENT_TYPE.GAME_OVER
    );
    assert.ok(goEvent);
    assert.equal(goEvent.finalScore, 120);
  });

  it('ignores Infinity/-Infinity dt, sanitizes non-finite inputs, handles subnormal dt, and uses defaultRng when omitted', () => {
    const state = startRun(createInitialState());
    const startX = state.player.x;
    const startY = state.player.y;

    // Infinity and -Infinity dt are ignored
    stepSimulation(state, { moveDx: 50, moveDy: 50 }, Infinity, createRng(1));
    assert.equal(state.stats.elapsedSeconds, 0);
    assert.equal(state.player.x, startX);

    stepSimulation(state, { moveDx: 50, moveDy: 50 }, -Infinity, createRng(1));
    assert.equal(state.stats.elapsedSeconds, 0);
    assert.equal(state.player.x, startX);

    // Non-finite input fields do not produce NaN
    stepSimulation(
      state,
      { moveDx: Number.NaN, moveDy: Infinity, axisX: -Infinity, axisY: Number.NaN },
      0.016,
      createRng(1)
    );
    assert.ok(Number.isFinite(state.player.x));
    assert.ok(Number.isFinite(state.player.y));
    assert.equal(state.player.x, startX);
    assert.equal(state.player.y, startY);

    // Subnormal dt (Number.MIN_VALUE) with movement does not overflow vx/vy to Infinity
    stepSimulation(state, { moveDx: 10, moveDy: -10 }, Number.MIN_VALUE, createRng(1));
    assert.ok(Number.isFinite(state.player.vx));
    assert.ok(Number.isFinite(state.player.vy));
    assert.equal(state.player.vx, 0);
    assert.equal(state.player.vy, 0);

    // Omitted rng uses defaultRng() and spawns cleanly without throwing
    state.spawners.orbTimer = 0;
    state.spawners.hazardTimer = 0;
    state.spawners.powerUpTimer = 0;
    stepSimulation(state, {}, 0.016);
    assert.ok(state.orbs.length >= 1);
    assert.ok(state.hazards.length >= 1);
    assert.ok(state.powerUps.length >= 1);
  });

  it('spawns power-ups, seekers, and lasers, and despawns off-screen/expired entities', () => {
    const state = startRun(createInitialState());

    // Power-up spawn when timer <= 0
    state.spawners.powerUpTimer = 0.01;
    stepSimulation(state, {}, 0.02, () => 0.1);
    assert.equal(state.powerUps.length, 1);
    assert.ok(state.spawners.powerUpTimer > 0);

    // Seeker spawn when elapsed >= SEEKER_UNLOCK_SECONDS and rng < 0.35
    state.stats.elapsedSeconds = SEEKER_UNLOCK_SECONDS;
    state.spawners.hazardTimer = 0.01;
    // rng returns 0.2 (< 0.35) for seeker branch
    stepSimulation(state, {}, 0.02, () => 0.2);
    assert.equal(state.hazards.some((h) => h.type === HAZARD_TYPE.SEEKER), true);

    // Laser spawn when elapsed >= LASER_UNLOCK_SECONDS and rng < 0.22
    state.hazards = [];
    state.stats.elapsedSeconds = LASER_UNLOCK_SECONDS;
    state.spawners.hazardTimer = 0.01;
    stepSimulation(state, {}, 0.02, () => 0.1);
    assert.equal(state.hazards.some((h) => h.type === HAZARD_TYPE.LASER), true);

    // Off-screen despawn for orbs, powerUps, METEOR, SEEKER, and active LASER expiry
    state.hazards = [];
    state.orbs = [
      { id: 100, x: 100, y: ARENA_HEIGHT + 50, vx: 0, vy: 50, radius: 10 },
    ];
    state.powerUps = [
      {
        id: 101,
        type: POWERUP_TYPE.CHRONO,
        x: 100,
        y: ARENA_HEIGHT + 50,
        vx: 0,
        vy: 50,
        radius: POWERUP_RADIUS,
      },
    ];
    state.hazards = [
      {
        id: 102,
        type: HAZARD_TYPE.METEOR,
        x: 100,
        y: ARENA_HEIGHT + 100,
        vx: 0,
        vy: 50,
        radius: 15,
        age: 0,
        grazed: false,
      },
      {
        id: 103,
        type: HAZARD_TYPE.SEEKER,
        x: -100,
        y: 200,
        vx: -50,
        vy: 50,
        radius: SEEKER_RADIUS,
        age: 0,
        grazed: false,
      },
      {
        id: 104,
        type: HAZARD_TYPE.LASER,
        x1: 0,
        y1: 50,
        x2: ARENA_WIDTH,
        y2: 50,
        halfWidth: LASER_HALF_WIDTH,
        state: 'active',
        telegraphRemaining: 0,
        activeRemaining: 0.01,
        grazed: false,
      },
    ];

    stepSimulation(state, {}, 0.02, createRng(1));
    assert.equal(state.orbs.length, 0);
    assert.equal(state.powerUps.length, 0);
    assert.equal(state.hazards.length, 0);
  });

  it('collects MAGNET & OVERDRIVE, skips graze in Overdrive, destroys active LASER without breaking Shield, and Shield clears nearby LASER only', () => {
    // Collect MAGNET and OVERDRIVE power-ups
    const sCollect = startRun(createInitialState());
    sCollect.powerUps.push(
      {
        id: 1,
        type: POWERUP_TYPE.MAGNET,
        x: sCollect.player.x,
        y: sCollect.player.y,
        vx: 0,
        vy: 0,
        radius: POWERUP_RADIUS,
      },
      {
        id: 2,
        type: POWERUP_TYPE.OVERDRIVE,
        x: sCollect.player.x,
        y: sCollect.player.y,
        vx: 0,
        vy: 0,
        radius: POWERUP_RADIUS,
      }
    );
    stepSimulation(sCollect, {}, 0.016, createRng(1));
    assert.equal(sCollect.activeEffects.magnetRemaining, MAGNET_DURATION);
    assert.equal(sCollect.activeEffects.overdriveRemaining, OVERDRIVE_DURATION);

    // Overdrive skips graze on METEOR and destroys active LASER without breaking Shield
    sCollect.activeEffects.shield = true;
    sCollect.combo.multiplier = 2.0;
    sCollect.combo.decayRemaining = COMBO_DECAY_SECONDS;
    sCollect.hazards.push(
      {
        id: 10,
        type: HAZARD_TYPE.METEOR,
        x: sCollect.player.x + 30,
        y: sCollect.player.y,
        vx: 0,
        vy: 0,
        radius: 10,
        age: 0,
        grazed: false,
      },
      {
        id: 11,
        type: HAZARD_TYPE.LASER,
        x1: 0,
        y1: sCollect.player.y,
        x2: ARENA_WIDTH,
        y2: sCollect.player.y,
        halfWidth: LASER_HALF_WIDTH,
        state: 'active',
        telegraphRemaining: 0,
        activeRemaining: LASER_BEAM_DURATION,
        grazed: false,
      }
    );
    stepSimulation(sCollect, {}, 0.016, createRng(1));
    assert.equal(sCollect.stats.grazes, 0);
    assert.equal(sCollect.activeEffects.shield, true);
    assert.equal(sCollect.stats.overdriveKills, 1);
    assert.equal(
      sCollect.stats.score,
      Math.round(OVERDRIVE_KILL_POINTS * 2.0)
    );
    assert.equal(
      sCollect.hazards.some((h) => h.id === 11),
      false
    );

    // Shield break clears nearby LASER while preserving far LASER
    const sShieldLaser = startRun(createInitialState());
    sShieldLaser.activeEffects.shield = true;
    sShieldLaser.hazards.push(
      {
        id: 20,
        type: HAZARD_TYPE.METEOR,
        x: sShieldLaser.player.x,
        y: sShieldLaser.player.y,
        vx: 0,
        vy: 0,
        radius: 14,
        age: 0,
        grazed: false,
      },
      {
        id: 21,
        type: HAZARD_TYPE.LASER,
        x1: 0,
        y1: sShieldLaser.player.y - 40,
        x2: ARENA_WIDTH,
        y2: sShieldLaser.player.y - 40,
        halfWidth: LASER_HALF_WIDTH,
        state: 'telegraph',
        telegraphRemaining: 0.5,
        activeRemaining: LASER_BEAM_DURATION,
        grazed: false,
      },
      {
        id: 22,
        type: HAZARD_TYPE.LASER,
        x1: 0,
        y1: sShieldLaser.player.y - (SHIELD_CLEAR_RADIUS + 80),
        x2: ARENA_WIDTH,
        y2: sShieldLaser.player.y - (SHIELD_CLEAR_RADIUS + 80),
        halfWidth: LASER_HALF_WIDTH,
        state: 'telegraph',
        telegraphRemaining: 0.5,
        activeRemaining: LASER_BEAM_DURATION,
        grazed: false,
      }
    );
    stepSimulation(sShieldLaser, {}, 0.016, createRng(1));
    assert.equal(sShieldLaser.activeEffects.shield, false);
    assert.equal(sShieldLaser.hazards.length, 1);
    assert.equal(sShieldLaser.hazards[0].id, 22);
  });
});
