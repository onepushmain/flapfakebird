/**
 * Fixed logical resolution. All game logic and drawing happen in these
 * coordinates; the canvas buffer is scaled to the device pixel ratio for
 * crispness, and CSS letterboxes the element to the viewport. Keeping the
 * play field a constant size makes gameplay deterministic across devices.
 */
export const LOGICAL_WIDTH = 360;
export const LOGICAL_HEIGHT = 640;

/** Largest time step we feed to update(), so a slow/backgrounded frame can't
 * teleport the bird through a pipe. At <=1/30s the bird moves a bounded amount
 * per step, which keeps collision honest regardless of frame rate. */
const MAX_DELTA_SECONDS = 1 / 30;

/* ---------------------------------------------------------------------------
 * Gameplay tuning. Units are logical pixels and seconds, so every value reads
 * as a real-world rate (e.g. GRAVITY is px/s²). All motion is multiplied by
 * `dt`, making the game frame-rate independent: the same on 60Hz and 144Hz.
 * ------------------------------------------------------------------------- */
const GROUND_HEIGHT = 80;
const PLAY_HEIGHT = LOGICAL_HEIGHT - GROUND_HEIGHT;

const GRAVITY = 1500; // downward acceleration
const FLAP_VELOCITY = -430; // instantaneous upward velocity on a flap
const MAX_FALL_SPEED = 620; // terminal velocity keeps the bird controllable

const BIRD_X = 96; // bird's fixed horizontal position
const BIRD_RADIUS = 14; // drawn size
const BIRD_HITBOX_RADIUS = 11; // slightly forgiving collision radius
const READY_BASE_Y = PLAY_HEIGHT * 0.42;

const PIPE_WIDTH = 58;
const PIPE_CAP_HEIGHT = 24;
const PIPE_CAP_OVERHANG = 4;
const PIPE_SPACING = 200; // horizontal gap between successive pipe pairs
const GAP_MARGIN = 48; // keep the gap clear of the ceiling and ground

// Difficulty curve: deterministic ramp by score, not randomness. Pipes start
// generous and slow, then tighten and speed up to a fixed floor/ceiling so the
// game gets tense but stays beatable and skill-based.
const BASE_PIPE_GAP = 152;
const MIN_PIPE_GAP = 116;
const GAP_TIGHTEN_PER_POINT = 1.6;
const BASE_PIPE_SPEED = 132;
const MAX_PIPE_SPEED = 208;
const SPEED_GAIN_PER_POINT = 2.4;

const GROUND_TILE = 24; // width of the scrolling ground stripe pattern
const RESTART_COOLDOWN = 0.4; // ignore taps briefly after death (anti rage-tap)

type Phase = 'ready' | 'playing' | 'gameover';

interface Pipe {
  x: number; // left edge, logical px
  gapCenter: number; // vertical center of the gap
  gap: number; // gap height (snapshotted at spawn for a stable difficulty)
  scored: boolean; // has the bird already passed this pair?
}

