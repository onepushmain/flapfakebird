# FlapFakeBird

A polished, instantly-playable Flappy Bird-style game in the browser. One page,
no install for players, plays on phone and desktop.

> **Status:** Phase 1 — core gameplay. Fully playable: flap a bird through
> scrolling pipes, score per pipe cleared, die on collision, and restart in one
> tap. Physics is delta-time based, so it plays the same at any frame rate.

## How to play

- **Flap:** tap (mobile), click, or press **Space** / **↑**.
- First flap starts the run; clear the gap between each pipe pair to score.
- Touching a pipe, the ground, or the ceiling ends the run.
- On the game-over screen, one tap drops you straight back into play.

The difficulty ramps deterministically with your score (pipes speed up and gaps
tighten to a fixed floor), so early runs are forgiving and later ones are tense
— skill-based, not random.

## Tech stack

- **HTML5 Canvas 2D** for rendering — no game engine, no framework.
- **TypeScript** for type-safe game code.
- **[Vite](https://vite.dev/)** for the dev server (instant hot reload) and a
  static production build.

The production build is plain HTML/JS/CSS in `dist/` with relative asset paths
(`base: './'`), so it deploys to any static host (GitHub Pages, Netlify, Vercel,
an S3 bucket, or a bare file server) with zero runtime dependencies.

## Prerequisites

- [Node.js](https://nodejs.org/) **18+** (developed on Node 25)
- npm (ships with Node)

## Run locally (from a clean checkout)

```bash
git clone <repo-url>
cd flapfakebird
npm install      # install dev dependencies (Vite + TypeScript)
npm run dev      # start the dev server with hot reload
```

Open the printed URL (default <http://localhost:5173>). You'll see the
**FlapFakeBird** title screen with the bird hovering — tap, click, or press
Space to start flapping.

## Build for production

```bash
npm run build    # type-check, then bundle into dist/
npm run preview  # serve the built dist/ locally to verify
```

`npm run build` runs `tsc --noEmit` (type check) followed by `vite build`. The
output in `dist/` is everything you deploy.

## Project layout

```
.
├── index.html        # entry HTML, mounts the canvas
├── src/
│   ├── main.ts       # bootstraps the Game
│   ├── game.ts       # Game class: state machine, physics, pipes, collision, render
│   └── style.css     # full-viewport, letterboxed 9:16 canvas styling
├── vite.config.ts    # static build config (relative base path)
└── tsconfig.json     # strict TypeScript config
```

### Foundation notes

- **Fixed logical resolution** (360×640). All game logic draws in these
  coordinates; the canvas buffer scales to the device pixel ratio for crisp
  rendering, and CSS letterboxes it to the viewport. This keeps gameplay
  deterministic across devices.
- **Delta-time loop.** `update(dt)` receives seconds elapsed (clamped), so
  physics added in Phase 1 will behave identically at any frame rate.
