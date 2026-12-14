import { DIRECTOR_CONFIG } from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';
import type { ModifierLevelMap } from '../core/types';
import type { Ball } from '../entities/Ball';
import type { Brick } from '../entities/Brick';

export interface ShieldBar {
  x: number;
  y: number;
  width: number;
  height: number;
  phase: number;
  speed: number;
  range: number;
  hitFlash: number;
}

export interface PortalNode {
  x: number;
  y: number;
  radius: number;
  color: string;
  pairNumber: number; // 1, 2, 3 成對標示
  phase: number;
}

export interface PortalPair {
  pairNumber: number;
  color: string;
  a: PortalNode;
  b: PortalNode;
}

interface PendingExplosion {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  damage: number;
  delay: number;
}

const PORTAL_PAIR_STYLES = [
  { color: '#4F748E', lowerXRatio: 0.22, upperXRatio: 0.78, lowerY: 406, upperY: 64 }, // Pair 1: 靜謐藍
  { color: '#D96B52', lowerXRatio: 0.78, upperXRatio: 0.22, lowerY: 406, upperY: 64 }, // Pair 2: 暖陶橘
  { color: '#7E6887', lowerXRatio: 0.5, upperXRatio: 0.5, lowerY: 420, upperY: 56 }, // Pair 3: 典雅紫
] as const;

/**
 * 動態場地機關 + 惡劣磚主動行為（護衛蓄力、祭品復活）+ 3×3 連鎖炸藥爆破系統
 */
export class ArenaModifierSystem {
  public modifierLevels: ModifierLevelMap = {};
  public shield: ShieldBar | null = null;
  public portals: PortalPair[] = [];
  public pressLevel = 0;
  public pressEnabled = false;
  public pressInterval = 8.0;
  public pressTimer = 8.0;
  public readonly dangerLineY = 492;

  private bus: EventBus;
  private stageMaxHp = 3;
  private pendingExplosions: PendingExplosion[] = [];
  private pendingSacrifices: Brick[] = [];

  constructor(bus: EventBus) {
    this.bus = bus;

    bus.on('BRICK_BROKEN', ({ brick }) => {
      if (brick.isBomb) {
        this.queueBombExplosion(brick, 0.01);
      }
      if (brick.isSacrificeBrick) {
        this.pendingSacrifices.push(brick);
      }
    });
  }

  public configure(modifierLevels: ModifierLevelMap, stageNumber: number, stageMaxHp: number): void {
    this.modifierLevels = { ...modifierLevels };
    this.stageMaxHp = stageMaxHp;
    this.pendingExplosions = [];
    this.pendingSacrifices = [];

    const { width } = GAME_CONFIG.world;

    // 1. 中性巡邏護盾（難度 0、不疊加）
    if ((modifierLevels.moving_shield ?? 0) > 0) {
      this.shield = {
        x: width / 2,
        y: 440,
        width: 132,
        height: 11,
        phase: Math.random() * Math.PI * 2,
        speed: 1.45 + Math.min(1.2, stageNumber * 0.06),
        range: width * 0.3,
        hitFlash: 0,
      };
    } else {
      this.shield = null;
    }

    // 2. 傳送門（Lv.1=1對、Lv.2=2對、Lv.3=3對，同對同色＋編號對應）
    const portalCount = Math.min(3, Math.max(0, modifierLevels.portals ?? 0));
    this.portals = [];
    for (let i = 0; i < portalCount; i++) {
      const style = PORTAL_PAIR_STYLES[i];
      const pairNum = i + 1;
      this.portals.push({
        pairNumber: pairNum,
        color: style.color,
        a: {
          x: width * style.lowerXRatio,
          y: style.lowerY,
          radius: 16,
          color: style.color,
          pairNumber: pairNum,
          phase: i * 1.1,
        },
        b: {
          x: width * style.upperXRatio,
          y: style.upperY,
          radius: 16,
          color: style.color,
          pairNumber: pairNum,
          phase: Math.PI + i * 1.1,
        },
      });
    }

    // 3. 倒數下壓牆（8.0s ~ 2.0s；Lv.3 過紅線直接損失所有生命）
    this.pressLevel = Math.min(3, Math.max(0, modifierLevels.pressing_wall ?? 0));
    this.pressEnabled = this.pressLevel > 0;
    this.pressInterval = this.pressEnabled
      ? DIRECTOR_CONFIG.getPressIntervalSec(this.pressLevel, stageNumber)
      : 8.0;
    this.pressTimer = this.pressInterval;
  }

  public clearTransient(): void {
    this.pendingExplosions = [];
    this.pendingSacrifices = [];
  }

