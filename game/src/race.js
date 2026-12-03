// race.js — the race itself: the field of eight cars, the countdown, lap
// counting, positions, the timer, off-track and wall checks, tyre smoke and
// sparks, and the results when the player finishes lap three. It steps the
// physics; render.js draws what it holds.

import { AI_DRIVERS, CARS, COUNTDOWN_STEP, TOTAL_LAPS, TRACKS, seededRandom } from './config.js';
import { buildTrack, gridSlot, nearestSample, trackOffset } from './track.js';
import { aiInput, makeAiBrain } from './ai.js';
import { collideCars, makeCar, stepCar } from './car.js';

export const RACE_PHASES = ['title', 'countdown', 'racing', 'finished'];

export function createRace(trackIndex, carIndex, seed) {
  const random = seededRandom(seed);
  const track = buildTrack(TRACKS[trackIndex]);
  const playerSpec = CARS[carIndex];
  const cars = [];
  const aiPool = [...AI_DRIVERS];
  // The player's chosen car is one of four; the other seven are AI drivers.
  const player = makeCar(playerSpec, 'YOU', true, 0);
  cars.push(player);
  for (let i = 0; i < 7; i++) {
    const driver = aiPool[i];
    // The AI spec carries the car model name; the driver name stays separate.
    cars.push(makeCar({ ...driver, name: driver.car }, driver.name, false, i + 1));
  }
  // Shuffle the grid so the player does not always start on pole.
  const gridOfCar = new Map(); // car index -> grid slot (0 is pole)
  const order = cars.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((carIndex, gridPosition) => gridOfCar.set(carIndex, gridPosition));
  cars.forEach((car, carIndex) => {
    const gridPosition = gridOfCar.get(carIndex);
    const slot = gridSlot(track, gridPosition);
    car.x = slot.x;
    car.y = slot.y;
    car.angle = slot.angle;
    car.slot = gridPosition;
    car.sampleIndex = nearestSample(track, car.x, car.y, null);
    car.progress = track.length - (70 + Math.floor(gridPosition / 2) * 95);
    car.progressTotal = car.progress - track.length; // negative: behind the line
    car.started = false; // becomes true on the first start-line crossing
    car.brain = makeAiBrain(random);
  });

  return {
    track,
    trackIndex,
    carIndex,
    seed,
    cars,
    player,
    phase: 'countdown',
    countdown: 0, // seconds since the lights started
    countdownStep: COUNTDOWN_STEP,
    elapsed: 0,
    paused: false,
    finishedAt: 0,
    results: null, // filled when the player finishes
    // Particles: { x, y, vx, vy, life, maxLife, size, color, kind }
    particles: [],
    countdownBeeped: -1,
  };
}

