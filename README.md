# Subway Run

Subway Run is a browser-based, three-lane endless runner built with TypeScript, Three.js, and Vite. Switch between tracks, jump or roll to avoid obstacles, and collect coins and power-ups while the run gets faster. The game runs in a desktop or mobile browser; it is not a native desktop or mobile app.

## Features

- Endless, procedurally generated tracks with a route checked for a way through.
- Three lanes, animated lane changes, jumping, rolling, ramps, train roofs, and moving trains.
- Coins, score multipliers, and three temporary power-ups.
- Four runner outfit color styles, previewed on the title screen and saved in the browser.
- Keyboard controls and touch-screen swipe controls.
- English, Simplified Chinese, and Traditional Chinese.
- Locally saved best score, accumulated coins, language, sound preference, and tutorial progress.
- 3D graphics and audio, with performance adjustments for smaller screens.

## Requirements

- Node.js 22.x (the version declared in `package.json`).
- npm.
- A modern browser with WebGL enabled.

## Run locally

From the project directory, install the dependencies and start Vite:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173/`). Keep the development server running while playing. Do not open `index.html` directly from the file system: the game loads its 3D models and scripts over HTTP.

## Production build

Create an optimized static build:

```sh
npm run build
```

The generated site is placed in `dist/`. To serve that build locally:

```sh
npm run preview
```

Open `http://localhost:4173/`. For deployment, publish the contents of `dist/` to a static web host that serves the files over HTTP(S).

## How to play

Avoid obstacles for as long as possible. The runner moves forward automatically and gradually accelerates. Change lanes to dodge, jump over low obstacles, and roll under overhead obstacles. Ramps let you reach train roofs; move between connected train roofs or return to the ground to avoid trains and other hazards.

Collect coins for the run and increase your score by travelling farther. The standard score multiplier rises by one every 800 metres, up to ×6. The Double Score power-up temporarily doubles the current multiplier. A collision can cause a stumble; stumbling again within a short recovery window ends the run.

### Keyboard

| Action | Keys |
| --- | --- |
| Change lane left/right | `←` / `→` or `A` / `D` |
| Jump | `↑`, `W`, or `Space` |
| Roll/slide | `↓` or `S` |
| Pause/resume | `Esc` or `P` |
| Start/confirm | `Enter` (or `↑` / `Space` on the title screen) |
| Toggle sound | `M` |

### Touch screens

Swipe left or right to change lanes, swipe up to jump, and swipe down to roll. Use the on-screen buttons to play, pause, resume, restart, return home, or toggle sound.

Choose a runner style with the color swatches on the title screen. The game recolors the outfit texture from `player1.glb` while preserving the model, face, and animations; the selection is saved locally.

### Pickups

| Pickup | Effect |
| --- | --- |
| Magnet | Pulls nearby coins toward the runner. |
| Spring shoes | Enables a higher jump. |
| Double Score | Doubles the score multiplier temporarily. |

Each power-up lasts for a limited time; its remaining duration is shown in the HUD.

## Project layout

- `src/main.ts` — game startup, screen state, frame loop, and event handling.
- `src/sim/` — runner physics, collisions, pickups, and track generation.
- `src/view/` — Three.js world, player, effects, and asset loading.
- `src/ui.ts`, `src/input.ts`, `src/i18n.ts`, `src/playerStyles.ts` — interface, input, translations, and runner color palettes.
- `public/assets/` — ready-to-use game models required at runtime.
- `art/source-glb/`, `art/source-png/` — source art files.
- `tools/` — asset-building utilities.
- `tests/` — browser-based gameplay and input tests.

The compiled models in `public/assets/` are included, so the usual install, development, and build steps do not require Blender. The optional `npm run assets` command is configured with a macOS Blender path and is not a cross-platform asset-build command.

## Checks and tests

Type-check the project:

```sh
npm run type-check
```

Run the production build and type-check together:

```sh
npm run build
```

The browser tests use the Chrome DevTools Protocol and Node 22's built-in WebSocket support. They expect a browser started with remote debugging enabled on port `9222` and the game served at `http://127.0.0.1:4173/`. With the preview server and that browser running, execute:

```sh
node tests/e2e.mjs
```

The test defaults can be changed with `CDP_PORT` and `GAME_URL` environment variables. `tests/input.mjs` provides additional input checks with the same browser setup.
