/**
 * Fixed logical resolution. All game logic and drawing happen in these
 * coordinates; the canvas buffer is scaled to the device pixel ratio for
 * crispness, and CSS letterboxes the element to the viewport. Keeping the
 * play field a constant size makes gameplay deterministic across devices.
 */
export const LOGICAL_WIDTH = 360;
export const LOGICAL_HEIGHT = 640;

/** Largest time step we feed to update(), so a slow/backgrounded frame can't
 * teleport objects through walls once Phase 1 physics lands. */
const MAX_DELTA_SECONDS = 1 / 30;

export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('FlapFakeBird: 2D canvas context is not available.');
    }
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  /** Begin the render loop. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Stop the loop and detach listeners. */
  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
  }

  /** Match the backing buffer to the device pixel ratio for sharp rendering,
   * then draw in logical pixels via a scaled transform. */
  private resize = (): void => {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(LOGICAL_WIDTH * dpr);
    this.canvas.height = Math.round(LOGICAL_HEIGHT * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private frame = (now: number): void => {
    const dt = Math.min((now - this.lastTime) / 1000, MAX_DELTA_SECONDS);
    this.lastTime = now;
    this.update(dt);
    this.render();
    this.rafId = requestAnimationFrame(this.frame);
  };

  /** Advance simulation. Phase 1 gameplay (bird, pipes, collision) hooks in
   * here — `dt` is in seconds for frame-rate-independent physics. */
  private update(dt: number): void {
    this.elapsed += dt;
  }

  private render(): void {
    const ctx = this.ctx;

    // Sky gradient.
    const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    sky.addColorStop(0, '#4ec0ca');
    sky.addColorStop(1, '#8fe3e8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Ground strip.
    const groundHeight = 80;
    ctx.fillStyle = '#ded895';
    ctx.fillRect(0, LOGICAL_HEIGHT - groundHeight, LOGICAL_WIDTH, groundHeight);
    ctx.fillStyle = '#5ee270';
    ctx.fillRect(0, LOGICAL_HEIGHT - groundHeight, LOGICAL_WIDTH, 12);

    // Title placeholder.
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText('FlapFakeBird', LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 20);

    // Pulsing subtitle proves the delta-time loop is actually running.
    const pulse = 0.6 + 0.4 * Math.sin(this.elapsed * 3);
    ctx.globalAlpha = pulse;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(
      'Phase 0 — canvas alive',
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT / 2 + 20,
    );
    ctx.globalAlpha = 1;
  }
}
