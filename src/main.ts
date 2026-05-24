import './style.css';
import { Game } from './game.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) {
  throw new Error('FlapFakeBird: #game canvas element not found.');
}

const game = new Game(canvas);
game.start();
