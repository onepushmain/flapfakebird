# FlapFakeBird

A polished, instantly-playable Flappy Bird-style game in the browser. One page,
no install for players, plays on phone and desktop.

### ▶ Play now: <https://onepushmain.github.io/flapfakebird/>

> **Status:** Live & polished (Phase 2). Flap a bird through scrolling pipes,
> score per pipe cleared, die on collision, and restart in one tap — now with
> synthesized sound, screen shake, an impact flash, a parallax sky, and a mute
> toggle. Physics is delta-time based, so it plays the same at any frame rate.

## How to play

- **Flap:** tap (mobile), click, or press **Space** / **↑**.
- First flap starts the run; clear the gap between each pipe pair to score.
- Touching a pipe, the ground, or the ceiling ends the run.
- On the game-over screen, one tap drops you straight back into play.
- **Mute:** tap the speaker icon (top-right) or press **M**. Your choice is
  remembered across sessions.

The difficulty ramps deterministically with your score (pipes speed up and gaps
tighten to a fixed floor), so early runs are forgiving and later ones are tense
— skill-based, not random.

## Game feel

- **Sound** is fully synthesized via the Web Audio API — a wing whoosh on flap,
  a two-note ding on score, and a thud-plus-swoop on collision. No audio files,
  so the static build stays tiny. Audio starts only on your first tap (browser
  autoplay rules) and respects the persisted mute setting.
- **Juice:** screen shake and a white flash on impact, a squash-and-stretch on
  each flap, a score number that pops, and a velocity-driven bird tilt.
- **Parallax sky:** drifting clouds and rolling hills scroll slower than the
  pipes for depth — all drawn on the canvas, zero art assets.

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
git clone git@github.com:onepushmain/flapfakebird.git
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

## Deploy

The game is hosted on **GitHub Pages** at
<https://onepushmain.github.io/flapfakebird/> — free, static, zero runtime
dependencies.

**Redeploy is automatic.** Every push to `main` triggers
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which runs
`npm ci && npm run build` and publishes `dist/` to Pages. To ship a change:

```bash
git push origin main          # build + deploy runs automatically
gh run watch                  # (optional) follow the deploy to completion
```

You can also trigger a redeploy by hand from the repo's **Actions → Deploy to
GitHub Pages → Run workflow** button (the workflow declares `workflow_dispatch`).

### First-time setup on a fresh fork/repo

Pages must be enabled once before the first deploy can publish. The deploy job's
`GITHUB_TOKEN` cannot create the Pages site itself, so enable it once with an
account token that has `repo` scope:

```bash
gh api -X POST repos/<owner>/<repo>/pages -f build_type=workflow
```

Then push to `main` (or re-run the workflow). Subsequent deploys are fully
automatic. Because `vite.config.ts` uses `base: './'` (relative asset paths),
no `base` change is needed for the project-page sub-path.

## Project layout

```
.
├── index.html                    # entry HTML, mounts the canvas
├── src/
│   ├── main.ts                   # bootstraps the Game
│   ├── game.ts                   # Game class: state machine, physics, pipes, collision, render, juice
│   ├── audio.ts                  # synthesized Web Audio SFX + persisted mute
│   └── style.css                 # full-viewport, letterboxed 9:16 canvas styling
├── .github/workflows/deploy.yml  # CI: build + publish dist/ to GitHub Pages on push to main
├── vite.config.ts                # static build config (relative base path)
└── tsconfig.json                 # strict TypeScript config
```

### Foundation notes

- **Fixed logical resolution** (360×640). All game logic draws in these
  coordinates; the canvas buffer scales to the device pixel ratio for crisp
  rendering, and CSS letterboxes it to the viewport. This keeps gameplay
  deterministic across devices.
- **Delta-time loop.** `update(dt)` receives seconds elapsed (clamped), so
  physics added in Phase 1 will behave identically at any frame rate.