// Surface under a car: off-track if the centreline is further than the road
// is wide, and a wall push when it is past the outer edge plus a car half.
function surfaceAt(race, car) {
  const track = race.track;
  const off = trackOffset(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = off.index;
  const half = track.halfWidth;
  const offTrack = Math.abs(off.side) > half - 6;
  let wall = null;
  const edge = half + 18;
  if (Math.abs(off.side) > edge) {
    const s = track.samples[off.index];
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const sign = off.side > 0 ? 1 : -1;
    wall = {
      wallX: s.x + nx * sign * edge,
      wallY: s.y + ny * sign * edge,
      wallNX: nx * sign,
      wallNY: ny * sign,
      wallAngle: s.angle, // the road's direction: the wall deflects the car along it
    };
  }
  return { offTrack, wall };
}

function spawnSmoke(race, car, kind) {
  if (race.particles.length > 420) return;
  const back = 0.4;
  const bx = car.x - Math.cos(car.angle) * 20 * back;
  const by = car.y - Math.sin(car.angle) * 20 * back;
  race.particles.push({
    x: bx + (Math.random() - 0.5) * 14,
    y: by + (Math.random() - 0.5) * 14,
    vx: (Math.random() - 0.5) * 30 - car.velX * 0.08,
    vy: (Math.random() - 0.5) * 30 - car.velY * 0.08,
    life: 0.7,
    maxLife: 0.7,
    size: 7 + Math.random() * 7,
    color: kind === 'smoke' ? '200,200,200' : '190,170,130',
    kind,
  });
}

function spawnSparks(race, car) {
  for (let i = 0; i < 3; i++) {
    if (race.particles.length > 420) return;
    race.particles.push({
      x: car.sparkX,
      y: car.sparkY,
      vx: (Math.random() - 0.5) * 260,
      vy: (Math.random() - 0.5) * 260,
      life: 0.3,
      maxLife: 0.3,
      size: 2.5,
      color: '255,190,60',
      kind: 'spark',
    });
  }
}

// Lap counting: a car crosses the line when its sample index wraps from the
// end of the lap to the start while moving forward. The first crossing starts
// lap 1 (the grid sits behind the line); later crossings complete a lap.
function updateLapAndProgress(race, car, dt) {
  const track = race.track;
  const index = car.sampleIndex;
  const prevProgress = car.progress;
  car.progress = index * (track.length / track.count);
  // Detect the wrap: progress jumped backwards by most of a lap.
  if (prevProgress > track.length * 0.75 && car.progress < track.length * 0.25) {
    if (!car.started) {
      car.started = true;
      car.lapStartTime = race.elapsed;
    } else {
      const lapTime = race.elapsed - car.lapStartTime;
      car.lapStartTime = race.elapsed;
      car.lastLapTime = lapTime;
      if (!car.bestLapTime || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
      car.lap += 1;
      if (car.lap > TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = race.elapsed;
        car.totalTime = race.elapsed;
      }
    }
  }
  // Total distance travelled since the race start, for positions: negative
  // while still behind the line, then (lap - 1) laps plus progress.
  car.progressTotal = car.started
    ? (car.lap - 1) * track.length + car.progress
    : car.progress - track.length;
}

function updatePositions(race) {
  const ranked = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progressTotal - a.progressTotal;
  });
  ranked.forEach((car, i) => {
    car.position = i + 1;
  });
}

export function stepRace(race, dt, playerInput) {
  if (race.phase === 'countdown') {
    race.countdown += dt;
    // Hold the field on the grid until the lights go out.
    if (race.countdown >= race.countdownStep * 3) {
      race.phase = 'racing';
      race.elapsed = 0;
      for (const car of race.cars) car.lapStartTime = 0;
    }
    return { go: race.phase === 'racing' };
  }
  if (race.phase !== 'racing' || race.paused) return { go: false };

  race.elapsed += dt;

  for (const car of race.cars) {
    const input = car.isPlayer ? playerInput : aiInput(car, car.brain, race, dt);
    const surface = surfaceAt(race, car);
    stepCar(car, dt, input, surface);
    updateLapAndProgress(race, car, dt);
    if (car.drifting) spawnSmoke(race, car, 'smoke');
    else if (car.offTrack && Math.abs(car.speed) > 120) spawnSmoke(race, car, 'dust');
    if (car.scraping) spawnSparks(race, car);
  }

  // Car-to-car contact, each pair once.
  for (let i = 0; i < race.cars.length; i++) {
    for (let j = i + 1; j < race.cars.length; j++) {
      collideCars(race.cars[i], race.cars[j]);
    }
  }

  updatePositions(race);

  // Particles age and fade.
  for (const p of race.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2 * dt);
    p.vy *= Math.exp(-2 * dt);
  }
  race.particles = race.particles.filter((p) => p.life > 0);

  // The race ends when the player finishes lap three.
  if (race.player.finished && !race.results) {
    race.phase = 'finished';
    race.finishedAt = race.elapsed;
    const ranked = [...race.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progressTotal - a.progressTotal;
    });
    race.results = ranked.map((car, i) => ({
      position: i + 1,
      driver: car.driver,
      name: car.spec.name,
      color: car.spec.color,
      time: car.finished ? car.finishTime : null,
      bestLap: car.bestLapTime || null,
      isPlayer: car.isPlayer,
    }));
  }
  return { go: false };
}

// The countdown light index: 0, 1, 2 red, then 3 (green, GO).
export function countdownLights(race) {
  if (race.phase !== 'countdown') return -1;
  return Math.min(3, Math.floor(race.countdown / race.countdownStep));
}
