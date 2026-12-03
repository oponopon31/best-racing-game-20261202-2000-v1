// render.js — everything the player sees: the pre-rendered track layer (grass,
// water, trees, asphalt, kerbs, the chequered start line), the camera that
// follows the player, the cars, tyre smoke and sparks, the HUD (lap, position,
// speed, timer, best lap, minimap), the countdown lights, and the title,
// how-to-play and results screens. Menus register their buttons in ui.buttons
// so main.js can hit-test mouse clicks against them.

import { CAMERA_ZOOM, CAR_LENGTH, CAR_WIDTH, GAME_NAME, SPEED_TO_KMH, TOTAL_LAPS, TRACKS, CARS, formatTime, positionSuffix, seededRandom } from './config.js';
import { buildTrack, nearestSample } from './track.js';
import { countdownLights } from './race.js';
import { speedKmh } from './car.js';

const FONT = 'Arial, Helvetica, sans-serif';
const LAYER_MARGIN = 320;

// ---- pre-rendered track layer --------------------------------------------
// One offscreen canvas per track, drawn once and blitted every frame.

const layerCache = new Map();

function edgePoints(track) {
  const left = [];
  const right = [];
  for (const s of track.samples) {
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    left.push([s.x + nx * track.halfWidth, s.y + ny * track.halfWidth]);
    right.push([s.x - nx * track.halfWidth, s.y - ny * track.halfWidth]);
  }
  return { left, right };
}

