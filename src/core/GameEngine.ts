import {
  DIRECTOR_CONFIG,
  type ArenaModifierId,
  type HazardBrickId,
} from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import { Ball } from '../entities/Ball';
import { Brick, type BrickKind } from '../entities/Brick';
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
import type {
  BrickCompositionEntry,
  GameState,
  GlobalBuffs,
  HazardLevelMap,
  HudSnapshot,
  ModifierLevelMap,
  UnlockRollAward,
} from './types';

const HIGH_SCORE_KEY = 'mono_break_high_score_v1';

interface PendingBurstVolley {
  remainingWaves: number;
  timer: number;
  angles: number[];
}

interface StageEntrySnapshot {
  stageNumber: number;
  lives: number;
  score: number;
  buffs: GlobalBuffs;
  stageBlueprint: GeneratedStage;
}

const BRICK_KIND_LABELS: Record<BrickKind, string> = {
  normal: '一般／重裝磚',
  mystery: '? 神秘技能磚',
  bomb: '炸藥連鎖磚',
  indestructible: '不可破壞磚',
  shield_brick: '護盾磚',
  blackhole_brick: '黑洞磚',
  sacrifice_brick: '祭品磚',
  warden_brick: '護衛磚',
};

export class GameEngine {
  public readonly bus = new EventBus();
  public timeScale = 1;

  private state: GameState = 'TITLE';
  private stageNumber = 1;
  private challengeLevel: number = DIRECTOR_CONFIG.initialChallengeLevel;
  private modifierLevels: ModifierLevelMap = {};
  private hazardLevels: HazardLevelMap = {};
  private currentStage!: GeneratedStage;
  private pendingUnlock: UnlockRollAward | null = null;
  private entrySnapshot: StageEntrySnapshot | null = null;

  private score = 0;
  private highScore = 0;
  private combo = 0;
  private lifeHitCount = 0;
  private lives: number = GAME_CONFIG.rules.startingLives;

  private buffs: GlobalBuffs = {
    pierceCount: 0,
    spreadCount: 1,
    burstCount: 1,
    maxBounces: GAME_CONFIG.ball.initialMaxBounces,
    paddleWidth: GAME_CONFIG.paddle.width,
    ghostLevel: 0,
    assassinateLevel: 0,
    silenceLevel: 0,
  };

  // 幽靈狀態計時器 & 單命暗殺/沉默擊殺計數（掉命歸零）
  private ghostCooldownTimer = 0;
  private ghostActiveTimer = 0;
  private assassinateKillCounter = 0;
  private silenceKillCounter = 0;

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
    this.powerUps = new PowerUpSystem(this.bus, () => this.buffs);
    this.renderer = new MinimalRenderer(canvas);

    this.input = new InputManager(canvas, {
      onLaunch: () => this.handlePrimaryAction(),
      onTogglePause: () => this.togglePause(),
      onRestart: () => {
        if (this.state !== 'TITLE') {
          this.retryCurrentStage();
        }
      },
      onToggleMute: () => this.toggleMute(),
    });

    this.bus.on('PADDLE_HIT', ({ ball }) => {
      if (this.lifeHitCount < GAME_CONFIG.ball.maxSpeedStacks) {
        this.lifeHitCount += 1;
      }
      ball.setSpeed(this.getSpeedForHitCount(this.lifeHitCount));
      ball.rechargeOnPaddle(this.buffs.pierceCount, this.buffs.maxBounces);

      if (GAME_CONFIG.rules.comboResetOnPaddleHit && this.combo > 0) {
        this.combo = 0;
        this.bus.emit('SCORE_CHANGED', { score: this.score, combo: this.combo });
      }
      this.emitHud();
    });

    // 單命內累計擊殺：驅動「暗殺」與「沉默」被動技能
    this.bus.on('BRICK_BROKEN', () => {
      this.onBrickDestroyedInLife();
    });

