import { EVENT_TYPE } from '../engine/constants.js';

export function createSoundEngine({ muted = false, win = globalThis } = {}) {
  let isAudioMuted = Boolean(muted);
  let ctx = null;
  let audioUnavailable = false;

  function ensureContext() {
    if (audioUnavailable) return null;
    if (ctx) return ctx;
    try {
      const AudioCtor = win && (win.AudioContext || win.webkitAudioContext);
      if (typeof AudioCtor !== 'function') {
        audioUnavailable = true;
        return null;
      }
      ctx = new AudioCtor();
      return ctx;
    } catch {
      audioUnavailable = true;
      ctx = null;
      return null;
    }
  }

  function unlock() {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    try {
      if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
        const res = audioCtx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Ignore audio resume errors in restricted/headless environments
    }
  }

  function setMuted(nextMuted) {
    isAudioMuted = Boolean(nextMuted);
  }

  function isMuted() {
    return isAudioMuted;
  }

  function playTone({
    type = 'sine',
    freqStart = 440,
    freqEnd = 440,
    duration = 0.12,
    gainPeak = 0.12,
    delay = 0,
  }) {
    if (isAudioMuted) return;
    const audioCtx = ensureContext();
    if (!audioCtx || audioCtx.state !== 'running') return;

    try {
      const now = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, freqEnd),
          now + duration
        );
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore synthesis errors
    }
  }

  function playEvent(ev) {
    if (!ev || isAudioMuted) return;
    switch (ev.type) {
      case EVENT_TYPE.ORB_COLLECTED: {
        const comboBoost = Math.min(240, ((ev.combo || 1) - 1) * 30);
        playTone({
          type: 'triangle',
          freqStart: 560 + comboBoost,
          freqEnd: 880 + comboBoost,
          duration: 0.09,
          gainPeak: 0.11,
        });
        break;
      }
      case EVENT_TYPE.GRAZE:
        playTone({
          type: 'sine',
          freqStart: 920,
          freqEnd: 1480,
          duration: 0.08,
          gainPeak: 0.09,
        });
        break;
      case EVENT_TYPE.POWERUP_COLLECTED:
        playTone({
          type: 'triangle',
          freqStart: 440,
          freqEnd: 660,
          duration: 0.11,
          gainPeak: 0.13,
        });
        playTone({
          type: 'triangle',
          freqStart: 660,
          freqEnd: 990,
          duration: 0.16,
          gainPeak: 0.13,
          delay: 0.07,
        });
        break;
      case EVENT_TYPE.SHIELD_BREAK:
        playTone({
          type: 'sawtooth',
          freqStart: 520,
          freqEnd: 130,
          duration: 0.24,
          gainPeak: 0.14,
        });
        break;
      case EVENT_TYPE.OVERDRIVE_KILL:
        playTone({
          type: 'square',
          freqStart: 320,
          freqEnd: 780,
          duration: 0.11,
          gainPeak: 0.1,
        });
        break;
      case EVENT_TYPE.LASER_FIRE:
        playTone({
          type: 'sawtooth',
          freqStart: 860,
          freqEnd: 190,
          duration: 0.16,
          gainPeak: 0.1,
        });
        break;
      case EVENT_TYPE.PLAYER_HIT:
        playTone({
          type: 'sawtooth',
          freqStart: 180,
          freqEnd: 48,
          duration: 0.28,
          gainPeak: 0.16,
        });
        break;
      case EVENT_TYPE.GAME_OVER:
        playTone({
          type: 'triangle',
          freqStart: 380,
          freqEnd: 290,
          duration: 0.16,
          gainPeak: 0.12,
          delay: 0.04,
        });
        playTone({
          type: 'triangle',
          freqStart: 280,
          freqEnd: 160,
          duration: 0.28,
          gainPeak: 0.12,
          delay: 0.18,
        });
        break;
      default:
        break;
    }
  }

  function playEvents(events) {
    if (!Array.isArray(events) || events.length === 0 || isAudioMuted) return;
    for (let i = 0; i < events.length; i++) {
      playEvent(events[i]);
    }
  }

  function playNewHighScore() {
    if (isAudioMuted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      playTone({
        type: 'triangle',
        freqStart: notes[i],
        freqEnd: notes[i] * 1.03,
        duration: 0.14,
        gainPeak: 0.13,
        delay: i * 0.09,
      });
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    playEvents,
    playNewHighScore,
  };
}
