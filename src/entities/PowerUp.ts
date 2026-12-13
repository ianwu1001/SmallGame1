import { GAME_CONFIG } from '../config/gameConfig';
import type { SkillId } from '../config/skills';

export type PowerUpType = 'extra_life' | 'skill';

export class PowerUp {
  public x: number; // 中心點 X
  public y: number; // 中心點 Y
  public readonly width: number;
  public readonly height: number;
  public readonly type: PowerUpType;
  public readonly skillId?: SkillId;

  public vy: number;
  public alive = true;
  public pulsePhase = 0;

  constructor(x: number, y: number, type: PowerUpType, skillId?: SkillId) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.skillId = skillId;
    this.width = GAME_CONFIG.powerUps.width;
    this.height = GAME_CONFIG.powerUps.height;
    this.vy = GAME_CONFIG.powerUps.fallSpeed;
  }

  public update(dt: number): void {
    this.y += this.vy * dt;
    this.pulsePhase += dt * 5.5;

    if (this.y - this.height / 2 > GAME_CONFIG.world.height + 24) {
      this.alive = false;
    }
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
