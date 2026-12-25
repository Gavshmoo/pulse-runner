import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  EVENT_TYPE,
  HAZARD_TYPE,
  PALETTE,
  PHASE,
  POWERUP_TYPE,
} from '../engine/constants.js';

const MAX_CANVAS_PIXELS = 16_000_000;
const MAX_PARTICLES = 160;
const MAX_TRAIL = 12;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function getPowerUpColor(type) {
  switch (type) {
    case POWERUP_TYPE.SHIELD:
      return PALETTE.SHIELD_BLUE;
    case POWERUP_TYPE.CHRONO:
      return PALETTE.CHRONO_VIOLET;
    case POWERUP_TYPE.MAGNET:
      return PALETTE.GOLD;
    case POWERUP_TYPE.OVERDRIVE:
      return PALETTE.OVERDRIVE_ORANGE;
    default:
      return PALETTE.PLAYER_CYAN;
  }
}

function getPowerUpLetter(type) {
  switch (type) {
    case POWERUP_TYPE.SHIELD:
      return 'S';
    case POWERUP_TYPE.CHRONO:
      return 'C';
    case POWERUP_TYPE.MAGNET:
      return 'M';
    case POWERUP_TYPE.OVERDRIVE:
      return 'O';
    default:
      return '?';
  }
}

