import './style.css';
import { Game } from './game.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) {
  throw new Error('FlapFakeBird: #game canvas element not found.');
}

const game = new Game(canvas);
game.start();

// Expose the instance in dev only, as a seam for automated/manual debugging.
// Stripped from production builds (import.meta.env.DEV is false there).
if (import.meta.env.DEV) {
  (window as unknown as { game: Game }).game = game;
}