  public update(
    dt: number,
    bricks: Brick[],
    onBrickBrokenScore: (brick: Brick) => { points: number; combo: number },
    onWallBreach: (instantKill: boolean) => void
  ): void {
    // 1. 巡邏護盾移動
    if (this.shield) {
      this.shield.phase += dt * this.shield.speed;
      this.shield.x = GAME_CONFIG.world.width / 2 + Math.sin(this.shield.phase) * this.shield.range;
      this.shield.hitFlash = Math.max(0, this.shield.hitFlash - dt * 5);
    }

    // 2. 傳送門旋轉
    for (const pair of this.portals) {
      pair.a.phase += dt * 3.1;
      pair.b.phase -= dt * 3.1;
    }

    // 3. 護衛磚蓄力：開局即蓄力，每 5/4/3 秒幫周圍 9 格活著的磚塊上 1 層免傷護盾
    for (const brick of bricks) {
      if (!brick.alive || !brick.isWardenBrick) continue;
      brick.wardenTimer += dt;
      if (brick.wardenTimer >= brick.wardenInterval) {
        brick.wardenTimer -= brick.wardenInterval;
        const shieldedCount = this.castWardenShield(brick, bricks);
        if (shieldedCount > 0) {
          this.bus.emit('WARDEN_CAST', { brick, shieldedCount });
        }
      }
    }

    // 4. 祭品磚復活：打碎後復活周圍 9 格已死磚塊（不復活其他祭品磚、? 磚、黑洞磚、鋼牆）
    if (this.pendingSacrifices.length > 0) {
      const queue = this.pendingSacrifices.splice(0, this.pendingSacrifices.length);
      for (const sac of queue) {
        const revivedCount = this.triggerSacrificeRevive(sac, bricks);
        if (revivedCount > 0) {
          this.bus.emit('SACRIFICE_REVIVED', { brick: sac, revivedCount });
        }
      }
    }

    // 5. 連鎖炸藥爆破
    this.processExplosions(dt, bricks, onBrickBrokenScore);

    // 6. 倒數下壓牆
    if (this.pressEnabled) {
      this.pressTimer -= dt;
      if (this.pressTimer <= 0) {
        this.pressTimer = this.pressInterval;
        const stepY = 16;
        for (const brick of bricks) {
          if (brick.alive) {
            brick.shiftDown(stepY);
          }
        }
        this.bus.emit('WALL_PRESSED', { stepY });
      }

      const breached = bricks.some(
        (b) => b.alive && !b.indestructible && b.bottom >= this.dangerLineY
      );
      if (breached) {
        const instantKill = this.pressLevel >= 3;
        if (!instantKill) {
          for (const brick of bricks) {
            if (brick.alive) {
              brick.shiftDown(-68);
            }
          }
          this.pressTimer = this.pressInterval;
        }
        onWallBreach(instantKill);
      }
    }
  }

  /**
   * 回傳 true 表示球撞擊巡邏護盾後碰撞次數歸零消散
   */
  public resolveBallInteractions(ball: Ball, ghostActive = false): boolean {
    if (ball.stuckToPaddle) return false;

    // 1. 巡邏護盾反彈（幽靈狀態下直接穿過巡邏護盾！）
    if (this.shield && !ghostActive) {
      const s = this.shield;
      const rx = s.x - s.width / 2;
      const ry = s.y - s.height / 2;
      const closestX = Math.max(rx, Math.min(ball.x, rx + s.width));
      const closestY = Math.max(ry, Math.min(ball.y, ry + s.height));
      const dx = ball.x - closestX;
      const dy = ball.y - closestY;

      if (dx * dx + dy * dy <= ball.radius * ball.radius) {
        const overlapLeft = ball.x + ball.radius - rx;
        const overlapRight = rx + s.width - (ball.x - ball.radius);
        const overlapTop = ball.y + ball.radius - ry;
        const overlapBottom = ry + s.height - (ball.y - ball.radius);

        if (Math.min(overlapLeft, overlapRight) < Math.min(overlapTop, overlapBottom)) {
          ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
          ball.x =
            overlapLeft < overlapRight ? rx - ball.radius - 0.5 : rx + s.width + ball.radius + 0.5;
        } else {
          ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
          ball.y =
            overlapTop < overlapBottom ? ry - ball.radius - 0.5 : ry + s.height + ball.radius + 0.5;
        }

        s.hitFlash = 1;
        this.bus.emit('SHIELD_HIT', { x: ball.x, y: ball.y });
        if (ball.consumeBounce()) {
          this.bus.emit('BALL_EXPIRED', { x: ball.x, y: ball.y });
          return true;
        }
      }
    }

    // 2. 多對同色雙向傳送門
    if (this.portals.length > 0 && ball.portalCooldown <= 0) {
      for (const pair of this.portals) {
        const distA = Math.hypot(ball.x - pair.a.x, ball.y - pair.a.y);
        if (distA <= pair.a.radius + ball.radius * 0.65) {
          this.warpBall(ball, pair.a, pair.b);
          break;
        }
        const distB = Math.hypot(ball.x - pair.b.x, ball.y - pair.b.y);
        if (distB <= pair.b.radius + ball.radius * 0.65) {
          this.warpBall(ball, pair.b, pair.a);
          break;
        }
      }
    }

    return false;
  }

