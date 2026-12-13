import { DIRECTOR_CONFIG } from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import { Ball } from '../entities/Ball';
import { Brick } from '../entities/Brick';
import { Paddle } from '../entities/Paddle';
import type { PowerUp } from '../entities/PowerUp';
import { MinimalRenderer } from '../render/MinimalRenderer';
import { ArenaModifierSystem } from '../systems/ArenaModifierSystem';
import { AudioSystem } from '../systems/AudioSystem';
import { CollisionSystem } from '../systems/CollisionSystem';
import { JuiceSystem } from '../systems/JuiceSystem';
import { LevelDirector, type GeneratedStage } from '../systems/LevelDirector';
import { PowerUpSystem } from '../systems/PowerUpSystem';
import { EventBus } from './EventBus';
import { InputManager } from './InputManager';
import type { GameState, GlobalBuffs, HudSnapshot } from './types';

const HIGH_SCORE_KEY = 'mono_break_high_score_v1';

interface PendingBurstVolley {
  remainingWaves: number;
  timer: number;
  angles: number[];
}

export class GameEngine {
  public readonly bus = new EventBus();
  public timeScale = 1;

  private state: GameState = 'TITLE';
  private stageNumber = 1; // 無限遞增關卡編號（1, 2, 3, ... 上不封頂）
  private currentStage!: GeneratedStage;
  private score = 0;
  private highScore = 0;
  private combo = 0;
  private lifeHitCount = 0; // 同一條命內的檔板擊打次數（上限 5 層，掉命重置）
  private lives: number = GAME_CONFIG.rules.startingLives;

  // 全局永久增益：跨關卡、跨生命持續累積，直到開新局才重置
  private buffs: GlobalBuffs = {
    pierceCount: 0,
    spreadCount: 1,
    burstCount: 1,
  };

  private paddle: Paddle;
  private balls: Ball[] = [];
  private pendingBursts: PendingBurstVolley[] = [];
  private bricks: Brick[] = [];

  private input: InputManager;
  private director: LevelDirector;
  private arena: ArenaModifierSystem;
  private collision: CollisionSystem;
  private juice: JuiceSystem;
  private audio: AudioSystem;
  private powerUps: PowerUpSystem;
  private renderer: MinimalRenderer;

  private rafId = 0;
  private lastTimestamp = 0;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.onHudUpdate = onHudUpdate;
    this.highScore = this.loadHighScore();

    this.paddle = new Paddle();
    this.balls = [new Ball(this.paddle, 0)];

    this.director = new LevelDirector();
    this.arena = new ArenaModifierSystem(this.bus);
    this.collision = new CollisionSystem(this.bus);
    this.juice = new JuiceSystem(this.bus);
    this.audio = new AudioSystem(this.bus);
    this.powerUps = new PowerUpSystem(this.bus);
    this.renderer = new MinimalRenderer(canvas);

    this.input = new InputManager(canvas, {
      onLaunch: () => this.handlePrimaryAction(),
      onTogglePause: () => this.togglePause(),
      onRestart: () => {
        if (this.state !== 'TITLE') {
          this.startNewGame();
        }
      },
      onToggleMute: () => this.toggleMute(),
    });

    this.bus.on('PADDLE_HIT', ({ ball }) => {
      if (this.lifeHitCount < GAME_CONFIG.ball.maxSpeedStacks) {
        this.lifeHitCount += 1;
      }
      ball.setSpeed(this.getSpeedForHitCount(this.lifeHitCount));
      ball.rechargePierce(this.buffs.pierceCount);

      if (GAME_CONFIG.rules.comboResetOnPaddleHit && this.combo > 0) {
        this.combo = 0;
        this.bus.emit('SCORE_CHANGED', { score: this.score, combo: this.combo });
      }
      this.emitHud();
    });

