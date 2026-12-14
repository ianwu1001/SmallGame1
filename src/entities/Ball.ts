import { GAME_CONFIG } from '../config/gameConfig';
import type { Vec2 } from '../core/types';
import type { Brick } from './Brick';
import type { Paddle } from './Paddle';

export class Ball {
  public x = 0;
  public y = 0;
  public vx = 0;
  public vy = 0;
  public radius: number = GAME_CONFIG.ball.radius;
  public speed: number = GAME_CONFIG.ball.baseSpeed;
  public stuckToPaddle = true;
  public trail: Vec2[] = [];

  // 穿透與離板碰撞耐力狀態（每次發射或檔板擊球時重新充能）
  public remainingPierce = 0;
  public remainingBounces: number = GAME_CONFIG.ball.initialMaxBounces;
  public piercingOverlap = new Set<Brick>();
  public portalCooldown = 0; // 避免在傳送門內無限往復

  // 準備發球時的微擺動瞄準角（讓發球更具互動感）
  public aimPhase = 0;

  constructor(paddle: Paddle, stageIndex: number) {
    this.resetOnPaddle(paddle, stageIndex);
  }

  public resetOnPaddle(paddle: Paddle, stageIndex: number, initialSpeed?: number): void {
    this.stuckToPaddle = true;
    const base =
      initialSpeed ??
      GAME_CONFIG.ball.baseSpeed + stageIndex * GAME_CONFIG.ball.speedGainPerStage;
    this.speed = Math.min(GAME_CONFIG.ball.maxSpeed, base);
    this.vx = 0;
    this.vy = 0;
    this.x = paddle.x;
    this.y = paddle.top - this.radius - 2;
    this.trail = [];
    this.aimPhase = 0;
    this.remainingPierce = 0;
    this.remainingBounces = GAME_CONFIG.ball.initialMaxBounces;
    this.piercingOverlap.clear();
    this.portalCooldown = 0;
  }

  public getAimAngleRad(): number {
    // 在正上方左右 ±26° 緩慢擺動
    return -Math.PI / 2 + Math.sin(this.aimPhase) * 0.45;
  }

  public launchAtAngle(
    angleRad: number,
    pierceCount: number,
    maxBounces: number = GAME_CONFIG.ball.initialMaxBounces
  ): void {
    this.vx = Math.cos(angleRad) * this.speed;
    this.vy = Math.sin(angleRad) * this.speed;
    this.stuckToPaddle = false;
    this.remainingPierce = pierceCount;
    this.remainingBounces = maxBounces;
    this.piercingOverlap.clear();
  }

  public launch(pierceCount = 0, maxBounces: number = GAME_CONFIG.ball.initialMaxBounces): void {
    if (!this.stuckToPaddle) return;
    this.launchAtAngle(this.getAimAngleRad(), pierceCount, maxBounces);
  }

  public rechargeOnPaddle(pierceCount: number, maxBounces: number): void {
    this.remainingPierce = pierceCount;
    this.remainingBounces = maxBounces;
    this.piercingOverlap.clear();
  }

  /**
   * 消耗 1 次碰撞耐力；回傳 true 表示次數歸零、球體自動消散（徹底杜絕卡死）
   */
  public consumeBounce(): boolean {
    this.remainingBounces -= 1;
    return this.remainingBounces <= 0;
  }

  public recordTrail(): void {
    if (this.stuckToPaddle) {
      this.trail = [];
      return;
    }
    this.trail.unshift({ x: this.x, y: this.y });
    if (this.trail.length > GAME_CONFIG.ball.trailLength) {
      this.trail.pop();
    }
  }

  public update(dt: number, paddle: Paddle): void {
    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    }
    if (this.stuckToPaddle) {
      this.aimPhase += dt * 2.4;
      this.x = paddle.x;
      this.y = paddle.top - this.radius - 2;
      return;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  public setSpeed(nextSpeed: number): void {
    this.speed = Math.min(GAME_CONFIG.ball.maxSpeed, Math.max(GAME_CONFIG.ball.baseSpeed, nextSpeed));
    const mag = Math.hypot(this.vx, this.vy);
    if (mag > 0.001) {
      this.vx = (this.vx / mag) * this.speed;
      this.vy = (this.vy / mag) * this.speed;
    }
  }

  public boostSpeed(delta: number): void {
    if (delta === 0) return;
    this.setSpeed(this.speed + delta);
  }
}
