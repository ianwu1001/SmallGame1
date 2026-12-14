import { DIRECTOR_CONFIG } from '../config/directorConfig';
import type { BrickColorKey } from '../config/theme';

export type BrickKind =
  | 'normal'
  | 'mystery'
  | 'bomb'
  | 'indestructible'
  | 'shield_brick'
  | 'blackhole_brick'
  | 'sacrifice_brick'
  | 'warden_brick';

export interface BrickInit {
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  color: BrickColorKey;
  score: number;
  kind?: BrickKind;
  hazardLevel?: number;
  rowIndex?: number;
  colIndex?: number;
  moveRange?: number;
  moveSpeed?: number;
  movePhase?: number;
  spawnProgress?: number;
}

export type BrickHitResult =
  | 'ignored'
  | 'indestructible'
  | 'ward_blocked'
  | 'shield_activated'
  | 'invincible_blocked'
  | 'blackhole_activated'
  | 'blackhole_swallow'
  | 'damaged'
  | 'destroyed';

export class Brick {
  public x: number;
  public y: number;
  public readonly baseX: number;
  public readonly baseY: number;
  public targetY: number;
  public readonly width: number;
  public readonly height: number;
  public readonly maxHp: number;
  public readonly initialColor: BrickColorKey;
  public readonly initialKind: BrickKind;
  public readonly score: number;
  public color: BrickColorKey;
  public kind: BrickKind;
  public readonly hazardLevel: number;
  public readonly rowIndex: number;
  public readonly colIndex: number;

  // 水平移動參數（用於「移動方塊列」動態機關）
  public readonly moveRange: number;
  public readonly moveSpeed: number;
  public readonly initialMovePhase: number;
  public readonly initialSpawnProgress: number;
  public movePhase: number;

  public hp: number;
  public alive = true;

  // 護衛磚賦予的免疫撞擊護盾（每次撞擊優先扣除 1 層不扣 HP）
  public wardShields = 0;

  // 護盾磚狀態：首次受擊後無敵 3/4/5 秒
  public invincibleTriggered = false;
  public invincibleTimer = 0;

  // 黑洞磚狀態：首次受擊後化身無敵黑洞 3/4/5 秒，期間吞噬所有球，時間到消失
  public blackholeActive = false;
  public blackholeTimer = 0;

  // 護衛磚狀態：開局即蓄力，每 5/4/3 秒幫周圍 9 格上 1 層免傷護盾
  public readonly wardenInterval: number;
  public wardenTimer = 0;

  // 視覺回饋動畫狀態
  public hitFlash = 0;
  public scalePop = 1;
  public spawnProgress = 0;
  public shimmerPhase = Math.random() * Math.PI * 2;

  constructor(init: BrickInit) {
    this.x = init.x;
    this.y = init.y;
    this.baseX = init.x;
    this.baseY = init.y;
    this.targetY = init.y;
    this.width = init.width;
    this.height = init.height;
    this.hp = init.hp;
    this.maxHp = init.hp;
    this.color = init.color;
    this.initialColor = init.color;
    this.score = init.score;
    this.kind = init.kind ?? 'normal';
    this.initialKind = this.kind;
    this.hazardLevel = init.hazardLevel ?? 1;
    this.rowIndex = init.rowIndex ?? 0;
    this.colIndex = init.colIndex ?? 0;
    this.moveRange = init.moveRange ?? 0;
    this.moveSpeed = init.moveSpeed ?? 0;
    this.initialMovePhase = init.movePhase ?? 0;
    this.movePhase = this.initialMovePhase;
    this.initialSpawnProgress = init.spawnProgress ?? 0;
    this.spawnProgress = this.initialSpawnProgress;
    this.wardenInterval = DIRECTOR_CONFIG.getWardenChargeSec(this.hazardLevel);
  }

  public cloneFresh(): Brick {
    return new Brick({
      x: this.baseX,
      y: this.baseY,
      width: this.width,
      height: this.height,
      hp: this.maxHp,
      color: this.initialColor,
      score: this.score,
      kind: this.initialKind,
      hazardLevel: this.hazardLevel,
      rowIndex: this.rowIndex,
      colIndex: this.colIndex,
      moveRange: this.moveRange,
      moveSpeed: this.moveSpeed,
      movePhase: this.initialMovePhase,
      spawnProgress: this.initialSpawnProgress,
    });
  }

  /**
   * 暗殺技能：直接抹殺磚塊（包含不可破壞與無敵狀態），不觸發任何磚塊技能！
   */
  public assassinate(): void {
    this.alive = false;
    this.hp = 0;
    this.wardShields = 0;
    this.invincibleTimer = 0;
    this.blackholeActive = false;
    this.blackholeTimer = 0;
  }

  /**
   * 沉默技能：將特殊／惡劣磚塊直接淨化為普通 1-HP 磚塊並清除所有護盾與無敵狀態。
   */
  public silence(): void {
    this.kind = 'normal';
    this.color = 'slate';
    this.hp = 1;
    this.wardShields = 0;
    this.invincibleTriggered = false;
    this.invincibleTimer = 0;
    this.blackholeActive = false;
    this.blackholeTimer = 0;
    this.wardenTimer = 0;
    this.hitFlash = 1;
    this.scalePop = 1.14;
  }