    this.prepareStage(1, DIRECTOR_CONFIG.initialChallengeLevel, false);
    this.emitHud();
    this.startLoop();
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.score = 0;
    this.combo = 0;
    this.lifeHitCount = 0;
    this.lives = GAME_CONFIG.rules.startingLives;
    this.modifierLevels = {};
    this.hazardLevels = {};
    this.pendingUnlock = null;
    this.buffs = {
      pierceCount: 0,
      spreadCount: 1,
      burstCount: 1,
      maxBounces: GAME_CONFIG.ball.initialMaxBounces,
      paddleWidth: GAME_CONFIG.paddle.width,
      ghostLevel: 0,
      assassinateLevel: 0,
      silenceLevel: 0,
    };
    this.ghostCooldownTimer = 0;
    this.ghostActiveTimer = 0;
    this.assassinateKillCounter = 0;
    this.silenceKillCounter = 0;
    this.pendingBursts = [];
    this.juice.clear();
    this.powerUps.clear();
    this.arena.clearTransient();

    this.prepareStage(1, DIRECTOR_CONFIG.initialChallengeLevel, true);
    this.setState('PLAYING');
  }

  /**
   * 死亡後以「首次進入該關卡時的全盛狀態 + 原關卡佈局參數」重新挑戰本關！
   */
  public retryCurrentStage(): void {
    if (!this.entrySnapshot) {
      this.startNewGame();
      return;
    }

    this.audio.unlock();
    const snap = this.entrySnapshot;
    this.stageNumber = snap.stageNumber;
    this.lives = snap.lives;
    this.score = snap.score;
    this.buffs = { ...snap.buffs };
    this.combo = 0;
    this.lifeHitCount = 0;
    this.assassinateKillCounter = 0;
    this.silenceKillCounter = 0;
    this.ghostActiveTimer = 0;
    this.ghostCooldownTimer =
      this.buffs.ghostLevel > 0
        ? GAME_CONFIG.skills.ghostCooldownByLevel[this.buffs.ghostLevel - 1]
        : 0;
    this.pendingUnlock = null;
    this.pendingBursts = [];
    this.juice.clear();
    this.powerUps.clear();
    this.arena.clearTransient();

    this.currentStage = snap.stageBlueprint;
    this.challengeLevel = snap.stageBlueprint.challengeLevel;
    this.modifierLevels = { ...snap.stageBlueprint.modifierLevels };
    this.hazardLevels = { ...snap.stageBlueprint.hazardLevels };

    this.paddle.reset(this.buffs.paddleWidth);
    const freshBall = new Ball(this.paddle, this.stageNumber - 1);
    freshBall.resetOnPaddle(this.paddle, this.stageNumber - 1, GAME_CONFIG.ball.baseSpeed);
    this.balls = [freshBall];
    this.bricks = this.director.cloneStageBricks(snap.stageBlueprint);

    this.arena.configure(
      this.currentStage.modifierLevels,
      this.stageNumber,
      this.currentStage.maxBrickHp
    );
    this.setState('PLAYING');
  }

  public nextStage(): void {
    this.audio.unlock();
    this.combo = 0;
    this.pendingBursts = [];
    this.juice.clear();
    this.powerUps.clear();
    this.arena.clearTransient();

    const nextStageNum = this.stageNumber + 1;
    const nextChallenge = DIRECTOR_CONFIG.rollNextChallengeLevel(this.challengeLevel);

    // 檢查是否觸發每 3 關的永久雙軌解鎖抽取（Stage 3, 6, 9...）
    const unlock = this.director.rollStageUnlocks(
      nextStageNum,
      this.modifierLevels,
      this.hazardLevels
    );

    if (unlock) {
      if (unlock.modifierUnlock) {
        this.modifierLevels[unlock.modifierUnlock.id] = unlock.modifierUnlock.newLevel;
      }
      if (unlock.hazardUnlock) {
        this.hazardLevels[unlock.hazardUnlock.id] = unlock.hazardUnlock.newLevel;
      }
      this.pendingUnlock = unlock;
      this.prepareStage(nextStageNum, nextChallenge, true);
      this.setState('UNLOCK_ROLL');
      return;
    }

    this.pendingUnlock = null;
    this.prepareStage(nextStageNum, nextChallenge, true);
    this.setState('PLAYING');
  }

  public confirmUnlockAndPlay(): void {
    if (this.state !== 'UNLOCK_ROLL') return;
    this.audio.unlock();
    this.pendingUnlock = null;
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
    if (this.state === 'TITLE' || this.state === 'VICTORY') {
      this.startNewGame();
      return;
    }
    if (this.state === 'GAME_OVER') {
      this.retryCurrentStage();
      return;
    }
    if (this.state === 'STAGE_CLEAR') {
      this.nextStage();
      return;
    }
    if (this.state === 'UNLOCK_ROLL') {
      this.confirmUnlockAndPlay();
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

  private prepareStage(stageNumber: number, challengeLevel: number, captureSnapshot: boolean): void {
    this.stageNumber = stageNumber;
    this.challengeLevel = challengeLevel;
    this.currentStage = this.director.generateStage({
      stageNumber,
      challengeLevel,
      modifierLevels: this.modifierLevels,
      hazardLevels: this.hazardLevels,
    });

    this.paddle.reset(this.buffs.paddleWidth);
    const ball = new Ball(this.paddle, stageNumber - 1);
    ball.resetOnPaddle(this.paddle, stageNumber - 1, this.getSpeedForHitCount(this.lifeHitCount));
    this.balls = [ball];
    this.bricks = this.director.cloneStageBricks(this.currentStage);

    this.arena.configure(
      this.currentStage.modifierLevels,
      stageNumber,
      this.currentStage.maxBrickHp
    );

    if (captureSnapshot) {
      this.entrySnapshot = {
        stageNumber,
        lives: this.lives,
        score: this.score,
        buffs: { ...this.buffs },
        stageBlueprint: this.currentStage,
      };
    }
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
    leadBall.launchAtAngle(angles[0], this.buffs.pierceCount, this.buffs.maxBounces);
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
    ball.launchAtAngle(angleRad, this.buffs.pierceCount, this.buffs.maxBounces);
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
      this.buffs.spreadCount = Math.min(
        GAME_CONFIG.ball.maxSpreadCount,
        this.buffs.spreadCount + 1
      );
      if (this.balls.some((b) => !b.stuckToPaddle)) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.65;
        this.spawnLaunchedBall(angle, this.getSpeedForHitCount(this.lifeHitCount));
      }
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'burst_ball') {
      this.buffs.burstCount = Math.min(GAME_CONFIG.ball.maxBurstCount, this.buffs.burstCount + 1);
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

    if (item.type === 'skill' && item.skillId === 'bounce_cap') {
      const step = GAME_CONFIG.ball.bounceUpgradeStep;
      this.buffs.maxBounces += step;
      for (const ball of this.balls) {
        if (!ball.stuckToPaddle) {
          ball.remainingBounces += step;
        }
      }
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'paddle_width') {
      const nextWidth = Math.min(
        Paddle.getMaxWidth(),
        Math.round(this.buffs.paddleWidth * GAME_CONFIG.paddle.widthGrowthMultiplier)
      );
      this.buffs.paddleWidth = nextWidth;
      this.paddle.setWidth(nextWidth);
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'ghost_mode') {
      const wasZero = this.buffs.ghostLevel === 0;
      this.buffs.ghostLevel = Math.min(
        GAME_CONFIG.skills.ghostMaxLevel,
        this.buffs.ghostLevel + 1
      );
      const cd = GAME_CONFIG.skills.ghostCooldownByLevel[this.buffs.ghostLevel - 1];
      if (wasZero) {
        // 首次拿到幽靈直接啟動 1 秒體驗，之後進入冷卻循環
        this.ghostActiveTimer = GAME_CONFIG.skills.ghostDurationSec;
        this.ghostCooldownTimer = cd;
        this.bus.emit('GHOST_ACTIVATED', { durationSec: this.ghostActiveTimer });
      } else {
        this.ghostCooldownTimer = Math.min(this.ghostCooldownTimer, cd);
      }
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'assassinate') {
      this.buffs.assassinateLevel = Math.min(
        GAME_CONFIG.skills.assassinateMaxLevel,
        this.buffs.assassinateLevel + 1
      );
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    if (item.type === 'skill' && item.skillId === 'silence') {
      this.buffs.silenceLevel = Math.min(
        GAME_CONFIG.skills.silenceMaxLevel,
        this.buffs.silenceLevel + 1
      );
      this.emitHud();
      return { lives: this.lives, buffs: { ...this.buffs } };
    }

    return { lives: this.lives, buffs: { ...this.buffs } };
  }

  private onBrickDestroyedInLife(): void {
    // 1. 暗殺：單命每消滅 50 / 30 / 20 個磚塊，隨機直接抹殺場上 1 顆磚塊（含不可破壞，不觸發技能）
    if (this.buffs.assassinateLevel > 0) {
      this.assassinateKillCounter += 1;
      const threshold =
        GAME_CONFIG.skills.assassinateKillsByLevel[this.buffs.assassinateLevel - 1];
      if (this.assassinateKillCounter >= threshold) {
        const aliveBricks = this.bricks.filter((b) => b.alive);
        if (aliveBricks.length > 0) {
          this.assassinateKillCounter -= threshold;
          const victim = aliveBricks[Math.floor(Math.random() * aliveBricks.length)];
          victim.assassinate();
          this.score += Math.max(200, victim.score);
          this.bus.emit('BRICK_ASSASSINATED', { brick: victim });
          this.emitHud();
        }
      }
    }

    // 2. 沉默：單命每消滅 50 / 30 / 20 個磚塊，隨機沉默場上 1 顆惡劣／特殊磚為普通磚塊
    if (this.buffs.silenceLevel > 0) {
      this.silenceKillCounter += 1;
      const threshold = GAME_CONFIG.skills.silenceKillsByLevel[this.buffs.silenceLevel - 1];
      if (this.silenceKillCounter >= threshold) {
        const hazardTargets = this.bricks.filter((b) => b.alive && b.isSilenceableHazard);
        if (hazardTargets.length > 0) {
          this.silenceKillCounter -= threshold;
          const target = hazardTargets[Math.floor(Math.random() * hazardTargets.length)];
          target.silence();
          this.bus.emit('BRICK_SILENCED', { brick: target });
          this.emitHud();
        }
      }
    }
  }

  private updateGhostTimer(dt: number): void {
    if (this.buffs.ghostLevel <= 0) return;

    const wasActive = this.ghostActiveTimer > 0;
    if (this.ghostActiveTimer > 0) {
      this.ghostActiveTimer = Math.max(0, this.ghostActiveTimer - dt);
      if (wasActive && this.ghostActiveTimer === 0) {
        this.ghostCooldownTimer =
          GAME_CONFIG.skills.ghostCooldownByLevel[this.buffs.ghostLevel - 1];
        this.emitHud();
      }
      return;
    }

    this.ghostCooldownTimer -= dt;
    if (this.ghostCooldownTimer <= 0) {
      this.ghostActiveTimer = GAME_CONFIG.skills.ghostDurationSec;
      this.bus.emit('GHOST_ACTIVATED', { durationSec: this.ghostActiveTimer });
      this.emitHud();
    }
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
      if (this.state === 'TITLE' || this.state === 'UNLOCK_ROLL') {
        for (const b of this.bricks) b.update(rawDt, false);
      }
      return;
    }

    const dt = rawDt * this.timeScale;
    const inHitStop = this.juice.consumeHitStop(rawDt);

    for (const b of this.bricks) {
      const blackholeVanished = b.update(dt, true);
      if (blackholeVanished) {
        this.scoreBrokenBrick(b);
        this.bus.emit('BLACKHOLE_VANISHED', { brick: b });
      }
    }

    if (this.hasStageCleared()) {
      this.handleStageCleared();
      return;
    }

    if (inHitStop) return;

    this.paddle.update(dt, this.input);
    this.updatePendingBursts(dt);
    this.updateGhostTimer(dt);
    const ghostActive = this.ghostActiveTimer > 0;

    // 場地動態機關（護盾、傳送門、倒數下壓、護衛蓄力、祭品復活、連鎖爆炸）
    this.arena.update(dt, this.bricks, this.scoreBrokenBrick, (instantKill) =>
      this.handleWallBreach(instantKill)
    );
    if (this.state !== 'PLAYING') return;

    if (this.hasStageCleared()) {
      this.handleStageCleared();
      return;
    }

    this.powerUps.update(dt, this.paddle, (item) => this.applyPowerUp(item));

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
        const expiredOnShield = this.arena.resolveBallInteractions(ball, ghostActive);
        if (expiredOnShield) {
          lastLostX = ball.x;
          this.balls.splice(i, 1);
          removed = true;
          break;
        }

        const outcome = this.collision.resolve(
          ball,
          this.paddle,
          this.bricks,
          this.scoreBrokenBrick,
          ghostActive
        );

        if (outcome.ballLost || outcome.ballSwallowed || outcome.ballExpired) {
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

  private handleWallBreach(instantKill: boolean): void {
    if (instantKill) {
      this.lives = 0;
      this.combo = 0;
      this.bus.emit('WALL_BREACHED', { remainingLives: 0, instantKill: true });
      this.bus.emit('GAME_OVER', { score: this.score, highScore: this.highScore });
      this.setState('GAME_OVER');
      return;
    }

    this.lives -= 1;
    this.combo = 0;
    this.bus.emit('WALL_BREACHED', { remainingLives: this.lives, instantKill: false });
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
    this.lifeHitCount = 0;
    this.assassinateKillCounter = 0; // 暗殺與沉默皆為「單命內」累計，掉命歸零
    this.silenceKillCounter = 0;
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

  private getBrickComposition(): BrickCompositionEntry[] {
    const map = new Map<BrickKind, BrickCompositionEntry>();
    for (const b of this.bricks) {
      let entry = map.get(b.kind);
      if (!entry) {
        const isHazard = b.kind in DIRECTOR_CONFIG.hazards;
        entry = {
          kind: b.kind,
          labelZh: BRICK_KIND_LABELS[b.kind],
          alive: 0,
          total: 0,
          level: isHazard ? this.hazardLevels[b.kind as HazardBrickId] : undefined,
        };
        map.set(b.kind, entry);
      }
      entry.total += 1;
      if (b.alive) entry.alive += 1;
    }
    return Array.from(map.values());
  }

  private render(): void {
    const activeMods = (Object.keys(this.modifierLevels) as ArenaModifierId[])
      .filter((id) => (this.modifierLevels[id] ?? 0) > 0)
      .map((id) => `${DIRECTOR_CONFIG.modifiers[id].label} Lv.${this.modifierLevels[id]}`)
      .join(' · ');
    const stageStr = String(this.stageNumber).padStart(2, '0');
    const stageLabel = activeMods
      ? `STAGE ${stageStr} · ${this.currentStage.name} · 挑戰等級 ${this.challengeLevel} · ${activeMods}`
      : `STAGE ${stageStr} · ${this.currentStage.name} · 挑戰等級 ${this.challengeLevel}`;

    this.renderer.render({
      paddle: this.paddle,
      balls: this.balls,
      bricks: this.bricks,
      powerUps: this.powerUps.items,
      arena: this.arena,
      juice: this.juice,
      buffs: this.buffs,
      ghostActive: this.ghostActiveTimer > 0,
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
      challengeLevel: this.challengeLevel,
      modifierLevels: { ...this.modifierLevels },
      hazardLevels: { ...this.hazardLevels },
      stageMaxBrickHp: this.currentStage.maxBrickHp,
      brickComposition: this.getBrickComposition(),
      pendingUnlock: this.pendingUnlock,
      canRetryStage: this.entrySnapshot !== null,
      entryLivesSnapshot: this.entrySnapshot?.lives ?? GAME_CONFIG.rules.startingLives,
      score: this.score,
      highScore: this.highScore,
      combo: Math.max(1, this.combo),
      speedMultiplier: currentSpeed / GAME_CONFIG.ball.baseSpeed,
      lifeHitCount: this.lifeHitCount,
      maxSpeedStacks: GAME_CONFIG.ball.maxSpeedStacks,
      buffs: { ...this.buffs },
      ghostActive: this.ghostActiveTimer > 0,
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