    this.loadStage(1);
    this.emitHud();
    this.startLoop();
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.score = 0;
    this.combo = 0;
    this.lifeHitCount = 0;
    this.lives = GAME_CONFIG.rules.startingLives;
    this.buffs = {
      pierceCount: 0,
      spreadCount: 1,
      burstCount: 1,
    };
    this.pendingBursts = [];
    this.juice.clear();
    this.powerUps.clear();
    this.arena.clearTransient();
    this.loadStage(1);
    this.setState('PLAYING');
  }

  public nextStage(): void {
    this.audio.unlock();
    this.combo = 0;
    this.pendingBursts = [];
    this.juice.clear();
    this.powerUps.clear();
    this.arena.clearTransient();
    this.loadStage(this.stageNumber + 1);
    this.setState('PLAYING');
  }

  public togglePause(): void {
    if (this.state === 'PLAYING') {
      this.setState('PAUSED');
    } else if (this.state === 'PAUSED') {
      this.setState('PLAYING');
    }
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud();
  }

  public handlePrimaryAction(): void {
    this.audio.unlock();
    if (this.state === 'TITLE' || this.state === 'GAME_OVER' || this.state === 'VICTORY') {
      this.startNewGame();
      return;
    }
    if (this.state === 'STAGE_CLEAR') {
      this.nextStage();
      return;
    }
    if (this.state === 'PAUSED') {
      this.togglePause();
      return;
    }
    if (this.state === 'PLAYING') {
      const stuckBall = this.balls.find((b) => b.stuckToPaddle);
      if (stuckBall) {
        this.launchFromPaddle(stuckBall);
      }
    }
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.input.destroy();
    this.bus.clear();
  }

  private launchFromPaddle(leadBall: Ball): void {
    const spreadCount = Math.max(1, this.buffs.spreadCount);
    const burstCount = Math.max(1, this.buffs.burstCount);
    const baseAngle = leadBall.getAimAngleRad();
    const desiredSpread = (GAME_CONFIG.ball.launchSpreadDeg * Math.PI) / 180;
    const maxTotalArc = (108 * Math.PI) / 180;
    const stepRad = spreadCount > 1 ? Math.min(desiredSpread, maxTotalArc / (spreadCount - 1)) : 0;
    const speed = this.getSpeedForHitCount(this.lifeHitCount);

    const angles: number[] = [];
    for (let i = 0; i < spreadCount; i++) {
      const offset = (i - (spreadCount - 1) / 2) * stepRad;
      const clamped = Math.max(-Math.PI + 0.36, Math.min(-0.36, baseAngle + offset));
      angles.push(clamped);
    }

    leadBall.speed = speed;
    leadBall.launchAtAngle(angles[0], this.buffs.pierceCount);
    this.bus.emit('BALL_LAUNCHED', { ball: leadBall });

    for (let i = 1; i < angles.length; i++) {
      this.spawnLaunchedBall(angles[i], speed);
    }

    if (burstCount > 1) {
      this.pendingBursts.push({
        remainingWaves: burstCount - 1,
        timer: GAME_CONFIG.ball.burstIntervalSec,
        angles,
      });
    }
  }

  private spawnLaunchedBall(angleRad: number, speed: number): Ball | null {
    if (this.balls.length >= GAME_CONFIG.ball.maxActiveBalls) {
      return null;
    }
    const ball = new Ball(this.paddle, this.stageNumber - 1);
    ball.resetOnPaddle(this.paddle, this.stageNumber - 1, speed);
    ball.launchAtAngle(angleRad, this.buffs.pierceCount);
    this.balls.push(ball);
    return ball;
  }

  private updatePendingBursts(dt: number): void {
    if (this.pendingBursts.length === 0) return;

    const speed = this.getSpeedForHitCount(this.lifeHitCount);
    for (let i = this.pendingBursts.length - 1; i >= 0; i--) {
      const volley = this.pendingBursts[i];
      volley.timer -= dt;
      if (volley.timer > 0) continue;

      let firstSpawned: Ball | null = null;
      for (const angle of volley.angles) {
        const spawned = this.spawnLaunchedBall(angle, speed);
        if (!firstSpawned && spawned) {
          firstSpawned = spawned;
        }
      }
      if (firstSpawned) {
        this.bus.emit('BALL_LAUNCHED', { ball: firstSpawned });
      }

      volley.remainingWaves -= 1;
      if (volley.remainingWaves <= 0) {
        this.pendingBursts.splice(i, 1);
      } else {
        volley.timer = GAME_CONFIG.ball.burstIntervalSec;
      }
    }
  }

  private applyPowerUp(item: PowerUp): { lives: number; buffs: GlobalBuffs } {
    if (item.type === 'extra_life') {
      this.lives += 1;
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'pierce') {
      this.buffs.pierceCount += 1;
      for (const ball of this.balls) {
        if (!ball.stuckToPaddle) {
          ball.remainingPierce += 1;
        }
      }
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'spread_ball') {
      this.buffs.spreadCount += 1;
      if (this.balls.some((b) => !b.stuckToPaddle)) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.65;
        this.spawnLaunchedBall(angle, this.getSpeedForHitCount(this.lifeHitCount));
      }
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'burst_ball') {
      this.buffs.burstCount += 1;
      if (this.balls.some((b) => !b.stuckToPaddle)) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.25;
        const speed = this.getSpeedForHitCount(this.lifeHitCount);
        const first = this.spawnLaunchedBall(angle, speed);
        if (first) {
          this.bus.emit('BALL_LAUNCHED', { ball: first });
        }
        this.pendingBursts.push({
          remainingWaves: 1,
          timer: GAME_CONFIG.ball.burstIntervalSec,
          angles: [angle],
        });
      }
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    return { lives: this.lives, buffs: { ...this.buffs } };
  }

  private loadStage(stageNumber: number): void {
    this.stageNumber = stageNumber;
    this.currentStage = this.director.generateStage(stageNumber);
    this.paddle.reset();

    const ball = new Ball(this.paddle, stageNumber - 1);
    ball.resetOnPaddle(this.paddle, stageNumber - 1, this.getSpeedForHitCount(this.lifeHitCount));
    this.balls = [ball];
    this.bricks = this.currentStage.bricks;

    this.arena.configure(
      this.currentStage.modifiers,
      stageNumber,
      this.currentStage.maxBrickHp
    );
  }

  private getSpeedForHitCount(hits: number): number {
    const cappedHits = Math.min(GAME_CONFIG.ball.maxSpeedStacks, Math.max(0, hits));
    const raw =
      GAME_CONFIG.ball.baseSpeed * Math.pow(GAME_CONFIG.ball.hitSpeedMultiplier, cappedHits);
    return Math.min(GAME_CONFIG.ball.maxSpeed, raw);
  }

  private scoreBrokenBrick = (brick: Brick): { points: number; combo: number } => {
    this.combo = Math.min(GAME_CONFIG.rules.maxComboMultiplier, this.combo + 1);
    const points = brick.score * this.combo;
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.saveHighScore(this.highScore);
    }
    this.bus.emit('SCORE_CHANGED', { score: this.score, combo: this.combo });
    this.emitHud();
    return { points, combo: this.combo };
  };

  private hasStageCleared(): boolean {
    // 不可破壞鋼牆不算清關目標，所有可破壞磚塊歸零即過關！
    return this.bricks.every((b) => !b.alive || b.indestructible);
  }

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;

      this.update(rawDt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(rawDt: number): void {
    if (this.state !== 'PAUSED') {
      this.juice.update(rawDt);
    }

    if (this.state !== 'PLAYING') {
      if (this.state === 'TITLE') {
        for (const b of this.bricks) b.update(rawDt);
      }
      return;
    }

    const dt = rawDt * this.timeScale;
    const inHitStop = this.juice.consumeHitStop(rawDt);
    for (const b of this.bricks) b.update(dt);

    if (inHitStop) return;

    this.paddle.update(dt, this.input);
    this.updatePendingBursts(dt);

    // 場地動態機關（護盾、傳送門、倒數下壓、連鎖爆炸）
    this.arena.update(dt, this.bricks, this.scoreBrokenBrick, () => this.handleWallBreach());
    if (this.state !== 'PLAYING') return;

    if (this.hasStageCleared()) {
      this.handleStageCleared();
      return;
    }

    // 掉落道具更新（生命無上限 + 全局永久技能）
    this.powerUps.update(dt, this.paddle, (item) => this.applyPowerUp(item));

    // 多球物理更新 + 各自子步防穿牆
    let lastLostX = this.paddle.x;

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      ball.recordTrail();

      const stepDistance = ball.stuckToPaddle ? 0 : ball.speed * dt;
      const subSteps = Math.min(24, Math.max(1, Math.ceil(stepDistance / (ball.radius * 0.7))));
      const subDt = dt / subSteps;

      let removed = false;
      for (let step = 0; step < subSteps; step++) {
        ball.update(subDt, this.paddle);
        this.arena.resolveBallInteractions(ball);

        const outcome = this.collision.resolve(
          ball,
          this.paddle,
          this.bricks,
          this.scoreBrokenBrick
        );

        if (outcome.ballLost) {
          lastLostX = ball.x;
          this.balls.splice(i, 1);
          removed = true;
          break;
        }

        if (outcome.brickBrokenCount > 0 && this.hasStageCleared()) {
          this.handleStageCleared();
          return;
        }
      }

      if (removed) continue;
    }

    if (this.balls.length === 0 && this.pendingBursts.length === 0) {
      this.handleLifeLost(lastLostX);
    }
  }

  private handleWallBreach(): void {
    this.lives -= 1;
    this.combo = 0;
    this.bus.emit('WALL_BREACHED', { remainingLives: this.lives });
    if (this.lives <= 0) {
      this.bus.emit('GAME_OVER', { score: this.score, highScore: this.highScore });
      this.setState('GAME_OVER');
    } else {
      this.emitHud();
    }
  }

  private handleLifeLost(lostX: number): void {
    this.lives -= 1;
    this.combo = 0;
    this.lifeHitCount = 0; // 掉命時球速重置，全局技能 buffs 完整保留
    this.pendingBursts = [];
    this.powerUps.clear();
    this.bus.emit('LIFE_LOST', {
      remainingLives: this.lives,
      x: lostX,
      y: GAME_CONFIG.world.height - 16,
    });

    if (this.lives <= 0) {
      this.bus.emit('GAME_OVER', { score: this.score, highScore: this.highScore });
      this.setState('GAME_OVER');
    } else {
      const fresh = new Ball(this.paddle, this.stageNumber - 1);
      fresh.resetOnPaddle(this.paddle, this.stageNumber - 1, GAME_CONFIG.ball.baseSpeed);
      this.balls = [fresh];
      this.emitHud();
    }
  }

  private handleStageCleared(): void {
    this.bus.emit('STAGE_CLEARED', { stageIndex: this.stageNumber - 1, score: this.score });
    this.setState('STAGE_CLEAR');
  }

  private render(): void {
    const modTags = this.currentStage.modifiers
      .map((id) => DIRECTOR_CONFIG.modifiers[id].label)
      .join(' · ');
    const stageStr = String(this.stageNumber).padStart(2, '0');
    const stageLabel = modTags
      ? `STAGE ${stageStr} · ${this.currentStage.name} · THREAT ${this.currentStage.difficultyScore} · ${modTags}`
      : `STAGE ${stageStr} · ${this.currentStage.name} · THREAT ${this.currentStage.difficultyScore}`;

    this.renderer.render({
      paddle: this.paddle,
      balls: this.balls,
      bricks: this.bricks,
      powerUps: this.powerUps.items,
      arena: this.arena,
      juice: this.juice,
      buffs: this.buffs,
      stageLabel,
    });
  }

  private setState(next: GameState): void {
    const prev = this.state;
    this.state = next;
    this.bus.emit('STATE_CHANGED', { from: prev, to: next });
    this.emitHud();
  }

  private emitHud(): void {
    const currentSpeed = this.getSpeedForHitCount(this.lifeHitCount);
    this.onHudUpdate({
      state: this.state,
      stageNumber: this.stageNumber,
      stageName: this.currentStage.name,
      stageSubtitle: this.currentStage.subtitle,
      stageDifficulty: this.currentStage.difficultyScore,
      stageModifiers: [...this.currentStage.modifiers],
      stageMaxBrickHp: this.currentStage.maxBrickHp,
      score: this.score,
      highScore: this.highScore,
      combo: Math.max(1, this.combo),
      speedMultiplier: currentSpeed / GAME_CONFIG.ball.baseSpeed,
      lifeHitCount: this.lifeHitCount,
      maxSpeedStacks: GAME_CONFIG.ball.maxSpeedStacks,
      buffs: { ...this.buffs },
      lives: this.lives,
      muted: this.audio.muted,
    });
  }

  private loadHighScore(): number {
    try {
      const raw = localStorage.getItem(HIGH_SCORE_KEY);
      return raw ? Math.max(0, Number.parseInt(raw, 10) || 0) : 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(value: number): void {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(value));
    } catch {
      // 忽略無痕模式儲存限制
    }
  }
}
