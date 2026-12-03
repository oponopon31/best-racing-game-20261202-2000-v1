// config.js — every tunable number for Apex Circuit in one place: tracks, cars,
// race rules, physics and presentation. Nothing here touches the DOM or canvas.

export const GAME_NAME = 'APEX CIRCUIT';
export const TOTAL_LAPS = 3;
export const CAR_COUNT = 8;

// World units are pixels on the track map. One world pixel is about 0.35 m,
// so a top speed of 460 px/s reads as roughly 240 km/h on the HUD.
export const TRACK_HALF_WIDTH = 56;
export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// Camera zoom: 0.62 shows about 2000 x 1150 world pixels on a 1280 x 720 view,
// enough to read a corner ahead while the track shape stays recognisable.
export const CAMERA_ZOOM = 0.62;

// km/h shown for one px/s of car speed.
export const SPEED_TO_KMH = 0.55;

export const TRACKS = [
  {
    id: 'loopback',
    name: 'Loopback Ring',
    tag: 'Hairpin loop',
    ground: '#3f8f3a',
    groundDark: '#357a31',
    water: null,
    // Closed loop: an oval whose east end folds into a tight hairpin.
    points: [
      [750, 750], [1700, 520], [2900, 560], [3720, 900], [3840, 1450],
      [3260, 2100], [2740, 1540], [2440, 2120], [1700, 2350], [850, 2150],
      [480, 1450],
    ],
  },
  {
    id: 'harbour',
    name: 'Harbour Switchback',
    tag: 'Switchback quays',
    ground: '#c9b078',
    groundDark: '#b39a64',
    water: '#2e6f9e',
    // Closed loop: a zig-zag of switchbacks along the quay, then a fast sweep home.
    points: [
      [650, 2350], [1500, 2450], [1900, 1900], [2500, 2160], [2980, 1360],
      [3620, 1720], [3880, 1020], [3350, 650], [2500, 600], [1950, 1000],
      [1350, 750], [750, 1150], [550, 1750],
    ],
  },
  {
    id: 'dune',
    name: 'Dune Serpent',
    tag: 'Serpentine dunes',
    ground: '#d9c184',
    groundDark: '#c4a86c',
    water: null,
    // Closed loop: a long serpentine, S after S, with a fast kink at the end.
    points: [
      [600, 1500], [1100, 800], [1900, 950], [2260, 1660], [2940, 1820],
      [3340, 1020], [3960, 1440], [3560, 2240], [2800, 2400], [2100, 2000],
      [1500, 2450], [800, 2200],
    ],
  },
];

export const CARS = [
  {
    id: 'falcon',
    name: 'Falcon GT',
    driver: 'YOU',
    color: '#e23b3b',
    dark: '#8f1d1d',
    topSpeed: 440,
    accel: 300,
    grip: 1.0,
    // Silhouette: balanced coupe, medium nose, rear wing.
    nose: 0.62,
    wing: true,
    blurb: 'Balanced',
  },
  {
    id: 'comet',
    name: 'Comet S',
    driver: 'Mara',
    color: '#2f7fe0',
    dark: '#174a8f',
    topSpeed: 478,
    accel: 262,
    grip: 0.86,
    // Silhouette: long nose, narrow body, fastest in a straight line.
    nose: 0.78,
    wing: true,
    blurb: 'Top speed',
  },
  {
    id: 'vortex',
    name: 'Vortex R',
    driver: 'Juno',
    color: '#12a5a0',
    dark: '#0a5e5b',
    topSpeed: 415,
    accel: 292,
    grip: 1.28,
    // Silhouette: short, wide, planted — corners flat, slower on the straight.
    nose: 0.5,
    wing: false,
    blurb: 'Grip',
  },
  {
    id: 'bolt',
    name: 'Bolt X',
    driver: 'Kip',
    color: '#8b5cf6',
    dark: '#4c2a9e',
    topSpeed: 432,
    accel: 352,
    grip: 0.95,
    // Silhouette: stubby nose, big rear wing — launches hardest off the line.
    nose: 0.46,
    wing: true,
    blurb: 'Acceleration',
  },
];

// The seven AI drivers and their cars (the player takes one of the four above).
export const AI_DRIVERS = [
  { name: 'Rhea', car: 'Kestrel', color: '#f2b705', dark: '#8f6d03', topSpeed: 438, accel: 296, grip: 1.0, nose: 0.6, wing: true },
  { name: 'Otto', car: 'Mamba', color: '#ff7a1a', dark: '#8f430a', topSpeed: 452, accel: 282, grip: 0.94, nose: 0.66, wing: true },
  { name: 'Sable', car: 'Vesper', color: '#22252b', dark: '#000000', topSpeed: 446, accel: 290, grip: 0.98, nose: 0.58, wing: false },
  { name: 'Pip', car: 'Lynx', color: '#e84a9b', dark: '#8f2059', topSpeed: 430, accel: 312, grip: 1.02, nose: 0.55, wing: true },
  { name: 'Noor', car: 'Dart', color: '#7ed957', dark: '#3d7a1e', topSpeed: 442, accel: 288, grip: 1.04, nose: 0.6, wing: false },
  { name: 'Ivo', car: 'Orca', color: '#e8e8e8', dark: '#8a8a8a', topSpeed: 436, accel: 300, grip: 0.96, nose: 0.64, wing: true },
  { name: 'Zed', car: 'Heron', color: '#5a3a1a', dark: '#2c1c0c', topSpeed: 448, accel: 284, grip: 0.92, nose: 0.7, wing: true },
];

// Countdown light timing, in seconds per light.
export const COUNTDOWN_STEP = 0.9;

// Rubber-banding: an AI car this far behind the player gets this much extra
// target speed, and one this far ahead loses this much. Keeps the field close.
export const RUBBER_BAND_GAP = 700;
export const RUBBER_BAND_MAX = 0.07;

// Off-track: the speed cap and extra drag while on grass, sand or gravel.
export const OFFTRACK_SPEED_CAP = 0.52;
export const OFFTRACK_DRAG = 1.6;

// Small deterministic PRNG (mulberry32) so staged screenshots are repeatable.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Shortest signed angle from `from` to `to`, in (-PI, PI].
export function angleDifference(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function positionSuffix(position) {
  if (position === 1) return '1st';
  if (position === 2) return '2nd';
  if (position === 3) return '3rd';
  return `${position}th`;
}
