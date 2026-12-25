export const STORAGE_KEY = 'pulse_runner_v1';

function createDefaultData() {
  return {
    highScore: 0,
    bestCombo: 0,
    totalRuns: 0,
    totalOrbs: 0,
    muted: false,
  };
}

function toNonNegativeInt(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  const floored = Math.floor(value);
  return floored === 0 ? 0 : floored;
}

function toNonNegativeNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value === 0 ? 0 : value;
}

function normalizeData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultData();
  }
  return {
    highScore: toNonNegativeInt(raw.highScore),
    bestCombo: toNonNegativeNumber(raw.bestCombo),
    totalRuns: toNonNegativeInt(raw.totalRuns),
    totalOrbs: toNonNegativeInt(raw.totalOrbs),
    muted: Boolean(raw.muted),
  };
}

function resolveStorage(storageArg) {
  if (storageArg !== undefined) {
    if (
      storageArg &&
      typeof storageArg.getItem === 'function' &&
      typeof storageArg.setItem === 'function'
    ) {
      return storageArg;
    }
    return null;
  }
  try {
    const ls = globalThis.localStorage;
    if (
      ls &&
      typeof ls.getItem === 'function' &&
      typeof ls.setItem === 'function'
    ) {
      return ls;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Creates a versioned persistence wrapper around localStorage with in-memory fallback.
 * @param {Storage | null} [storage]
 */
export function createPersistence(storage) {
  const backend = resolveStorage(storage);
  let memoryFallback = createDefaultData();

  function load() {
    if (!backend) {
      return { ...memoryFallback };
    }
    try {
      const rawText = backend.getItem(STORAGE_KEY);
      if (rawText === null || rawText === undefined || rawText === '') {
        try {
          backend.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...memoryFallback }));
        } catch {
          // Ignore quota/security errors; memoryFallback retains the latest state.
        }
        return { ...memoryFallback };
      }
      const parsed = JSON.parse(rawText);
      const normalized = normalizeData(parsed);
      memoryFallback = { ...normalized };
      return { ...normalized };
    } catch {
      return { ...memoryFallback };
    }
  }

  function save(data) {
    const normalized = normalizeData(data);
    memoryFallback = { ...normalized };
    if (backend) {
      try {
        backend.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...normalized }));
      } catch {
        // Ignore quota/security errors; memoryFallback retains the latest state.
      }
    }
    return { ...normalized };
  }

  function recordRun({ score = 0, maxCombo = 0, orbsCollected = 0 } = {}) {
    const current = load();
    const safeScore = toNonNegativeInt(score);
    const safeCombo = toNonNegativeNumber(maxCombo);
    const safeOrbs = toNonNegativeInt(orbsCollected);

    const isNewHighScore = safeScore > current.highScore;
    const next = {
      highScore: isNewHighScore ? safeScore : current.highScore,
      bestCombo: Math.max(current.bestCombo, safeCombo),
      totalRuns: current.totalRuns + 1,
      totalOrbs: current.totalOrbs + safeOrbs,
      muted: current.muted,
    };

    const saved = save(next);
    return {
      data: saved,
      isNewHighScore,
    };
  }

  function setMuted(muted) {
    const current = load();
    return save({
      ...current,
      muted: Boolean(muted),
    });
  }

  return {
    load,
    save,
    recordRun,
    setMuted,
  };
}
