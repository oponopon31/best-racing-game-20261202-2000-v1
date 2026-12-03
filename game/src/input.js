// input.js — keyboard and mouse state for the game. The race reads the keys
// every frame; the menus read the click queue. No game logic lives here.

export function makeInput() {
  return {
    keys: new Set(), // keys currently held down
    pressed: new Set(), // keys pressed since the last frame, even if released already
    mouseX: 0,
    mouseY: 0,
    clicks: [], // { x, y } in canvas CSS pixels, consumed by the menu each frame
    anyKey: false,
  };
}

export function attachInput(input, canvas, onFirstGesture) {
  let gestured = false;
  const gesture = () => {
    if (!gestured) {
      gestured = true;
      onFirstGesture();
    }
  };

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
      event.preventDefault();
    }
    input.keys.add(event.key.length === 1 ? event.key.toLowerCase() : event.key);
    input.pressed.add(event.key.length === 1 ? event.key.toLowerCase() : event.key);
    input.anyKey = true;
    gesture();
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  });
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = event.clientX - rect.left;
    input.mouseY = event.clientY - rect.top;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = event.clientX - rect.left;
    input.mouseY = event.clientY - rect.top;
    input.clicks.push({ x: input.mouseX, y: input.mouseY });
    gesture();
  });
}

export function keyDown(input, ...names) {
  return names.some((n) => input.keys.has(n));
}

// The driving input for this frame: arrows or WASD, Space to drift.
export function drivingInput(input) {
  const up = keyDown(input, 'ArrowUp', 'w', 'W');
  const down = keyDown(input, 'ArrowDown', 's', 'S');
  const left = keyDown(input, 'ArrowLeft', 'a', 'A');
  const right = keyDown(input, 'ArrowRight', 'd', 'D');
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    drift: keyDown(input, ' '),
  };
}

// Edge-triggered key: true once per press, even for a tap shorter than one
// frame (the press is recorded on keydown and read here, not from the held
// key set). Callers clear it by reading.
export function consumeKey(input, name) {
  if (input.pressed.has(name)) {
    input.pressed.delete(name);
    return true;
  }
  return false;
}

// Presses nobody consumed this frame are stale: drop them so a tap on one
// screen never fires an action on a later one.
export function clearStalePresses(input) {
  input.pressed.clear();
}
