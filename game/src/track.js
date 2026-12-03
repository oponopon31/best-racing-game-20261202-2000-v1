// track.js — turns a track's control points into a drivable circuit: a closed
// Catmull-Rom spline resampled by arc length, with a tangent and curvature at
// every sample, a start/finish line, grid slots, and a fast nearest-sample
// lookup cars use for lap counting, off-track checks and AI steering.
// Pure functions and plain data only — no DOM, so it also runs under Node.

import { TRACK_HALF_WIDTH, clamp } from './config.js';

const SAMPLE_STEP = 6; // world pixels between centreline samples
const LOOKUP_WINDOW = 48; // samples searched either side of the last known one

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense raw spline points, before arc-length resampling.
function denseSpline(points, stepsPerSegment) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s++) {
      out.push(catmullRom(p0, p1, p2, p3, s / stepsPerSegment));
    }
  }
  return out;
}

export function buildTrack(definition) {
  const dense = denseSpline(definition.points, 24);
  // Arc-length resample so every sample is SAMPLE_STEP apart.
  const samples = [];
  let carried = 0;
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    let seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = carried / Math.max(seg, 0.0001);
    while (t <= 1 && seg > 0) {
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      samples.push({ x, y, angle: 0, curve: 0 });
      carried += SAMPLE_STEP;
      t = carried / seg;
    }
    carried -= seg;
    if (carried < 0) carried = 0;
  }
  const count = samples.length;
  const length = count * SAMPLE_STEP;

  // Tangent angle and signed curvature at every sample. Curvature is the
  // tangent's turn over a 60 px chord (five samples either side), so a
  // single resampling jitter never reads as a corner: it measures the
  // sustained bend the cars actually drive through.
  const CURVE_SPAN = 5;
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    const s = samples[i];
    s.angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const before = samples[(i - CURVE_SPAN + count) % count];
    const after = samples[(i + CURVE_SPAN) % count];
    const a1 = Math.atan2(s.y - before.y, s.x - before.x);
    const a2 = Math.atan2(after.y - s.y, after.x - s.x);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    s.curve = d / (CURVE_SPAN * 2 * SAMPLE_STEP); // radians per pixel
  }

  // Bounds, for the minimap and the pre-rendered track layer.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }

  return {
    ...definition,
    samples,
    count,
    length,
    halfWidth: TRACK_HALF_WIDTH,
    bounds: { minX, minY, maxX, maxY },
  };
}

export function sampleAt(track, distance) {
  const d = ((distance % track.length) + track.length) % track.length;
  return track.samples[Math.floor(d / SAMPLE_STEP) % track.count];
}

export function sampleIndexAt(track, distance) {
  const d = ((distance % track.length) + track.length) % track.length;
  return Math.floor(d / SAMPLE_STEP) % track.count;
}

// Nearest centreline sample to (x, y), searching a window around `hintIndex`
// (the car's last known sample) and falling back to a full scan on a cold start.
export function nearestSample(track, x, y, hintIndex) {
  const count = track.count;
  if (hintIndex === undefined || hintIndex === null) {
    return nearestSampleFull(track, x, y);
  }
  let best = hintIndex;
  let bestD = Infinity;
  for (let k = -LOOKUP_WINDOW; k <= LOOKUP_WINDOW; k++) {
    const i = (hintIndex + k + count) % count;
    const s = track.samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the window's best is still far away, the car teleported: full scan.
  if (bestD > 400 * 400) return nearestSampleFull(track, x, y);
  return best;
}

function nearestSampleFull(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.count; i++) {
    const s = track.samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// Distance from (x, y) to the centreline, signed: positive to the left of the
// direction of travel. Also returns the sample index used.
export function trackOffset(track, x, y, hintIndex) {
  const index = nearestSample(track, x, y, hintIndex);
  const s = track.samples[index];
  const dx = x - s.x;
  const dy = y - s.y;
  const along = dx * Math.cos(s.angle) + dy * Math.sin(s.angle);
  const side = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle);
  return { index, distance: Math.hypot(dx, dy), side, along };
}

// Grid slot for car `slot` (0 is pole): two abreast, behind the start line.
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = 70 + row * 95;
  const distance = track.length - back;
  const s = sampleAt(track, distance);
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return {
    x: s.x + nx * side * 26,
    y: s.y + ny * side * 26,
    angle: s.angle,
  };
}

// The sharpest corner within `ahead` pixels of `distance`, as a target speed
// factor: 1 on a straight, down to ~0.45 in a hairpin. AI brakes for this.
export function cornerSpeedFactor(track, distance, ahead) {
  let worst = 0;
  const steps = Math.ceil(ahead / SAMPLE_STEP);
  const start = sampleIndexAt(track, distance);
  for (let k = 0; k < steps; k++) {
    const c = Math.abs(track.samples[(start + k) % track.count].curve);
    if (c > worst) worst = c;
  }
  // A hairpin curves about 1/140 px; a gentle bend about 1/900 px.
  const tightness = clamp((worst - 0.0011) / (0.0072 - 0.0011), 0, 1);
  return 1 - 0.55 * tightness;
}

// Check a track for self-intersection: the smallest distance between two
// centreline samples far apart along the lap. Must stay above twice the
// track width or the road would cross itself. Used by the dev check script.
export function checkTrackClearance(track) {
  const minGap = track.halfWidth * 2 + 40;
  let worst = Infinity;
  let worstPair = null;
  const step = 4;
  for (let i = 0; i < track.count; i += step) {
    for (let j = i + 60; j < track.count; j += step) {
      if (track.count - (j - i) < 60) continue; // close neighbours across the wrap
      const a = track.samples[i];
      const b = track.samples[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < worst) {
        worst = d;
        worstPair = [i, j];
      }
    }
  }
  return { minDistance: worst, minGap, clear: worst > minGap, worstPair };
}
