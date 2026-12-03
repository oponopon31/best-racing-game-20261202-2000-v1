// ai.js — the rival drivers. Each AI steers toward a lookahead point on the
// centreline, brakes for the corner ahead, drifts through the tight ones, and
// gets a small rubber-band nudge so the field stays close for a whole race:
// a car far behind the player runs a touch faster, one far ahead a touch slower.

import { RUBBER_BAND_GAP, RUBBER_BAND_MAX, angleDifference, clamp } from './config.js';
import { cornerSpeedFactor, sampleAt, trackOffset } from './track.js';

// Per-car AI memory: a racing line offset and a little human wobble.
export function makeAiBrain(random) {
  return {
    lineOffset: (random() - 0.5) * 44, // where on the road this driver sits
    wobble: random() * Math.PI * 2,
    driftCooldown: 0,
  };
}

export function aiInput(car, brain, race, dt) {
  const track = race.track;
  const speed = Math.abs(car.speed);
  const now = race.elapsed;

  // Lookahead grows with speed so the car aims further down the road flat out.
  // Off the road, aim close instead: the first job is getting back on it.
  const offRoad = trackOffset(track, car.x, car.y, car.sampleIndex);
  const lookahead = car.offTrack ? 60 : 90 + speed * 0.55;
  const target = sampleAt(track, car.progress + lookahead);
  // The driver's line: centreline plus their own offset, with a slow wobble.
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const wobble = Math.sin(now * 0.7 + brain.wobble) * 8;
  const tx = target.x + nx * (brain.lineOffset + wobble);
  const ty = target.y + ny * (brain.lineOffset + wobble);

  const desired = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDifference(car.angle, desired) * 2.2, -1, 1);

  // Brake for the corner ahead: the tighter the corner, the slower the target.
  const cornerFactor = cornerSpeedFactor(track, car.progress, 260 + speed * 0.9);
  let targetSpeed = car.spec.topSpeed * 0.94 * cornerFactor;

  // Rubber-banding against the player keeps the race close to the end.
  if (race.player && race.player !== car) {
    const gap = race.player.progressTotal - car.progressTotal;
    const band = clamp(gap / RUBBER_BAND_GAP, -1, 1) * RUBBER_BAND_MAX;
    targetSpeed *= 1 + band;
  }

  // A touch of variety: no two AI cars hold exactly the same pace.
  targetSpeed *= 0.985 + (brain.lineOffset + 22) / 44 * 0.03;

  brain.driftCooldown -= dt;
  const tightCorner = cornerFactor < 0.72;
  // Drift only from the middle of the road: a drift started wide slides the
  // car into the outer wall, where it wedges instead of rotating.
  const drift = tightCorner && speed > 240 && brain.driftCooldown <= 0
    && Math.abs(steer) > 0.4 && !car.offTrack && Math.abs(offRoad.side) < 25;
  if (drift) brain.driftCooldown = 2.5;

  const input = { throttle: 0, brake: 0, steer, drift };
  if (speed < targetSpeed) input.throttle = 1;
  else if (speed > targetSpeed * 1.06) input.brake = 0.9;
  else input.throttle = 0.55;
  return input;
}
