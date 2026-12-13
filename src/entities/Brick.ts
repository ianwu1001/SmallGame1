import type { BrickColorKey } from '../config/theme';

export type BrickKind = 'normal' | 'mystery' | 'bomb' | 'indestructible';

export interface BrickInit {
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  color: BrickColorKey;
  score: number;
  kind?: BrickKind;
  rowIndex?: number;
  moveRange?: number;
  moveSpeed?: number;
  movePhase?: number;
}

export class Brick {
  public x: number;
  public y: number;
  public readonly baseX: number;
  public targetY: number;
  public readonly width: number;
  public readonly height: number;
  public readonly maxHp: number;
  public readonly color: BrickColorKey;
  public readonly score: number;
  public readonly kind: BrickKind;
  public readonly rowIndex: number;

  // 水平移動參數（用於「移動方塊列」動態機關）
  public readonly moveRange: number;
  public readonly moveSpeed: number;
  public movePhase: number;

  public hp: number;
  public alive = true;

  // 視覺回饋動畫狀態
  public hitFlash = 0;
  public scalePop = 1;
  public spawnProgress = 0;
  public shimmerPhase = Math.random() * Math.PI * 2;

  constructor(init: BrickInit) {
    this.x = init.x;
    this.y = init.y;
    this.baseX = init.x;
    this.targetY = init.y;
    this.width = init.width;
    this.height = init.height;
    this.hp = init.hp;
    this.maxHp = init.hp;
    this.color = init.color;
    this.score = init.score;
    this.kind = init.kind ?? 'normal';
    this.rowIndex = init.rowIndex ?? 0;
    this.moveRange = init.moveRange ?? 0;
    this.moveSpeed = init.moveSpeed ?? 0;
    this.movePhase = init.movePhase ?? 0;
  }

  public get isMystery(): boolean {
    return this.kind === 'mystery';
  }

  public get isBomb(): boolean {
    return this.kind === 'bomb';
  }

  public get indestructible(): boolean {
    return this.kind === 'indestructible';
  }

  public takeDamage(amount = 1): boolean {
    if (!this.alive) return false;
    if (this.indestructible) {
      this.hitFlash = 0.8;
      this.scalePop = 1.05;
      return false;
    }

    this.hp -= amount;
    this.hitFlash = 1;
    this.scalePop = 1.1;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      return true;
    }
    return false;
  }

  public shiftDown(dy: number): void {
    this.targetY += dy;
  }

  public update(dt: number): void {
    if (this.isMystery || this.isBomb) {
      this.shimmerPhase += dt * (this.isBomb ? 5.2 : 3.4);
    }

    // 水平滑動（移動方塊列）
    if (this.moveRange > 0 && this.moveSpeed > 0) {
      this.movePhase += dt * this.moveSpeed;
      this.x = this.baseX + Math.sin(this.movePhase) * this.moveRange;
    }

    // 垂直平滑下壓動畫（倒數下壓牆）
    if (Math.abs(this.targetY - this.y) > 0.1) {
      this.y += (this.targetY - this.y) * Math.min(1, dt * 9);
    } else {
      this.y = this.targetY;
    }

    if (this.spawnProgress < 1) {
      this.spawnProgress = Math.min(1, this.spawnProgress + dt * 5.2);
    }
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 5);
    }
    if (this.scalePop !== 1) {
      this.scalePop += (1 - this.scalePop) * Math.min(1, dt * 16);
      if (Math.abs(this.scalePop - 1) < 0.002) {
        this.scalePop = 1;
      }
    }
  }

  public get centerX(): number {
    return this.x + this.width / 2;
  }

  public get centerY(): number {
    return this.y + this.height / 2;
  }

  public get bottom(): number {
    return this.y + this.height;
  }
}
