// shots.js — stages the game for screenshots: given a ?shot= query it puts the
// game into a real, simulated state (title, mid-race, a drift through a
// hairpin, the results table), paints the frame twice, and sets
// window.__shotReady so the capture script knows the frame is settled.
// The staged races are genuinely simulated, not drawn by hand.

import { createRace, stepRace } from './race.js';
import { aiInput } from './ai.js';
import { nearestSample } from './track.js';

const STEP = 1 / 60;

function stepWithAiDriver(race, dt) {
  const input = aiInput(race.player, race.player.brain, race, dt);
  return stepRace(race, dt, input);
}

// Run the race forward until the countdown ends and `seconds` of racing pass.
function fastForward(race, seconds) {
  let guard = 0;
  while (race.phase === 'countdown' && guard++ < 600) stepRace(race, STEP, null);
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    if (race.phase !== 'racing') break;
    stepWithAiDriver(race, STEP);
  }
}

function stageMidRace(game, trackIndex, carIndex, seed, seconds) {
  game.trackIndex = trackIndex;
  game.carIndex = carIndex;
  game.race = createRace(trackIndex, carIndex, seed);
  game.screen = 'race';
  fastForward(game.race, seconds);
}

function stageDrift(game) {
  game.trackIndex = 2;
  game.carIndex = 0;
  const race = createRace(2, 0, 7);
  game.race = race;
  game.screen = 'race';
  // Skip the countdown: the cars are already on the grid, racing.
  race.phase = 'racing';
  race.elapsed = 0;

  // The sharpest sustained corner on the dune circuit is the drift spot:
  // curvature here is measured over a 60 px chord, so it is a real bend,
  // not a resampling jitter.
  const track = race.track;
  let sharpest = 0;
  let sharpestCurve = 0;
  for (let i = 0; i < track.count; i++) {
    if (Math.abs(track.samples[i].curve) > sharpestCurve) {
      sharpestCurve = Math.abs(track.samples[i].curve);
      sharpest = i;
    }
  }
  const corner = track.samples[sharpest];
  const turn = Math.sign(corner.curve) || 1;

  // Put the player just before the corner at a driftable speed, deep on the
  // inside of the turn: the slide carries it across the road and it ends
  // mid-road, still fast, with tyre marks behind it. Two rivals nearby.
  const place = (car, offsetSamples, lateral, speed) => {
    const s = track.samples[(sharpest + offsetSamples + track.count) % track.count];
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    car.x = s.x + nx * lateral;
    car.y = s.y + ny * lateral;
    car.angle = s.angle;
    car.velX = Math.cos(s.angle) * speed;
    car.velY = Math.sin(s.angle) * speed;
    car.speed = speed;
    car.sampleIndex = nearestSample(track, car.x, car.y, null);
    car.progress = car.sampleIndex * (track.length / track.count);
    car.started = true;
    car.lap = 1;
    car.lapStartTime = 0;
    car.progressTotal = car.progress;
  };
  place(race.player, -50, -turn * 40, 250);
  place(race.cars[1], -90, turn * 20, 300);
  place(race.cars[2], -23, turn * 22, 300);

  // Hold the handbrake through the corner: part lock, drifting, tyre marks
  // and smoke trailing behind. Stop while the car is still carrying speed so
  // the shot reads as a drift, not a parking job.
  const driftInput = { throttle: 1, brake: 0, steer: turn * 0.6, drift: true };
  for (let i = 0; i < 30; i++) stepRace(race, STEP, driftInput);
  const settleInput = { throttle: 1, brake: 0, steer: turn * 0.4, drift: false };
  for (let i = 0; i < 6; i++) stepRace(race, STEP, settleInput);
}

function stageResults(game) {
  game.trackIndex = 1;
  game.carIndex = 0;
  const race = createRace(1, 0, 11);
  game.race = race;
  game.screen = 'race';
  // Simulate the whole race with an AI-driven player until it finishes.
  let guard = 0;
  while (race.phase !== 'finished' && guard++ < 60 * 60 * 6) {
    if (race.phase === 'countdown') stepRace(race, STEP, null);
    else stepWithAiDriver(race, STEP);
  }
  game.screen = 'results';
}

export function stageShot(game, query, render) {
  const params = new URLSearchParams(query);
  const shot = params.get('shot') || 'start';
  const seed = Number(params.get('seed') || 1);

  if (shot === 'play') {
    // Mid-race on the harbour circuit, deep into lap 2, field close together.
    stageMidRace(game, 1, 0, seed, 96);
  } else if (shot === 'drift') {
    stageDrift(game);
  } else if (shot === 'end') {
    stageResults(game);
  } else {
    // 'start' and anything else: the title screen.
    game.screen = 'title';
    game.race = null;
  }

  // Paint twice so every canvas layer settles, then signal the capture.
  render();
  render();
  window.__shotReady = true;
}
