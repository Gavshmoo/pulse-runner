export const ARENA_WIDTH = 390;
export const ARENA_HEIGHT = 844;

export const PHASE = Object.freeze({
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'game_over',
});

export const POWERUP_TYPE = Object.freeze({
  SHIELD: 'shield',
  CHRONO: 'chrono',
  MAGNET: 'magnet',
  OVERDRIVE: 'overdrive',
});

export const HAZARD_TYPE = Object.freeze({
  METEOR: 'meteor',
  SEEKER: 'seeker',
  LASER: 'laser',
});

export const EVENT_TYPE = Object.freeze({
  ORB_COLLECTED: 'orb_collected',
  GRAZE: 'graze',
  POWERUP_COLLECTED: 'powerup_collected',
  SHIELD_BREAK: 'shield_break',
  OVERDRIVE_KILL: 'overdrive_kill',
  LASER_FIRE: 'laser_fire',
  PLAYER_HIT: 'player_hit',
  GAME_OVER: 'game_over',
});

export const PALETTE = Object.freeze({
  VOID_BG: '#070913',
  PLAYER_CYAN: '#22d3ee',
  HAZARD_CRIMSON: '#f43f5e',
  GOLD: '#facc15',
  CHRONO_VIOLET: '#a855f7',
  OVERDRIVE_ORANGE: '#fb923c',
  SHIELD_BLUE: '#38bdf8',
});

export const MAX_DT = 0.05;

export const PLAYER_START_X = 195;
export const PLAYER_START_Y = 660;
export const PLAYER_RADIUS = 13;
export const PLAYER_GRAZE_RADIUS = 38;
export const PLAYER_KEYBOARD_SPEED = 360;

export const ORB_BASE_POINTS = 10;
export const GRAZE_BASE_POINTS = 5;
export const OVERDRIVE_KILL_POINTS = 25;

export const COMBO_MIN = 1.0;
export const COMBO_MAX = 8.0;
export const COMBO_STEP = 0.25;
export const COMBO_DECAY_SECONDS = 3.5;

export const DIFFICULTY_SCALE_SECONDS = 25;
export const SEEKER_UNLOCK_SECONDS = 10;
export const LASER_UNLOCK_SECONDS = 22;

export const METEOR_MIN_RADIUS = 14;
export const METEOR_MAX_RADIUS = 24;
export const METEOR_BASE_SPEED = 190;

export const SEEKER_RADIUS = 13;
export const SEEKER_BASE_SPEED = 230;
export const SEEKER_TRACK_DURATION = 1.2;
export const SEEKER_TRACK_ACCEL = 320;
export const SEEKER_MAX_VX = 150;

export const LASER_TELEGRAPH_DURATION = 0.8;
export const LASER_BEAM_DURATION = 0.45;
export const LASER_HALF_WIDTH = 10;

export const ORB_RADIUS = 10;
export const ORB_BASE_SPEED = 140;
export const ORB_SPAWN_INTERVAL = 0.85;

export const POWERUP_RADIUS = 15;
export const POWERUP_SPEED = 135;
export const POWERUP_SPAWN_MIN = 10.0;
export const POWERUP_SPAWN_MAX = 14.0;

export const SHIELD_INVULN_SECONDS = 1.2;
export const SHIELD_CLEAR_RADIUS = 160;
export const CHRONO_DURATION = 5.0;
export const CHRONO_TIME_SCALE = 0.45;
export const MAGNET_DURATION = 6.0;
export const MAGNET_RADIUS = 220;
export const MAGNET_PULL_SPEED = 420;
export const OVERDRIVE_DURATION = 4.5;
