// main.js — boots Apex Circuit: canvas sizing, the fixed-step game loop, the
// screen state machine (title, how-to, countdown, race, results), keyboard
// shortcuts, mouse clicks on the menu buttons, and the debug hooks the
// play-test reads (window.__apex) and the screenshot stager sets
// (window.__shotReady via shots.js).

import { CARS, TOTAL_LAPS } from './config.js';
import { createRace, stepRace, countdownLights } from './race.js';
import { renderFrame } from './render.js';
import { attachInput, clearStalePresses, consumeKey, drivingInput, keyDown, makeInput } from './input.js';
import { beep, countdownBeeps, finishFanfare, makeAudio, setMuted, startAudio, updateAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const game = {
  width: 1280,
  height: 720,
  screen: 'title', // title | howto | race | results
  trackIndex: 0,
  carIndex: 0,
  race: null,
  muted: false,
  ui: { buttons: [], mouseX: 0, mouseY: 0 },
};

const input = makeInput();
const audio = makeAudio();
let lastLights = -1;
let raceSeed = 20261203;

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.width = w;
  game.height = h;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

attachInput(input, canvas, () => startAudio(audio));

function startRace() {
  raceSeed = (raceSeed * 1103515245 + 12345) % 2147483647;
  game.race = createRace(game.trackIndex, game.carIndex, raceSeed);
  game.screen = 'race';
  lastLights = -1;
  countdownBeeps(audio, game.race.countdownStep);
}

function backToTitle() {
  game.race = null;
  game.screen = 'title';
}

function handleClicks() {
  if (input.clicks.length === 0) return;
  const buttons = game.ui.buttons;
  for (const click of input.clicks) {
    game.ui.mouseX = click.x;
    game.ui.mouseY = click.y;
    for (const b of buttons) {
      if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
        activateButton(b.id);
        break;
      }
    }
  }
  input.clicks = [];
}

function activateButton(id) {
  if (id.startsWith('track:')) {
    game.trackIndex = Number(id.slice(6));
    return;
  }
  if (id.startsWith('car:')) {
    game.carIndex = Number(id.slice(4));
    return;
  }
  if (id === 'start' || id === 'again') startRace();
  else if (id === 'howto') game.screen = 'howto';
  else if (id === 'back') game.screen = 'title';
  else if (id === 'change') backToTitle();
  else if (id === 'title') backToTitle();
}

function handleKeys() {
  // Mute works on every screen.
  if (consumeKey(input, 'm') || consumeKey(input, 'M')) {
    game.muted = !game.muted;
    setMuted(audio, game.muted);
  }

  if (game.screen === 'title') {
    if (consumeKey(input, 'Enter')) startRace();
    else if (consumeKey(input, 'h') || consumeKey(input, 'H')) game.screen = 'howto';
    else if (consumeKey(input, '1')) game.trackIndex = 0;
    else if (consumeKey(input, '2')) game.trackIndex = 1;
    else if (consumeKey(input, '3')) game.trackIndex = 2;
    else if (consumeKey(input, 'ArrowLeft')) game.carIndex = (game.carIndex + CARS.length - 1) % CARS.length;
    else if (consumeKey(input, 'ArrowRight')) game.carIndex = (game.carIndex + 1) % CARS.length;
    return;
  }
  if (game.screen === 'howto') {
    if (consumeKey(input, 'Enter') || consumeKey(input, 'Escape')) game.screen = 'title';
    return;
  }
  if (game.screen === 'results') {
    if (consumeKey(input, 'Enter') || consumeKey(input, 'r') || consumeKey(input, 'R')) startRace();
    else if (consumeKey(input, 'Escape')) backToTitle();
    return;
  }
  // Racing screen.
  const race = game.race;
  if (!race) return;
  if (consumeKey(input, 'p') || consumeKey(input, 'P') || consumeKey(input, 'Escape')) {
    race.paused = !race.paused;
  }
  if (consumeKey(input, 'r') || consumeKey(input, 'R')) startRace();
}

function update(dt) {
  handleClicks();
  handleKeys();
  clearStalePresses(input);
  game.ui.mouseX = input.mouseX;
  game.ui.mouseY = input.mouseY;

  const race = game.race;
  if (game.screen === 'race' && race) {
    // Countdown beeps follow the lights.
    const lights = countdownLights(race);
    if (lights !== lastLights) {
      lastLights = lights;
      if (lights === 3) beep(audio, 880, 0.35);
      else if (lights >= 0) beep(audio, 440, 0.12);
    }
    const wasRacing = race.phase === 'racing';
    const result = stepRace(race, dt, drivingInput(input));
    if (result.go) {
      // The lights just went out: the race is on.
    }
    if (race.phase === 'finished' && game.screen === 'race') {
      game.screen = 'results';
      finishFanfare(audio);
    }
    const player = race.player;
    updateAudio(
      audio,
      Math.abs(player.speed) / player.spec.topSpeed,
      player.drifting,
      player.scraping,
      race.phase === 'racing' && !race.paused && wasRacing,
    );
  }
}

function render() {
  renderFrame(ctx, game);
}

// Fixed-step loop: physics at 60 Hz whatever the display does.
let lastTime = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
function frame(now) {
  const elapsed = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;
  accumulator += elapsed;
  let steps = 0;
  while (accumulator >= STEP && steps < 5) {
    update(STEP);
    accumulator -= STEP;
    steps++;
  }
  if (steps === 5) accumulator = 0;
  render();
  requestAnimationFrame(frame);
}

// Debug hooks for the play-test and the screenshot stager. __apex is read by
// an automated smoke test; it is not part of the game itself.
window.__apex = {
  game,
  input,
  startRace,
  version: '1.0.0',
};

const query = window.location.search;
if (query.includes('shot=')) {
  stageShot(game, query, render);
} else {
  requestAnimationFrame(frame);
}