  private castWardenShield(warden: Brick, bricks: Brick[]): number {
    let count = 0;
    for (const other of bricks) {
      if (!other.alive || other === warden) continue;
      if (other.indestructible || other.blackholeActive) continue;

      const dr = Math.abs(other.rowIndex - warden.rowIndex);
      const dc = Math.abs(other.colIndex - warden.colIndex);
      if (dr <= 1 && dc <= 1) {
        if (other.wardShields < 1) {
          other.wardShields = 1;
          other.scalePop = 1.08;
          count += 1;
        }
      }
    }
    return count;
  }

  private triggerSacrificeRevive(sacrifice: Brick, bricks: Brick[]): number {
    let revived = 0;
    const grantWard = sacrifice.hazardLevel >= 2;
    for (const other of bricks) {
      if (other.alive || other === sacrifice) continue;
      // 防無限互復活死循環與防無限刷技能：不復活其他祭品磚、? 磚、黑洞磚與鋼牆
      if (
        other.isSacrificeBrick ||
        other.isMystery ||
        other.indestructible ||
        other.isBlackholeBrick
      ) {
        continue;
      }

      const dr = Math.abs(other.rowIndex - sacrifice.rowIndex);
      const dc = Math.abs(other.colIndex - sacrifice.colIndex);
      if (dr <= 1 && dc <= 1) {
        other.revive(grantWard);
        revived += 1;
      }
    }
    return revived;
  }

  private warpBall(ball: Ball, from: PortalNode, to: PortalNode): void {
    ball.x = to.x;
    ball.y = to.y;
    ball.portalCooldown = 0.42;
    ball.trail = [];
    this.bus.emit('PORTAL_WARPED', {
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
      color: from.color,
    });
  }

  private queueBombExplosion(brick: Brick, delay: number): void {
    const radiusX = brick.width * 1.48 + GAME_CONFIG.bricks.gap;
    const radiusY = brick.height * 1.65 + GAME_CONFIG.bricks.gap;
    const damage = Math.max(3, Math.ceil(this.stageMaxHp * 0.55));

    this.pendingExplosions.push({
      x: brick.centerX,
      y: brick.centerY,
      radiusX,
      radiusY,
      damage,
      delay,
    });
  }

  private processExplosions(
    dt: number,
    bricks: Brick[],
    onBrickBrokenScore: (brick: Brick) => { points: number; combo: number }
  ): void {
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const exp = this.pendingExplosions[i];
      exp.delay -= dt;
      if (exp.delay > 0) continue;

      this.pendingExplosions.splice(i, 1);

      const visualRadius = Math.max(exp.radiusX, exp.radiusY);
      this.bus.emit('BOMB_EXPLODED', {
        x: exp.x,
        y: exp.y,
        radius: visualRadius,
      });

      for (const target of bricks) {
        if (!target.alive) continue;
        const dx = Math.abs(target.centerX - exp.x);
        const dy = Math.abs(target.centerY - exp.y);
        if (dx > exp.radiusX || dy > exp.radiusY) continue;

        const wasBomb = target.isBomb;
        const hitRes = target.applyHit(exp.damage, true);

        if (hitRes === 'shield_activated') {
          this.bus.emit('SHIELD_BRICK_ACTIVATED', { brick: target });
          continue;
        }
        if (hitRes === 'blackhole_activated') {
          this.bus.emit('BLACKHOLE_ACTIVATED', { brick: target });
          continue;
        }
        if (hitRes === 'ward_blocked') {
          this.bus.emit('WARD_BLOCKED', { brick: target });
          continue;
        }
        if (hitRes === 'destroyed') {
          const { points, combo } = onBrickBrokenScore(target);
          if (wasBomb) {
            this.queueBombExplosion(target, 0.06);
            this.bus.emit('SCORE_CHANGED', { score: points, combo });
          } else {
            this.bus.emit('BRICK_BROKEN', {
              brick: target,
              ball: null,
              pointsAwarded: points,
              combo,
              color: target.color,
            });
          }
        }
      }
    }
  }
}
