// car.js — one race car's state and arcade driving model: throttle, brake and
// reverse, speed-sensitive steering, a drift mode that lets the tail step out,
// off-track slowdown, wall scrapes with sparks, and car-to-car nudges.
// Pure physics: it knows nothing about the canvas or the keyboard.

import { CAR_LENGTH, CAR_WIDTH, OFFTRACK_DRAG, OFFTRACK_SPEED_CAP, angleDifference, clamp, lerp } from './config.js';

export function makeCar(spec, driver, isPlayer, slot) {
  return {
    spec,
    driver,
    isPlayer,
    slot,
    x: 0,
    y: 0,
    angle: 0,
    // Velocity is kept as a vector so a drift can carry lateral speed.
    velX: 0,
    velY: 0,
    speed: 0, // forward speed along the car's nose, px/s
    steer: 0, // smoothed steering input, -1..1
    drifting: false,
    offTrack: false,
    scraping: false,
    sparkX: 0,
    sparkY: 0,
    // Race progress, updated by race.js.
    sampleIndex: 0,
    progress: 0, // distance along the lap, px
    lap: 1,
    lapStartTime: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    totalTime: 0,
    finished: false,
    finishTime: 0,
    position: slot + 1,
    // Drift / skid marks: [x1, y1, x2, y2, alpha] segments, newest last.
    marks: [],
    // AI steering target, filled by ai.js.
    aiTargetSpeed: 0,
  };
}

// One physics step. `input` is { throttle, brake, steer, drift } in -1..1 / booleans.
// `surface` is { offTrack, wall } from the track lookup race.js did this step.
export function stepCar(car, dt, input, surface) {
  const spec = car.spec;
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const rightX = -forwardY;
  const rightY = forwardX;

  // Split velocity into forward and lateral parts.
  let vForward = car.velX * forwardX + car.velY * forwardY;
  let vLateral = car.velX * rightX + car.velY * rightY;

  // Steering smooths toward the input so the car does not snap.
  car.steer = lerp(car.steer, clamp(input.steer, -1, 1), 1 - Math.exp(-10 * dt));

  // Throttle and brake.
  if (input.throttle > 0) vForward += spec.accel * input.throttle * dt;
  if (input.brake > 0) {
    if (vForward > 20) vForward -= 520 * input.brake * dt;
    else vForward -= 190 * input.brake * dt; // reverse, capped below
  }

  // Drag and rolling resistance; grass, sand and gravel drag much harder.
  const drag = 0.22 + (surface.offTrack ? OFFTRACK_DRAG : 0);
  vForward -= vForward * drag * dt;

  // Top speed, and the off-track cap that makes a shortcut cost time.
  const cap = spec.topSpeed * (surface.offTrack ? OFFTRACK_SPEED_CAP : 1);
  vForward = clamp(vForward, -95, cap);

  // Steering: turn rate grows with forward speed, then falls off at the top
  // end so the car stays stable flat out. Drift sharpens the turn.
  const speedFactor = clamp(Math.abs(vForward) / 130, 0, 1);
  const turnRate = car.steer * 2.9 * speedFactor * (input.drift ? 1.45 : 1);
  car.angle += turnRate * dt * (vForward >= 0 ? 1 : -1);

  // Grip: the lateral velocity decays toward zero. Drifting cuts the grip so
  // the tail steps out and the car slides — fast through a corner, if held —
  // but keeps enough of it that the car follows its nose instead of spinning
  // wide off the road: in a steady drift the slip angle settles near the
  // turn rate over the grip rate, about twenty-five degrees.
  car.drifting = input.drift && Math.abs(vForward) > 150 && Math.abs(car.steer) > 0.25;
  const gripRate = car.drifting ? 6.0 * spec.grip : 8.5 * spec.grip;
  vLateral *= Math.exp(-gripRate * dt);
  // A drift also scrubs a little forward speed: the price of sliding.
  if (car.drifting) vForward *= Math.exp(-0.25 * dt);

  // Rebuild the velocity vector from the (possibly rotated) forward axis.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  car.velX = fx * vForward + rx * vLateral;
  car.velY = fy * vForward + ry * vLateral;
  // The speed is the car's true speed, forward or sliding: a drift that
  // carries the car sideways is still fast, and the HUD and the AI read it.
  car.speed = Math.hypot(car.velX, car.velY) * (vForward >= 0 ? 1 : -1);
  car.offTrack = surface.offTrack;

  const prevX = car.x;
  const prevY = car.y;
  car.x += car.velX * dt;
  car.y += car.velY * dt;

  // Wall scrape: past the outer edge the wall pushes the car back in and kills
  // the outward speed. The hard speed loss applies once per impact (the
  // frame the car first touches); while sliding along the wall it only
  // scrubs a little, so a scrape costs time without gluing the car to the wall.
  const wasScraping = car.scraping;
  car.scraping = false;
  if (surface.wall) {
    const nx = surface.wall.wallX;
    const ny = surface.wall.wallY;
    car.x = nx;
    car.y = ny;
    const outward = car.velX * surface.wall.wallNX + car.velY * surface.wall.wallNY;
    if (outward > 0) {
      car.velX -= surface.wall.wallNX * outward * 1.4;
      car.velY -= surface.wall.wallNY * outward * 1.4;
      if (!wasScraping && outward > 60) {
        // A real impact: lose momentum as well as the outward speed.
        car.velX *= 0.8;
        car.velY *= 0.8;
        car.speed *= 0.72;
      }
    }
    car.scraping = true;
    car.sparkX = nx + surface.wall.wallNX * 14;
    car.sparkY = ny + surface.wall.wallNY * 14;
    // Deflect the nose along the wall so a scrape slides instead of wedging
    // the car nose-first into the barrier.
    const deflect = angleDifference(car.angle, surface.wall.wallAngle);
    car.angle += deflect * 0.2;
  }

  // Leave tyre marks while drifting or hard braking at speed.
  const sliding = car.drifting || (input.brake > 0 && Math.abs(vForward) > 220);
  if (sliding && Math.hypot(car.x - prevX, car.y - prevY) > 2) {
    const rearX = car.x - fx * CAR_LENGTH * 0.38;
    const rearY = car.y - fy * CAR_LENGTH * 0.38;
    for (const side of [-1, 1]) {
      const wx = rearX + rx * side * (CAR_WIDTH * 0.32);
      const wy = rearY + ry * side * (CAR_WIDTH * 0.32);
      car.marks.push([wx, wy, wx + (car.x - prevX), wy + (car.y - prevY), 0.55]);
    }
    if (car.marks.length > 320) car.marks.splice(0, car.marks.length - 320);
  }
  for (const mark of car.marks) mark[4] *= Math.exp(-0.12 * dt);
}

// Push two overlapping cars apart and trade a little speed, so the field can
// lean on each other without passing through. Returns nothing.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR_LENGTH * 0.62;
  if (!Number.isFinite(dist) || dist >= min || dist === 0) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (min - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // The slower car takes a little of the faster one's speed along the push.
  const rel = (b.velX - a.velX) * nx + (b.velY - a.velY) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.35;
    a.velX -= nx * impulse;
    a.velY -= ny * impulse;
    b.velX += nx * impulse;
    b.velY += ny * impulse;
  }
}

// Speed shown on the HUD, in km/h.
export function speedKmh(car, kmhPerPx) {
  return Math.abs(car.speed) * kmhPerPx;
}
