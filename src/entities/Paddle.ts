import { GAME_CONFIG } from '../config/gameConfig';
import type { InputManager } from '../core/InputManager';

export class Paddle {
  public x: number; // 中心點 X
  public y: number; // 中心點 Y
  public width: number;
  public height: number;
  public vx = 0;

  // 視覺微動畫狀態（不影響碰撞判定，純提升手感）
  public recoilY = 0;
  public hitFlash = 0;

  constructor() {
    this.width = GAME_CONFIG.paddle.width;
    this.height = GAME_CONFIG.paddle.height;
    this.x = GAME_CONFIG.world.width / 2;
    this.y = GAME_CONFIG.world.height - GAME_CONFIG.paddle.yOffsetFromBottom;
  }

  public static getMaxWidth(): number {
    const playfieldWidth = GAME_CONFIG.world.width - GAME_CONFIG.world.wallPadding * 2;
    return Math.round(playfieldWidth * GAME_CONFIG.paddle.maxWidthRatioOfPlayfield);
  }

  public reset(width: number = GAME_CONFIG.paddle.width): void {
    this.setWidth(width);
    this.x = GAME_CONFIG.world.width / 2;
    this.vx = 0;
    this.recoilY = 0;
    this.hitFlash = 0;
  }

  public setWidth(nextWidth: number): void {
    const maxW = Paddle.getMaxWidth();
    this.width = Math.min(maxW, Math.max(GAME_CONFIG.paddle.width, Math.round(nextWidth)));
    const halfW = this.width / 2;
    const minX = GAME_CONFIG.world.wallPadding + halfW;
    const maxX = GAME_CONFIG.world.width - GAME_CONFIG.world.wallPadding - halfW;
    this.x = Math.max(minX, Math.min(maxX, this.x));
  }

  public update(dt: number, input: InputManager): void {
    const prevX = this.x;
    const halfW = this.width / 2;
    const minX = GAME_CONFIG.world.wallPadding + halfW;
    const maxX = GAME_CONFIG.world.width - GAME_CONFIG.world.wallPadding - halfW;

    if (input.usingPointer && input.pointerX !== null) {
      // 平滑跟隨滑鼠，保留一點物理重量感
      const targetX = Math.max(minX, Math.min(maxX, input.pointerX));
      const factor = 1 - Math.pow(1 - GAME_CONFIG.paddle.mouseLerp, dt * 60);
      this.x += (targetX - this.x) * factor;
    } else if (input.moveAxis !== 0) {
      this.x += input.moveAxis * GAME_CONFIG.paddle.keyboardSpeed * dt;
      this.x = Math.max(minX, Math.min(maxX, this.x));
    }

    this.vx = dt > 0 ? (this.x - prevX) / dt : 0;

    // 擊球彈回與高光漸消
    this.recoilY += (0 - this.recoilY) * Math.min(1, dt * 18);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
  }

  public triggerHitFeedback(): void {
    this.recoilY = 4.5;
    this.hitFlash = 1;
  }

  public get left(): number {
    return this.x - this.width / 2;
  }

  public get right(): number {
    return this.x + this.width / 2;
  }

  public get top(): number {
    return this.y - this.height / 2;
  }

  public get bottom(): number {
    return this.y + this.height / 2;
  }
}