export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private running = false;

  // --- Game state ---
  private phase: Phase = 'ready';
  private birdY = READY_BASE_Y;
  private birdVy = 0;
  private pipes: Pipe[] = [];
  private score = 0;
  private best = 0;
  private gameOverTimer = 0; // seconds since death, gates restart
  private groundScroll = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('FlapFakeBird: 2D canvas context is not available.');
    }
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', this.resize);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('keydown', this.onKeyDown);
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
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('keydown', this.onKeyDown);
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

  /* --------------------------- Input ---------------------------------- */

  private onPointerDown = (event: PointerEvent): void => {
    event.preventDefault(); // suppress mobile double-tap zoom / synthetic click
    this.flap();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' && event.code !== 'ArrowUp') return;
    event.preventDefault(); // stop Space from scrolling the page
    if (event.repeat) return; // one press = one flap, even when held
    this.flap();
  };

  /** The single player verb. Behaves per phase: starts the game from the ready
   * screen, flaps while playing, and restarts (after a short cooldown) on the
   * game-over screen — so death-to-play is genuinely one tap. */
  private flap(): void {
    switch (this.phase) {
      case 'ready':
        this.phase = 'playing';
        this.birdVy = FLAP_VELOCITY;
        break;
      case 'playing':
        this.birdVy = FLAP_VELOCITY;
        break;
      case 'gameover':
        if (this.gameOverTimer >= RESTART_COOLDOWN) {
          this.reset();
          this.phase = 'playing';
          this.birdVy = FLAP_VELOCITY;
        }
        break;
    }
  }

  /** Return to a fresh ready state. Keeps the session best and cosmetic scroll. */
  private reset(): void {
    this.phase = 'ready';
    this.birdY = READY_BASE_Y;
    this.birdVy = 0;
    this.pipes = [];
    this.score = 0;
    this.gameOverTimer = 0;
  }

  /* --------------------------- Simulation ----------------------------- */

  private update(dt: number): void {
    this.elapsed += dt;
    switch (this.phase) {
      case 'ready':
        // Gentle hover so the screen feels alive before the first flap.
        this.birdY = READY_BASE_Y + Math.sin(this.elapsed * 4) * 7;
        this.groundScroll =
          (this.groundScroll + BASE_PIPE_SPEED * dt) % GROUND_TILE;
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'gameover':
        // Let the bird drop to the ground for a bit of death weight.
        this.gameOverTimer += dt;
        if (this.birdY < PLAY_HEIGHT - BIRD_RADIUS) {
          this.birdVy = Math.min(this.birdVy + GRAVITY * dt, MAX_FALL_SPEED);
          this.birdY = Math.min(
            this.birdY + this.birdVy * dt,
            PLAY_HEIGHT - BIRD_RADIUS,
          );
        }
        break;
    }
  }

  private updatePlaying(dt: number): void {
    const speed = this.currentSpeed();

    // Bird physics — pure delta-time integration.
    this.birdVy = Math.min(this.birdVy + GRAVITY * dt, MAX_FALL_SPEED);
    this.birdY += this.birdVy * dt;

    this.groundScroll = (this.groundScroll + speed * dt) % GROUND_TILE;

    // Scroll pipes left.
    for (const pipe of this.pipes) {
      pipe.x -= speed * dt;
    }

    // Spawn the next pair at a fixed spacing for a steady, readable rhythm.
    const last = this.pipes[this.pipes.length - 1];
    if (!last || last.x <= LOGICAL_WIDTH - PIPE_SPACING) {
      this.spawnPipe(last ? last.x + PIPE_SPACING : LOGICAL_WIDTH + 80);
    }

    // Recycle pipes that have fully exited the left edge.
    if (this.pipes.length > 0 && this.pipes[0].x + PIPE_WIDTH < 0) {
      this.pipes.shift();
    }

    // Score: one point per pair the bird fully clears.
    for (const pipe of this.pipes) {
      if (!pipe.scored && pipe.x + PIPE_WIDTH < BIRD_X) {
        pipe.scored = true;
        this.score += 1;
        if (this.score > this.best) this.best = this.score;
      }
    }

    if (this.hasCollision()) {
      this.phase = 'gameover';
      this.gameOverTimer = 0;
    }
  }

  /** Pipe speed ramps with score up to a cap. */
  private currentSpeed(): number {
    return Math.min(
      BASE_PIPE_SPEED + this.score * SPEED_GAIN_PER_POINT,
      MAX_PIPE_SPEED,
    );
  }

  /** Gap tightens with score down to a floor (snapshotted per pipe at spawn). */
  private currentGap(): number {
    return Math.max(
      BASE_PIPE_GAP - this.score * GAP_TIGHTEN_PER_POINT,
      MIN_PIPE_GAP,
    );
  }

  private spawnPipe(x: number): void {
    const gap = this.currentGap();
    const minCenter = GAP_MARGIN + gap / 2;
    const maxCenter = PLAY_HEIGHT - GAP_MARGIN - gap / 2;
    const gapCenter = minCenter + Math.random() * (maxCenter - minCenter);
    this.pipes.push({ x, gapCenter, gap, scored: false });
  }

  /** Circle-vs-rect against both pipe bodies, plus the ground and ceiling. */
  private hasCollision(): boolean {
    const r = BIRD_HITBOX_RADIUS;
    if (this.birdY + r >= PLAY_HEIGHT) return true; // ground
    if (this.birdY - r <= 0) return true; // ceiling

    for (const pipe of this.pipes) {
      // Skip pipes the bird isn't horizontally near.
      if (pipe.x > BIRD_X + r || pipe.x + PIPE_WIDTH < BIRD_X - r) continue;
      const gapTop = pipe.gapCenter - pipe.gap / 2;
      const gapBottom = pipe.gapCenter + pipe.gap / 2;
      if (
        circleIntersectsRect(BIRD_X, this.birdY, r, pipe.x, 0, PIPE_WIDTH, gapTop) ||
        circleIntersectsRect(
          BIRD_X,
          this.birdY,
          r,
          pipe.x,
          gapBottom,
          PIPE_WIDTH,
          PLAY_HEIGHT - gapBottom,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /* --------------------------- Rendering ------------------------------ */

  private render(): void {
    const ctx = this.ctx;
    this.drawBackground(ctx);
    for (const pipe of this.pipes) this.drawPipe(ctx, pipe);
    this.drawGround(ctx);
    this.drawBird(ctx);
    this.drawHud(ctx);
  }

  private drawBackground(ctx: CanvasRenderingContext2D): void {
    const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    sky.addColorStop(0, '#4ec0ca');
    sky.addColorStop(1, '#9be7ec');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  private drawPipe(ctx: CanvasRenderingContext2D, pipe: Pipe): void {
    const gapTop = pipe.gapCenter - pipe.gap / 2;
    const gapBottom = pipe.gapCenter + pipe.gap / 2;
    this.drawPipeBody(ctx, pipe.x, 0, gapTop, true);
    this.drawPipeBody(ctx, pipe.x, gapBottom, PLAY_HEIGHT - gapBottom, false);
  }

  /** One pipe segment with a shaded body and a capped mouth at the gap edge. */
  private drawPipeBody(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    height: number,
    isTop: boolean,
  ): void {
    if (height <= 0) return;

    // Body with a left highlight → right shadow gradient for a tube look.
    const body = ctx.createLinearGradient(x, 0, x + PIPE_WIDTH, 0);
    body.addColorStop(0, '#69c44f');
    body.addColorStop(0.35, '#58b545');
    body.addColorStop(1, '#3f8a2f');
    ctx.fillStyle = body;
    ctx.fillRect(x, y, PIPE_WIDTH, height);

    // Cap (the wider lip at the gap-facing end).
    const capY = isTop ? y + height - PIPE_CAP_HEIGHT : y;
    const capX = x - PIPE_CAP_OVERHANG;
    const capW = PIPE_WIDTH + PIPE_CAP_OVERHANG * 2;
    const cap = ctx.createLinearGradient(capX, 0, capX + capW, 0);
    cap.addColorStop(0, '#74d65a');
    cap.addColorStop(0.4, '#5fbf49');
    cap.addColorStop(1, '#3f8a2f');
    ctx.fillStyle = cap;
    ctx.fillRect(capX, capY, capW, PIPE_CAP_HEIGHT);

    ctx.strokeStyle = 'rgba(33, 84, 24, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, PIPE_WIDTH, height);
    ctx.strokeRect(capX, capY, capW, PIPE_CAP_HEIGHT);
  }

  private drawGround(ctx: CanvasRenderingContext2D): void {
    const top = PLAY_HEIGHT;
    ctx.fillStyle = '#ded895';
    ctx.fillRect(0, top, LOGICAL_WIDTH, GROUND_HEIGHT);

    // Scrolling stripes convey forward motion.
    ctx.fillStyle = '#cfc97f';
    for (let x = -GROUND_TILE; x < LOGICAL_WIDTH + GROUND_TILE; x += GROUND_TILE) {
      ctx.fillRect(x - this.groundScroll, top + 14, GROUND_TILE / 2, GROUND_HEIGHT);
    }

    // Green lip along the top edge.
    ctx.fillStyle = '#5ee270';
    ctx.fillRect(0, top, LOGICAL_WIDTH, 12);
    ctx.fillStyle = '#4cc95f';
    ctx.fillRect(0, top + 10, LOGICAL_WIDTH, 3);
  }

  private drawBird(ctx: CanvasRenderingContext2D): void {
    // Tilt with vertical velocity: nose up on a flap, diving as it falls.
    const angle = Math.max(-0.5, Math.min(1.4, this.birdVy / 420));
    // Wings beat faster while flying than on the ready screen.
    const flap = Math.sin(this.elapsed * (this.phase === 'playing' ? 22 : 8));

    ctx.save();
    ctx.translate(BIRD_X, this.birdY);
    ctx.rotate(angle);

    // Body.
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#c98a00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, BIRD_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Belly highlight.
    ctx.fillStyle = '#fff0b0';
    ctx.beginPath();
    ctx.arc(-2, 4, BIRD_RADIUS * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Wing (animates up/down).
    ctx.fillStyle = '#f7b500';
    ctx.strokeStyle = '#c98a00';
    ctx.beginPath();
    ctx.ellipse(-3, 1 + flap * 3, 7, 4.5, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eye.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(6, -5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(7.4, -5, 2, 0, Math.PI * 2);
    ctx.fill();

    // Beak.
    ctx.fillStyle = '#ff8c1a';
    ctx.strokeStyle = '#d96f0a';
    ctx.beginPath();
    ctx.moveTo(11, -2);
    ctx.lineTo(20, 1);
    ctx.lineTo(11, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawHud(ctx: CanvasRenderingContext2D): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (this.phase === 'playing') {
      this.drawScore(ctx, this.score, LOGICAL_WIDTH / 2, 88, 44);
      return;
    }

    if (this.phase === 'ready') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 4;
      ctx.font = 'bold 38px system-ui, sans-serif';
      ctx.strokeText('FlapFakeBird', LOGICAL_WIDTH / 2, 150);
      ctx.fillText('FlapFakeBird', LOGICAL_WIDTH / 2, 150);

      const pulse = 0.55 + 0.45 * Math.sin(this.elapsed * 3);
      ctx.globalAlpha = pulse;
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText('Tap · Click · Space to flap', LOGICAL_WIDTH / 2, PLAY_HEIGHT * 0.66);
      ctx.globalAlpha = 1;
      return;
    }

    // game over
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 4;
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.strokeText('Game Over', LOGICAL_WIDTH / 2, 210);
    ctx.fillText('Game Over', LOGICAL_WIDTH / 2, 210);

    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`Score  ${this.score}`, LOGICAL_WIDTH / 2, 280);
    ctx.fillText(`Best  ${this.best}`, LOGICAL_WIDTH / 2, 314);

    // Prompt fades in once the restart cooldown has elapsed.
    if (this.gameOverTimer >= RESTART_COOLDOWN) {
      const pulse = 0.55 + 0.45 * Math.sin(this.elapsed * 4);
      ctx.globalAlpha = pulse;
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText('Tap to play again', LOGICAL_WIDTH / 2, 380);
      ctx.globalAlpha = 1;
    }
  }

  /** Bold, outlined score readout (classic arcade look). */
  private drawScore(
    ctx: CanvasRenderingContext2D,
    value: number,
    x: number,
    y: number,
    size: number,
  ): void {
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillStyle = '#ffffff';
    ctx.strokeText(String(value), x, y);
    ctx.fillText(String(value), x, y);
  }
}

/** True if a circle overlaps an axis-aligned rectangle. */
function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const nearestX = Math.max(rx, Math.min(cx, rx + rw));
  const nearestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < r * r;
}
