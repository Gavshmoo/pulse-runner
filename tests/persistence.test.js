import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPersistence, STORAGE_KEY } from '../src/storage/persistence.js';

function createMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    _map: map,
  };
}

describe('persistence', () => {
  it('returns default data on empty storage', () => {
    const persistence = createPersistence(createMockStorage());
    assert.deepEqual(persistence.load(), {
      highScore: 0,
      bestCombo: 0,
      totalRuns: 0,
      totalOrbs: 0,
      muted: false,
    });
  });

  it('round-trips save and load under STORAGE_KEY', () => {
    const mock = createMockStorage();
    const persistence = createPersistence(mock);
    const saved = persistence.save({
      highScore: 420,
      bestCombo: 4.5,
      totalRuns: 7,
      totalOrbs: 55,
      muted: true,
    });

    assert.deepEqual(saved, {
      highScore: 420,
      bestCombo: 4.5,
      totalRuns: 7,
      totalOrbs: 55,
      muted: true,
    });
    assert.ok(mock._map.has(STORAGE_KEY));
    assert.deepEqual(persistence.load(), saved);
  });

  it('tracks recordRun progression and strict isNewHighScore semantics', () => {
    const persistence = createPersistence(createMockStorage());

    // Zero score on fresh storage -> isNewHighScore: false
    const run0 = persistence.recordRun({ score: 0, maxCombo: 1.0, orbsCollected: 0 });
    assert.equal(run0.isNewHighScore, false);
    assert.equal(run0.data.totalRuns, 1);

    // Positive score -> isNewHighScore: true
    const run1 = persistence.recordRun({ score: 150, maxCombo: 2.5, orbsCollected: 10 });
    assert.equal(run1.isNewHighScore, true);
    assert.deepEqual(run1.data, {
      highScore: 150,
      bestCombo: 2.5,
      totalRuns: 2,
      totalOrbs: 10,
      muted: false,
    });

    // Lower score with higher combo -> isNewHighScore: false, bestCombo updated
    const run2 = persistence.recordRun({ score: 100, maxCombo: 4.25, orbsCollected: 5 });
    assert.equal(run2.isNewHighScore, false);
    assert.deepEqual(run2.data, {
      highScore: 150,
      bestCombo: 4.25,
      totalRuns: 3,
      totalOrbs: 15,
      muted: false,
    });

    // Tie score -> isNewHighScore: false
    const run3 = persistence.recordRun({ score: 150, maxCombo: 2.0, orbsCollected: 3 });
    assert.equal(run3.isNewHighScore, false);
    assert.equal(run3.data.highScore, 150);
    assert.equal(run3.data.totalRuns, 4);
    assert.equal(run3.data.totalOrbs, 18);
  });

  it('setMuted toggles muted without overwriting stats', () => {
    const persistence = createPersistence(createMockStorage());
    persistence.recordRun({ score: 300, maxCombo: 3.0, orbsCollected: 12 });

    const mutedData = persistence.setMuted(true);
    assert.equal(mutedData.muted, true);
    assert.equal(mutedData.highScore, 300);
    assert.equal(mutedData.bestCombo, 3.0);
    assert.equal(mutedData.totalRuns, 1);
    assert.equal(mutedData.totalOrbs, 12);

    const unmutedData = persistence.setMuted(false);
    assert.equal(unmutedData.muted, false);
    assert.equal(unmutedData.highScore, 300);
  });

  it('safely normalizes corrupt JSON and malformed values', () => {
    const corrupt = createPersistence(
      createMockStorage({ [STORAGE_KEY]: '{not valid json' })
    );
    assert.deepEqual(corrupt.load(), {
      highScore: 0,
      bestCombo: 0,
      totalRuns: 0,
      totalOrbs: 0,
      muted: false,
    });

    const malformed = createPersistence(
      createMockStorage({
        [STORAGE_KEY]: JSON.stringify({
          highScore: -50,
          bestCombo: 'bad',
          totalRuns: null,
          totalOrbs: 3.9,
          muted: 1,
        }),
      })
    );
    assert.deepEqual(malformed.load(), {
      highScore: 0,
      bestCombo: 0,
      totalRuns: 0,
      totalOrbs: 3,
      muted: true,
    });

    const arrayStored = createPersistence(
      createMockStorage({ [STORAGE_KEY]: '[1,2,3]' })
    );
    assert.deepEqual(arrayStored.load(), {
      highScore: 0,
      bestCombo: 0,
      totalRuns: 0,
      totalOrbs: 0,
      muted: false,
    });
  });

  it('falls back cleanly when storage is null, omitted, or throws', () => {
    const pNull = createPersistence(null);
    pNull.recordRun({ score: 90, maxCombo: 2.0, orbsCollected: 4 });
    assert.equal(pNull.load().highScore, 90);

    const pOmitted = createPersistence();
    pOmitted.setMuted(true);
    assert.equal(pOmitted.load().muted, true);

    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    const pThrow = createPersistence(throwingStorage);
    const res = pThrow.recordRun({ score: 210, maxCombo: 3.5, orbsCollected: 8 });
    assert.equal(res.isNewHighScore, true);
    assert.equal(pThrow.load().highScore, 210);
  });

  it('normalizes -0 to +0, handles setItem throwing on initial load, and handles globalThis.localStorage getter SecurityError', () => {
    // -0 normalization
    const pNegZero = createPersistence(createMockStorage());
    const saved = pNegZero.save({
      highScore: -0,
      bestCombo: -0,
      totalRuns: -0,
      totalOrbs: -0,
      muted: false,
    });
    assert.ok(Object.is(saved.highScore, 0));
    assert.ok(Object.is(saved.bestCombo, 0));
    assert.ok(Object.is(saved.totalRuns, 0));
    assert.ok(Object.is(saved.totalOrbs, 0));

    const runNegZero = pNegZero.recordRun({
      score: -0,
      maxCombo: -0,
      orbsCollected: -0,
    });
    assert.ok(Object.is(runNegZero.data.highScore, 0));
    assert.ok(Object.is(runNegZero.data.bestCombo, 0));
    assert.ok(Object.is(runNegZero.data.totalOrbs, 0));

    // setItem throwing during initial empty load()
    const emptyThrowSet = {
      getItem() {
        return null;
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    const pEmptySetThrow = createPersistence(emptyThrowSet);
    assert.deepEqual(pEmptySetThrow.load(), {
      highScore: 0,
      bestCombo: 0,
      totalRuns: 0,
      totalOrbs: 0,
      muted: false,
    });

    // globalThis.localStorage getter throwing SecurityError
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    try {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
          const err = new Error('Access denied');
          err.name = 'SecurityError';
          throw err;
        },
      });
      const pSec = createPersistence();
      pSec.recordRun({ score: 50, maxCombo: 1.5, orbsCollected: 2 });
      assert.equal(pSec.load().highScore, 50);
    } finally {
      if (origDesc) {
        Object.defineProperty(globalThis, 'localStorage', origDesc);
      } else {
        delete globalThis.localStorage;
      }
    }
  });
});