  public get isSilenceableHazard(): boolean {
    return (
      this.kind === 'indestructible' ||
      this.kind === 'shield_brick' ||
      this.kind === 'blackhole_brick' ||
      this.kind === 'sacrifice_brick' ||
      this.kind === 'warden_brick'
    );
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

  public get isShieldBrick(): boolean {
    return this.kind === 'shield_brick';
  }

  public get isBlackholeBrick(): boolean {
    return this.kind === 'blackhole_brick';
  }

  public get isSacrificeBrick(): boolean {
    return this.kind === 'sacrifice_brick';
  }

  public get isWardenBrick(): boolean {
    return this.kind === 'warden_brick';
  }

  public get isInvincibleNow(): boolean {
    return this.invincibleTimer > 0 || this.blackholeActive;
  }

  /**
   * 統一處理球撞擊或爆破傷害，回傳精確狀態供碰撞系統決定是否反彈、吞球或廣播事件。
   */
  public applyHit(amount = 1, fromExplosion = false): BrickHitResult {
    if (!this.alive) return 'ignored';

    if (this.indestructible) {
      this.hitFlash = 0.8;
      this.scalePop = 1.05;
      return 'indestructible';
    }

    // 黑洞磚已啟動：無敵且吞噬所有撞擊球（爆破也無法提前摧毀黑洞）
    if (this.isBlackholeBrick && this.blackholeActive) {
      this.hitFlash = 0.6;
      this.scalePop = 1.14;
      return fromExplosion ? 'invincible_blocked' : 'blackhole_swallow';
    }

    // 護盾磚正在無敵倒數中
    if (this.isShieldBrick && this.invincibleTimer > 0) {
      this.hitFlash = 0.7;
      this.scalePop = 1.06;
      return 'invincible_blocked';
    }

    // 優先消耗護衛磚賦予的免傷護盾
    if (this.wardShields > 0) {
      this.wardShields -= 1;
      this.hitFlash = 1;
      this.scalePop = 1.08;
      return 'ward_blocked';
    }

    // 黑洞磚首次受擊：化身為黑洞無敵 3/4/5 秒
    if (this.isBlackholeBrick && !this.blackholeActive) {
      this.blackholeActive = true;
      this.blackholeTimer = DIRECTOR_CONFIG.getBlackholeDurationSec(this.hazardLevel);
      this.hitFlash = 1;
      this.scalePop = 1.16;
      return 'blackhole_activated';
    }

    // 護盾磚首次受擊：觸發無敵 3/4/5 秒
    if (this.isShieldBrick && !this.invincibleTriggered) {
      this.invincibleTriggered = true;
      this.invincibleTimer = DIRECTOR_CONFIG.getShieldInvincibleSec(this.hazardLevel);
      this.hitFlash = 1;
      this.scalePop = 1.12;
      return 'shield_activated';
    }

    // 一般扣血
    this.hp -= amount;
    this.hitFlash = 1;
    this.scalePop = 1.1;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      return 'destroyed';
    }
    return 'damaged';
  }

  /**
   * 舊介面相容（給測試或直接扣血用）
   */
  public takeDamage(amount = 1): boolean {
    return this.applyHit(amount, false) === 'destroyed';
  }

  /**
   * 祭品磚打碎時復活鄰近已死磚塊（不復活祭品磚與 ? 磚，由呼叫端把關）
   */
  public revive(withWardShield = false): void {
    this.alive = true;
    this.hp = this.maxHp;
    this.invincibleTriggered = false;
    this.invincibleTimer = 0;
    this.blackholeActive = false;
    this.blackholeTimer = 0;
    this.wardShields = withWardShield ? 1 : 0;
    this.hitFlash = 1;
    this.scalePop = 1.2;
    this.spawnProgress = 0.25;
  }

  public shiftDown(dy: number): void {
    this.targetY += dy;
  }

  /**
   * 更新磚塊動畫與計時器；回傳 true 表示黑洞磚倒數結束剛剛自動消失。
   */
  public update(dt: number, isPlaying = true): boolean {
    let vanishedFromBlackhole = false;

    if (
      this.isMystery ||
      this.isBomb ||
      this.isShieldBrick ||
      this.isBlackholeBrick ||
      this.isSacrificeBrick ||
      this.isWardenBrick
    ) {
      this.shimmerPhase += dt * (this.blackholeActive ? 9 : this.isBomb ? 5.2 : 3.4);
    }

    if (isPlaying && this.alive) {
      if (this.invincibleTimer > 0) {
        this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
      }

      if (this.blackholeActive) {
        this.blackholeTimer = Math.max(0, this.blackholeTimer - dt);
        if (this.blackholeTimer <= 0) {
          this.blackholeActive = false;
          this.alive = false;
          this.hp = 0;
          vanishedFromBlackhole = true;
        }
      }

      // 水平滑動（移動方塊列）
      if (this.moveRange > 0 && this.moveSpeed > 0) {
        this.movePhase += dt * this.moveSpeed;
        this.x = this.baseX + Math.sin(this.movePhase) * this.moveRange;
      }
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

    return vanishedFromBlackhole;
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