export function createCanvasRenderer(canvas, win = globalThis) {
  const ctx = canvas && typeof canvas.getContext === 'function'
    ? canvas.getContext('2d', { alpha: false })
    : null;

  let cssWidth = ARENA_WIDTH;
  let cssHeight = ARENA_HEIGHT;
  let effectiveDpr = 1;
  let logicalScale = 1;
  let offsetX = 0;
  let offsetY = 0;

  let reducedMotion = false;
  let motionQuery = null;
  if (win && typeof win.matchMedia === 'function') {
    try {
      motionQuery = win.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotion = Boolean(motionQuery && motionQuery.matches);
      const onChange = (e) => {
        reducedMotion = Boolean(e.matches);
      };
      if (motionQuery && typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', onChange);
      } else if (motionQuery && typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(onChange);
      }
    } catch {
      reducedMotion = false;
    }
  }

  // Deterministic parallax starfield
  const stars = [];
  for (let i = 0; i < 64; i++) {
    const seed1 = ((i * 73 + 19) % 101) / 101;
    const seed2 = ((i * 137 + 43) % 103) / 103;
    const layer = i % 3;
    stars.push({
      x: seed1 * ARENA_WIDTH,
      y: seed2 * ARENA_HEIGHT,
      r: layer === 2 ? 1.8 : layer === 1 ? 1.2 : 0.8,
      speed: layer === 2 ? 68 : layer === 1 ? 38 : 18,
      alpha: layer === 2 ? 0.75 : layer === 1 ? 0.45 : 0.28,
    });
  }

  let gridScroll = 0;
  let animTime = 0;
  let shakeTime = 0;
  let shakeDuration = 0;
  let shakeIntensity = 0;

  const particles = [];
  const shockwaves = [];
  const trail = [];

  function spawnParticles(x, y, color, count, speedMax = 180) {
    if (reducedMotion) return;
    for (let i = 0; i < count; i++) {
      if (particles.length >= MAX_PARTICLES) {
        particles.shift();
      }
      const angle = (Math.PI * 2 * i) / count + (i % 3) * 0.25;
      const speed = speedMax * (0.35 + ((i * 37) % 100) / 140);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.42,
        maxLife: 0.42,
        r: 2.2 + (i % 3) * 0.9,
        color,
      });
    }
  }

  function triggerShake(intensity, duration) {
    if (reducedMotion) return;
    if (intensity >= shakeIntensity || shakeTime <= 0) {
      shakeIntensity = intensity;
      shakeDuration = duration;
      shakeTime = duration;
    }
  }

  function resize(width, height, dpr = 1) {
    cssWidth = Math.max(1, Number.isFinite(width) ? width : ARENA_WIDTH);
    cssHeight = Math.max(1, Number.isFinite(height) ? height : ARENA_HEIGHT);

    const rawDpr = Math.max(1, Number.isFinite(dpr) ? dpr : 1);
    let targetDpr = Math.min(rawDpr, 2);

    const area = cssWidth * cssHeight;
    if (area * targetDpr * targetDpr > MAX_CANVAS_PIXELS) {
      targetDpr = Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / area));
    }
    effectiveDpr = targetDpr;

    if (canvas) {
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      canvas.width = Math.max(1, Math.floor(cssWidth * effectiveDpr));
      canvas.height = Math.max(1, Math.floor(cssHeight * effectiveDpr));
    }

    logicalScale = Math.min(cssWidth / ARENA_WIDTH, cssHeight / ARENA_HEIGHT);
    offsetX = (cssWidth - ARENA_WIDTH * logicalScale) * 0.5;
    offsetY = (cssHeight - ARENA_HEIGHT * logicalScale) * 0.5;
  }

  function getLogicalScale() {
    return logicalScale > 0 ? logicalScale : 1;
  }

  function processEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case EVENT_TYPE.ORB_COLLECTED:
          spawnParticles(ev.x, ev.y, PALETTE.GOLD, 8, 130);
          break;
        case EVENT_TYPE.GRAZE:
          spawnParticles(ev.x, ev.y, PALETTE.PLAYER_CYAN, 6, 150);
          break;
        case EVENT_TYPE.POWERUP_COLLECTED:
          spawnParticles(ev.x, ev.y, getPowerUpColor(ev.powerUpType), 14, 210);
          break;
        case EVENT_TYPE.SHIELD_BREAK:
          spawnParticles(ev.x, ev.y, PALETTE.SHIELD_BLUE, 20, 260);
          if (!reducedMotion) {
            shockwaves.push({
              x: ev.x,
              y: ev.y,
              r: 14,
              maxR: 160,
              life: 0.38,
              maxLife: 0.38,
              color: PALETTE.SHIELD_BLUE,
            });
          }
          triggerShake(9, 0.24);
          break;
        case EVENT_TYPE.OVERDRIVE_KILL:
          spawnParticles(ev.x, ev.y, PALETTE.OVERDRIVE_ORANGE, 14, 240);
          triggerShake(5, 0.14);
          break;
        case EVENT_TYPE.LASER_FIRE:
          triggerShake(4, 0.12);
          break;
        case EVENT_TYPE.PLAYER_HIT:
          spawnParticles(ev.x, ev.y, PALETTE.HAZARD_CRIMSON, 26, 300);
          triggerShake(12, 0.34);
          break;
        default:
          break;
      }
    }
  }

  function updateVisuals(state, dt) {
    if (state && state.phase === PHASE.PAUSED) {
      return;
    }
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    const isPlaying = state && state.phase === PHASE.PLAYING;
    const chronoScale =
      state && state.activeEffects && state.activeEffects.chronoRemaining > 0
        ? 0.45
        : 1;

    if (isPlaying) {
      animTime += safeDt;
      if (!reducedMotion) {
        gridScroll = (gridScroll + safeDt * 90 * chronoScale) % 44;
        for (let i = 0; i < stars.length; i++) {
          stars[i].y += stars[i].speed * safeDt * chronoScale;
          if (stars[i].y > ARENA_HEIGHT + 4) {
            stars[i].y = -4;
          }
        }
      }

      if (state.player) {
        trail.push({ x: state.player.x, y: state.player.y });
        if (trail.length > MAX_TRAIL) {
          trail.shift();
        }
      }
    } else if (state && (state.phase === PHASE.TITLE || state.phase === PHASE.GAME_OVER)) {
      trail.length = 0;
      if (state.phase === PHASE.TITLE && !reducedMotion) {
        animTime += safeDt * 0.5;
        gridScroll = (gridScroll + safeDt * 30) % 44;
      }
    }

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - safeDt);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= safeDt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= safeDt;
      if (sw.life <= 0) {
        shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.r = 14 + (sw.maxR - 14) * progress;
    }
  }

  function render(state, dt = 0.016) {
    if (!ctx) return;

    if (state && Array.isArray(state.frameEvents)) {
      processEvents(state.frameEvents);
    }
    updateVisuals(state, dt);

    ctx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0);
    ctx.fillStyle = PALETTE.VOID_BG;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    let shakeX = 0;
    let shakeY = 0;
    if (!reducedMotion && shakeTime > 0 && shakeDuration > 0) {
      const mag = shakeIntensity * (shakeTime / shakeDuration);
      shakeX = Math.sin(animTime * 95) * mag;
      shakeY = Math.cos(animTime * 113) * mag;
    }

    ctx.save();
    ctx.translate(offsetX + shakeX, offsetY + shakeY);
    ctx.scale(logicalScale, logicalScale);

    // Clip to logical arena
    ctx.beginPath();
    ctx.rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.clip();

    // Arena background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    bgGrad.addColorStop(0, '#090e20');
    bgGrad.addColorStop(0.55, '#070913');
    bgGrad.addColorStop(1, '#0c1228');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Synthwave grid
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.07)';
    ctx.lineWidth = 1;
    const cellSize = 44;
    ctx.beginPath();
    for (let x = 0; x <= ARENA_WIDTH; x += cellSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_HEIGHT);
    }
    for (let y = gridScroll - cellSize; y <= ARENA_HEIGHT; y += cellSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_WIDTH, y);
    }
    ctx.stroke();

    // Stars
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state) {
      const effects = state.activeEffects || {};

      // Chrono atmospheric tint
      if (effects.chronoRemaining > 0) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.1)';
        ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      }

      // Orbs
      for (let i = 0; i < state.orbs.length; i++) {
        const orb = state.orbs[i];
        ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.radius * 1.75, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = PALETTE.GOLD;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(orb.x - 2, orb.y - 2, orb.radius * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Power-ups
      for (let i = 0; i < state.powerUps.length; i++) {
        const pu = state.powerUps[i];
        const color = getPowerUpColor(pu.type);
        ctx.save();
        ctx.translate(pu.x, pu.y);

        ctx.fillStyle = color;
        ctx.globalAlpha = 0.24;
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius * 1.55, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = '#0b1024';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(getPowerUpLetter(pu.type), 0, 1);
        ctx.restore();
      }

      // Hazards
      for (let i = 0; i < state.hazards.length; i++) {
        const h = state.hazards[i];
        if (h.type === HAZARD_TYPE.LASER) {
          if (h.state === 'telegraph') {
            ctx.save();
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 8]);
            ctx.beginPath();
            ctx.moveTo(h.x1, h.y1);
            ctx.lineTo(h.x2, h.y2);
            ctx.stroke();
            ctx.restore();
          } else {
            ctx.save();
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
            ctx.lineWidth = h.halfWidth * 3.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(h.x1, h.y1);
            ctx.lineTo(h.x2, h.y2);
            ctx.stroke();

            ctx.strokeStyle = PALETTE.HAZARD_CRIMSON;
            ctx.lineWidth = h.halfWidth * 2;
            ctx.beginPath();
            ctx.moveTo(h.x1, h.y1);
            ctx.lineTo(h.x2, h.y2);
            ctx.stroke();

            ctx.strokeStyle = '#ffe4e6';
            ctx.lineWidth = Math.max(2, h.halfWidth * 0.55);
            ctx.beginPath();
            ctx.moveTo(h.x1, h.y1);
            ctx.lineTo(h.x2, h.y2);
            ctx.stroke();
            ctx.restore();
          }
        } else if (h.type === HAZARD_TYPE.SEEKER) {
          const angle = Math.atan2(h.vy || 1, h.vx || 0);
          ctx.save();
          ctx.translate(h.x, h.y);
          ctx.rotate(angle - Math.PI / 2);

          ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * 1.45, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = PALETTE.HAZARD_CRIMSON;
          ctx.strokeStyle = '#fda4af';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, h.radius * 1.25);
          ctx.lineTo(-h.radius * 0.85, -h.radius * 0.9);
          ctx.lineTo(0, -h.radius * 0.45);
          ctx.lineTo(h.radius * 0.85, -h.radius * 0.9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          // Meteor
          ctx.save();
          ctx.translate(h.x, h.y);
          ctx.rotate((h.age || 0) * 1.8);

          ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * 1.35, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#3b0a1a';
          ctx.strokeStyle = PALETTE.HAZARD_CRIMSON;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          const sides = 7;
          for (let s = 0; s < sides; s++) {
            const a = (Math.PI * 2 * s) / sides;
            const r = h.radius * (s % 2 === 0 ? 1.0 : 0.82);
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Shockwaves
      for (let i = 0; i < shockwaves.length; i++) {
        const sw = shockwaves[i];
        ctx.save();
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = clamp(sw.life / sw.maxLife, 0, 1);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Player ship & active effect rings
      if (state.player && state.phase !== PHASE.GAME_OVER) {
        const p = state.player;

        // Motion trail
        if (!reducedMotion && trail.length > 1) {
          for (let i = 0; i < trail.length - 1; i++) {
            const t = trail[i];
            const ratio = (i + 1) / trail.length;
            ctx.fillStyle =
              effects.overdriveRemaining > 0
                ? `rgba(251, 146, 60, ${ratio * 0.35})`
                : `rgba(34, 211, 238, ${ratio * 0.32})`;
            ctx.beginPath();
            ctx.arc(t.x, t.y, p.radius * ratio * 0.65, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Magnet aura
        if (effects.magnetRemaining > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 44, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Shield ring
        if (effects.shield) {
          ctx.save();
          ctx.strokeStyle = PALETTE.SHIELD_BLUE;
          ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius + 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Overdrive aura
        if (effects.overdriveRemaining > 0) {
          ctx.save();
          ctx.strokeStyle = PALETTE.OVERDRIVE_ORANGE;
          ctx.fillStyle = 'rgba(251, 146, 60, 0.18)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius + 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        const flickerSkip =
          !reducedMotion &&
          effects.invulnRemaining > 0 &&
          Math.floor(animTime * 20) % 2 === 0;

        if (!flickerSkip) {
          const bank = clamp((p.vx || 0) / 450, -0.35, 0.35);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(bank);

          // Thruster
          ctx.fillStyle =
            effects.overdriveRemaining > 0
              ? PALETTE.OVERDRIVE_ORANGE
              : PALETTE.GOLD;
          ctx.beginPath();
          ctx.moveTo(-5, 11);
          ctx.lineTo(5, 11);
          ctx.lineTo(0, 21 + (reducedMotion ? 0 : Math.sin(animTime * 40) * 3));
          ctx.closePath();
          ctx.fill();

          // Ship hull
          ctx.fillStyle =
            effects.overdriveRemaining > 0
              ? PALETTE.OVERDRIVE_ORANGE
              : PALETTE.PLAYER_CYAN;
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -17);
          ctx.lineTo(13, 13);
          ctx.lineTo(0, 7);
          ctx.lineTo(-13, 13);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Core
          ctx.fillStyle = PALETTE.GOLD;
          ctx.beginPath();
          ctx.arc(0, -1, 3.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }
      }

      // Particles
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        ctx.save();
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Subtle arena border for desktop letterbox clarity
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, ARENA_WIDTH - 1.5, ARENA_HEIGHT - 1.5);

    ctx.restore();
  }

  return {
    resize,
    render,
    getLogicalScale,
  };
}
