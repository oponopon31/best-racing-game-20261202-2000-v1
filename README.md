# Apex Circuit

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/oponopon31/best-racing-game-20261202-2000-v1/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/oponopon31/best-racing-game-20261202-2000-v1/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A top-down 2D racing game: pick one of three tracks and one of four cars, then
race three laps against seven AI rivals. Corners reward braking early, drifting
leaves tyre marks and smoke, grass and gravel slow you down, and walls throw
sparks. Lap counter, race position, speed, timer, best lap and a live minimap
stay on screen; the chequered line ends the race with a results table.

## Play

```sh
node serve.ts
```

Open http://localhost:8080 in a desktop browser.

Controls: steer with Arrow keys or WASD, throttle Up/W, brake Down/S,
drift with Space, pause with P, restart with R, mute with M. Menus work with
the mouse. No build step, no network requests at play time — plain static
files under `game/`, all sound synthesised with WebAudio.