function buildTrackLayer(track, seed) {
  const random = seededRandom(seed);
  const b = track.bounds;
  const w = Math.ceil(b.maxX - b.minX) + LAYER_MARGIN * 2;
  const h = Math.ceil(b.maxY - b.minY) + LAYER_MARGIN * 2;
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const c = layer.getContext('2d');
  const ox = -b.minX + LAYER_MARGIN;
  const oy = -b.minY + LAYER_MARGIN;
  c.translate(ox, oy);

  // Ground.
  c.fillStyle = track.ground;
  c.fillRect(-LAYER_MARGIN, -LAYER_MARGIN, w, h);
  for (let i = 0; i < 2600; i++) {
    const x = b.minX - 200 + random() * (b.maxX - b.minX + 400);
    const y = b.minY - 200 + random() * (b.maxY - b.minY + 400);
    c.fillStyle = random() < 0.5 ? track.groundDark : track.ground;
    c.globalAlpha = 0.25 + random() * 0.3;
    c.beginPath();
    c.arc(x, y, 2 + random() * 9, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  // Harbour water: a bay in the north-east corner, clear of the road.
  if (track.water) {
    c.fillStyle = track.water;
    c.beginPath();
    c.ellipse(3950, 180, 520, 300, 0.3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.beginPath();
    c.ellipse(3850, 120, 300, 60, 0.3, 0, Math.PI * 2);
    c.fill();
  }

  // Trees and rocks, kept clear of the road.
  for (let i = 0; i < 150; i++) {
    const x = b.minX - 150 + random() * (b.maxX - b.minX + 300);
    const y = b.minY - 150 + random() * (b.maxY - b.minY + 300);
    const idx = nearestSample(track, x, y, null);
    const s = track.samples[idx];
    if (Math.hypot(s.x - x, s.y - y) < 175) continue;
    if (track.water && Math.hypot(x - 3950, (y - 180) * 1.6) < 480) continue;
    const r = 12 + random() * 16;
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.beginPath();
    c.arc(x + 4, y + 5, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = track.id === 'dune' ? '#8a7a52' : '#2c6b28';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = track.id === 'dune' ? '#a8945f' : '#3a8a34';
    c.beginPath();
    c.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2);
    c.fill();
  }

  // The road: dark border, asphalt, then white edge lines.
  const path = new Path2D();
  track.samples.forEach((s, i) => {
    if (i === 0) path.moveTo(s.x, s.y);
    else path.lineTo(s.x, s.y);
  });
  path.closePath();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.strokeStyle = '#1e1e22';
  c.lineWidth = track.halfWidth * 2 + 14;
  c.stroke(path);
  c.strokeStyle = '#43434a';
  c.lineWidth = track.halfWidth * 2;
  c.stroke(path);
  // Centre dashes.
  c.strokeStyle = 'rgba(230,230,230,0.5)';
  c.lineWidth = 3;
  c.setLineDash([26, 34]);
  c.stroke(path);
  c.setLineDash([]);

  // White edge lines, from the offset edge polylines.
  const { left, right } = edgePoints(track);
  for (const edge of [left, right]) {
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 3;
    c.beginPath();
    edge.forEach((p, i) => {
      if (i === 0) c.moveTo(p[0], p[1]);
      else c.lineTo(p[0], p[1]);
    });
    c.closePath();
    c.stroke();
  }

  // Red/white kerbs on the tight corners.
  for (let i = 0; i < track.count; i += 2) {
    const s = track.samples[i];
    if (Math.abs(s.curve) < 0.0032) continue;
    const red = Math.floor(i / 2) % 2 === 0;
    c.fillStyle = red ? '#d8232a' : '#f2f2f2';
    for (const edge of [left, right]) {
      const p = edge[i];
      c.save();
      c.translate(p[0], p[1]);
      c.rotate(s.angle);
      c.fillRect(-7, -4, 14, 8);
      c.restore();
    }
  }

  // Chequered start/finish line at sample 0.
  const s0 = track.samples[0];
  c.save();
  c.translate(s0.x, s0.y);
  c.rotate(s0.angle);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < Math.floor(track.halfWidth * 2 / 9); col++) {
      c.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f5f5';
      c.fillRect(-track.halfWidth + col * 9, -9 + row * 9, 9, 9);
    }
  }
  c.restore();

  // Grandstand blocks beside the start line.
  c.save();
  c.translate(s0.x, s0.y);
  c.rotate(s0.angle);
  c.fillStyle = '#5a5f6b';
  c.fillRect(-140, track.halfWidth + 26, 280, 34);
  c.fillStyle = '#7c8494';
  for (let i = 0; i < 7; i++) c.fillRect(-132 + i * 40, track.halfWidth + 32, 30, 22);
  c.restore();

  return { layer, ox, oy };
}

function trackLayer(track, seed) {
  const key = track.id;
  if (!layerCache.has(key)) layerCache.set(key, buildTrackLayer(track, seed));
  return layerCache.get(key);
}

// ---- small drawing helpers -----------------------------------------------

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function panel(c, x, y, w, h) {
  c.fillStyle = 'rgba(8,10,14,0.62)';
  roundRect(c, x, y, w, h, 10);
  c.fill();
}

function text(c, str, x, y, size, weight, color, align = 'left') {
  c.font = `${weight} ${size}px ${FONT}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillText(str, x, y);
}

function button(c, ui, id, x, y, w, h, label, size, active, hover) {
  const mx = ui.mouseX;
  const my = ui.mouseY;
  const isHover = mx >= x && mx <= x + w && my >= y && my <= y + h;
  c.fillStyle = active ? '#ffd23f' : isHover ? '#3d6fd1' : '#2b3a55';
  roundRect(c, x, y, w, h, 8);
  c.fill();
  c.strokeStyle = active ? '#8a6d00' : 'rgba(255,255,255,0.35)';
  c.lineWidth = 2;
  c.stroke();
  text(c, label, x + w / 2, y + h / 2 + size * 0.36, size, 800, active ? '#1a1a1a' : '#ffffff', 'center');
  ui.buttons.push({ id, x, y, w, h });
  return isHover;
}

// ---- cars ------------------------------------------------------------------

function drawCar(c, car) {
  const spec = car.spec;
  const halfL = CAR_LENGTH / 2;
  const halfW = CAR_WIDTH / 2;
  c.save();
  c.translate(car.x, car.y);
  // Soft shadow.
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.beginPath();
  c.ellipse(3, 5, halfL + 2, halfW + 2, 0, 0, Math.PI * 2);
  c.fill();
  c.rotate(car.angle);
  // Body: a tapered nose, wider tail — each car reads by silhouette.
  const noseW = halfW * (0.55 + spec.nose * 0.4);
  c.beginPath();
  c.moveTo(halfL, 0);
  c.lineTo(halfL * 0.55, -noseW);
  c.lineTo(-halfL * 0.55, -halfW);
  c.lineTo(-halfL, -halfW * 0.9);
  c.lineTo(-halfL, halfW * 0.9);
  c.lineTo(-halfL * 0.55, halfW);
  c.lineTo(halfL * 0.55, noseW);
  c.closePath();
  c.fillStyle = spec.color;
  c.fill();
  c.strokeStyle = spec.dark;
  c.lineWidth = 2;
  c.stroke();
  // Windshield and roof.
  c.fillStyle = '#10141c';
  roundRect(c, -halfL * 0.05, -halfW * 0.62, halfL * 0.42, halfW * 1.24, 4);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(c, -halfL * 0.35, -halfW * 0.55, halfL * 0.22, halfW * 1.1, 3);
  c.fill();
  // Rear wing.
  if (spec.wing) {
    c.fillStyle = spec.dark;
    c.fillRect(-halfL - 3, -halfW - 1, 5, halfW * 2 + 2);
  }
  // Headlights.
  c.fillStyle = '#fff8c0';
  c.fillRect(halfL - 3, -noseW + 1, 3, 4);
  c.fillRect(halfL - 3, noseW - 5, 3, 4);
  c.restore();

  // The player's marker: a small white triangle above the car.
  if (car.isPlayer) {
    c.save();
    c.translate(car.x, car.y - 34);
    c.fillStyle = '#ffffff';
    c.strokeStyle = 'rgba(0,0,0,0.5)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, 8);
    c.lineTo(-7, -4);
    c.lineTo(7, -4);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }
}

// ---- HUD -------------------------------------------------------------------

function drawHud(c, game, race) {
  const w = game.width;
  const h = game.height;
  const player = race.player;

  // Top-left: lap and position.
  panel(c, 16, 14, 208, 108);
  text(c, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 32, 50, 30, 800, '#ffffff');
  text(c, positionSuffix(player.position), 32, 88, 26, 800, '#ffd23f');
  text(c, 'BEST', 150, 48, 13, 700, '#aab4c4');
  text(c, formatTime(player.bestLapTime), 150, 70, 15, 700, '#ffffff');
  text(c, 'LAST', 150, 92, 13, 700, '#aab4c4');
  // LAST sits under BEST; draw its value on the next line inside the panel.
  text(c, formatTime(player.lastLapTime), 150, 104, 15, 700, '#ffffff');

  // Top-right: race timer.
  panel(c, w - 224, 14, 208, 64);
  text(c, 'TIME', w - 208, 40, 13, 700, '#aab4c4');
  text(c, formatTime(race.elapsed), w - 208, 66, 24, 800, '#ffffff');

  // Bottom-right: speed, number and unit both inside the panel.
  panel(c, w - 224, h - 96, 208, 82);
  const kmh = Math.round(speedKmh(player, SPEED_TO_KMH));
  text(c, 'km/h', w - 20, h - 34, 16, 700, '#aab4c4', 'right');
  text(c, String(kmh), w - 76, h - 34, 46, 800, '#ffffff', 'right');

  // Off-track warning.
  if (player.offTrack && Math.abs(player.speed) > 60) {
    text(c, 'OFF TRACK', w / 2, h - 24, 18, 800, '#ffb020', 'center');
  }

  drawMinimap(c, game, race);
}

function drawMinimap(c, game, race) {
  const track = race.track;
  const b = track.bounds;
  const boxW = 216;
  const boxH = 148;
  const x0 = 16;
  const y0 = game.height - boxH - 14;
  panel(c, x0, y0, boxW, boxH);
  const scale = Math.min((boxW - 24) / (b.maxX - b.minX), (boxH - 24) / (b.maxY - b.minY));
  const cx = x0 + boxW / 2 - ((b.minX + b.maxX) / 2) * scale;
  const cy = y0 + boxH / 2 - ((b.minY + b.maxY) / 2) * scale;
  c.save();
  c.beginPath();
  roundRect(c, x0, y0, boxW, boxH, 10);
  c.clip();
  c.strokeStyle = 'rgba(255,255,255,0.75)';
  c.lineWidth = 4;
  c.lineJoin = 'round';
  c.beginPath();
  track.samples.forEach((s, i) => {
    const px = cx + s.x * scale;
    const py = cy + s.y * scale;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  });
  c.closePath();
  c.stroke();
  // Start line tick.
  const s0 = track.samples[0];
  c.fillStyle = '#2ee66b';
  c.fillRect(cx + s0.x * scale - 3, cy + s0.y * scale - 3, 6, 6);
  // Cars, player last and ringed.
  const sorted = [...race.cars].sort((a, b2) => (a.isPlayer ? 1 : 0) - (b2.isPlayer ? 1 : 0));
  for (const car of sorted) {
    const px = cx + car.x * scale;
    const py = cy + car.y * scale;
    c.fillStyle = car.spec.color;
    c.beginPath();
    c.arc(px, py, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    c.fill();
    if (car.isPlayer) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.stroke();
    }
  }
  c.restore();
  text(c, track.name.toUpperCase(), x0 + 10, y0 + 16, 11, 800, 'rgba(255,255,255,0.75)');
}

// ---- countdown ---------------------------------------------------------------

function drawCountdown(c, game, race) {
  const lights = countdownLights(race);
  if (lights < 0) return;
  const cx = game.width / 2;
  const cy = 96;
  panel(c, cx - 118, cy - 34, 236, 68);
  for (let i = 0; i < 3; i++) {
    const lit = lights >= i && lights < 3;
    c.fillStyle = lit ? '#ff2e2e' : '#3a1414';
    c.beginPath();
    c.arc(cx - 64 + i * 64, cy, 20, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.4)';
    c.lineWidth = 2;
    c.stroke();
  }
  if (lights === 3) {
    text(c, 'GO!', cx + 118 - 8, cy + 12, 34, 900, '#2ee66b', 'right');
  }
}

// ---- world -------------------------------------------------------------------

function drawWorld(c, game, race) {
  const player = race.player;
  const zoom = CAMERA_ZOOM * Math.min(game.width / 1280, game.height / 720);
  const camX = player.x;
  const camY = player.y;
  c.save();
  c.translate(game.width / 2, game.height / 2);
  c.scale(zoom, zoom);
  c.translate(-camX, -camY);

  // Ground under everything the camera can see, so the view never runs off
  // the edge of the pre-rendered layer into the page background.
  const viewW = game.width / zoom;
  const viewH = game.height / zoom;
  c.fillStyle = race.track.ground;
  c.fillRect(camX - viewW / 2 - 4, camY - viewH / 2 - 4, viewW + 8, viewH + 8);

  const { layer, ox, oy } = trackLayer(race.track, race.trackIndex * 1000 + 7);
  c.drawImage(layer, -ox, -oy);

  // Tyre marks, oldest first.
  for (const car of race.cars) {
    for (const m of car.marks) {
      if (m[4] < 0.03) continue;
      c.strokeStyle = `rgba(20,20,20,${m[4].toFixed(3)})`;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(m[0], m[1]);
      c.lineTo(m[2], m[3]);
      c.stroke();
    }
  }

  // Particles: smoke, dust, sparks.
  for (const p of race.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'spark') {
      c.fillStyle = `rgba(${p.color},${alpha.toFixed(3)})`;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    } else {
      c.fillStyle = `rgba(${p.color},${(alpha * 0.45).toFixed(3)})`;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (1.6 - alpha * 0.6), 0, Math.PI * 2);
      c.fill();
    }
  }

  for (const car of race.cars) drawCar(c, car);
  c.restore();
}

// ---- title / how-to / results --------------------------------------------------

function drawTrackPreview(c, trackDef, x, y, w, h, highlight) {
  const track = buildTrack(trackDef);
  const b = track.bounds;
  const scale = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY)) * 0.86;
  const cx = x + w / 2 - ((b.minX + b.maxX) / 2) * scale;
  const cy = y + h / 2 - ((b.minY + b.maxY) / 2) * scale;
  c.strokeStyle = highlight ? '#ffd23f' : 'rgba(255,255,255,0.55)';
  c.lineWidth = 7;
  c.lineJoin = 'round';
  c.beginPath();
  track.samples.forEach((s, i) => {
    const px = cx + s.x * scale;
    const py = cy + s.y * scale;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  });
  c.closePath();
  c.stroke();
  const s0 = track.samples[0];
  c.fillStyle = '#2ee66b';
  c.fillRect(cx + s0.x * scale - 3, cy + s0.y * scale - 3, 6, 6);
}

function drawCarPreview(c, spec, x, y, scale) {
  const fake = { spec, x: 0, y: 0, angle: -0.35, isPlayer: false };
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  drawCar(c, fake);
  c.restore();
}

export function drawTitle(c, game) {
  const w = game.width;
  const h = game.height;
  const ui = game.ui;
  ui.buttons = [];
  // Backdrop: the selected track, large and dim, behind the menu.
  c.fillStyle = '#101820';
  c.fillRect(0, 0, w, h);
  const trackDef = TRACKS[game.trackIndex];
  c.save();
  c.globalAlpha = 0.16;
  drawTrackPreview(c, trackDef, 0, 0, w, h, false);
  c.restore();

  text(c, GAME_NAME, w / 2, 84, 64, 900, '#ffffff', 'center');
  text(c, 'THREE TRACKS · FOUR CARS · EIGHT DRIVERS · THREE LAPS', w / 2, 116, 15, 700, '#9fb4c8', 'center');

  // Track cards.
  text(c, 'TRACK', 60, 168, 15, 800, '#ffd23f');
  TRACKS.forEach((t, i) => {
    const x = 60 + i * 250;
    const y = 180;
    const active = i === game.trackIndex;
    c.fillStyle = active ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.06)';
    roundRect(c, x, y, 232, 190, 10);
    c.fill();
    c.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.25)';
    c.lineWidth = 2;
    c.stroke();
    drawTrackPreview(c, t, x + 16, y + 12, 200, 104, active);
    text(c, t.name, x + 16, y + 152, 17, 800, '#ffffff');
    text(c, t.tag, x + 16, y + 174, 13, 600, '#aab4c4');
    ui.buttons.push({ id: `track:${i}`, x, y, w: 232, h: 190 });
  });

  // Car cards.
  text(c, 'CAR', 60, 420, 15, 800, '#ffd23f');
  CARS.forEach((car, i) => {
    const x = 60 + i * 250;
    const y = 432;
    const active = i === game.carIndex;
    c.fillStyle = active ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.06)';
    roundRect(c, x, y, 232, 128, 10);
    c.fill();
    c.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.25)';
    c.lineWidth = 2;
    c.stroke();
    drawCarPreview(c, car, x + 116, y + 44, 1.15);
    text(c, car.name, x + 16, y + 92, 17, 800, '#ffffff');
    text(c, car.blurb, x + 16, y + 114, 13, 600, '#aab4c4');
    // Stat bars: top speed / acceleration / grip.
    const stats = [
      ['SPD', car.topSpeed / 478],
      ['ACC', car.accel / 352],
      ['GRP', car.grip / 1.28],
    ];
    stats.forEach(([label, v], k) => {
      const bx = x + 130 + k * 32;
      text(c, label, bx, y + 92, 9, 700, '#aab4c4', 'center');
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(bx - 10, y + 98, 20, 4);
      c.fillStyle = '#ffd23f';
      c.fillRect(bx - 10, y + 98, 20 * v, 4);
    });
    ui.buttons.push({ id: `car:${i}`, x, y, w: 232, h: 128 });
  });

  button(c, ui, 'start', w / 2 - 130, 592, 260, 56, 'START RACE', 22, false, false);
  button(c, ui, 'howto', w / 2 - 130, 658, 260, 40, 'HOW TO PLAY', 15, false, false);
}

export function drawHowTo(c, game) {
  const w = game.width;
  const h = game.height;
  const ui = game.ui;
  ui.buttons = [];
  c.fillStyle = '#101820';
  c.fillRect(0, 0, w, h);
  text(c, 'HOW TO PLAY', w / 2, 96, 44, 900, '#ffffff', 'center');
  const rows = [
    ['Steer', 'Arrow Left / Right  or  A / D'],
    ['Throttle', 'Arrow Up  or  W'],
    ['Brake / Reverse', 'Arrow Down  or  S'],
    ['Drift', 'Space — slide the tail out through corners'],
    ['Pause', 'P'],
    ['Restart race', 'R'],
    ['Mute', 'M'],
    ['Race', '3 laps, 8 cars. First across the line after lap 3 wins.'],
    ['Off track', 'Grass, sand and gravel slow you down.'],
    ['Walls', 'Scraping a wall costs speed — and throws sparks.'],
  ];
  let y = 160;
  for (const [k, v] of rows) {
    text(c, k, w / 2 - 300, y, 18, 800, '#ffd23f');
    text(c, v, w / 2 - 160, y, 18, 600, '#ffffff');
    y += 42;
  }
  button(c, ui, 'back', w / 2 - 110, h - 90, 220, 48, 'BACK', 18, false, false);
}

export function drawResults(c, game, race) {
  const w = game.width;
  const h = game.height;
  const ui = game.ui;
  ui.buttons = [];
  c.fillStyle = 'rgba(10,14,18,0.93)';
  c.fillRect(0, 0, w, h);
  const playerRow = race.results.find((r) => r.isPlayer);
  text(c, 'RACE COMPLETE', w / 2, 92, 46, 900, '#ffffff', 'center');
  text(
    c,
    playerRow ? `You finished ${positionSuffix(playerRow.position)} — ${formatTime(playerRow.time)}` : '',
    w / 2, 128, 20, 700, '#ffd23f', 'center',
  );
  const x0 = w / 2 - 330;
  let y = 180;
  text(c, 'POS', x0, y, 14, 800, '#aab4c4');
  text(c, 'DRIVER', x0 + 70, y, 14, 800, '#aab4c4');
  text(c, 'CAR', x0 + 200, y, 14, 800, '#aab4c4');
  text(c, 'TIME', x0 + 420, y, 14, 800, '#aab4c4', 'right');
  text(c, 'BEST LAP', x0 + 560, y, 14, 800, '#aab4c4', 'right');
  y += 30;
  for (const row of race.results) {
    if (row.isPlayer) {
      c.fillStyle = 'rgba(255,210,63,0.14)';
      roundRect(c, x0 - 12, y - 20, 684, 34, 6);
      c.fill();
    }
    c.fillStyle = row.color;
    c.beginPath();
    c.arc(x0 + 14, y - 7, 8, 0, Math.PI * 2);
    c.fill();
    text(c, positionSuffix(row.position), x0 + 30, y, 17, 800, row.isPlayer ? '#ffd23f' : '#ffffff');
    text(c, row.driver, x0 + 70, y, 17, 700, '#ffffff');
    text(c, row.name, x0 + 200, y, 17, 600, '#d7dee8');
    text(c, row.time ? formatTime(row.time) : '—', x0 + 420, y, 17, 700, '#ffffff', 'right');
    text(c, row.bestLap ? formatTime(row.bestLap) : '—', x0 + 560, y, 17, 700, '#ffffff', 'right');
    y += 36;
  }
  button(c, ui, 'again', w / 2 - 330, h - 84, 200, 48, 'RACE AGAIN', 17, false, false);
  button(c, ui, 'change', w / 2 - 100, h - 84, 200, 48, 'CHANGE TRACK', 17, false, false);
  button(c, ui, 'title', w / 2 + 130, h - 84, 200, 48, 'TITLE', 17, false, false);
}

export function drawPaused(c, game) {
  const w = game.width;
  const h = game.height;
  c.fillStyle = 'rgba(8,10,14,0.6)';
  c.fillRect(0, 0, w, h);
  text(c, 'PAUSED', w / 2, h / 2 - 10, 52, 900, '#ffffff', 'center');
  text(c, 'P to resume · R to restart', w / 2, h / 2 + 34, 18, 600, '#cfd8e2', 'center');
}

// ---- frame entry point -------------------------------------------------------

export function renderFrame(c, game) {
  c.clearRect(0, 0, game.width, game.height);
  if (game.screen === 'title') {
    drawTitle(c, game);
  } else if (game.screen === 'howto') {
    drawHowTo(c, game);
  } else if (game.race) {
    drawWorld(c, game, game.race);
    drawHud(c, game, game.race);
    if (game.race.phase === 'countdown') drawCountdown(c, game, game.race);
    if (game.screen === 'results') drawResults(c, game, game.race);
    else if (game.race.paused) drawPaused(c, game);
  }
}
