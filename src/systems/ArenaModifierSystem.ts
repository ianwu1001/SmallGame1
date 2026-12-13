import type { ArenaModifierId } from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';
import type { Ball } from '../entities/Ball';
import type { Brick } from '../entities/Brick';

export interface ShieldBar {
  x: number; // 中心 X
  y: number; // 中心 Y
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
  phase: number;
}

export interface PortalPair {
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

/**
 * 動態場地機關與 3×3 連鎖炸藥爆破系統：
 * - moving_shield : 場中左右巡邏護盾（反彈球）
 * - portals       : 雙向幾何傳送門（將球瞬間傳送至場地另一端偷襲）
 * - pressing_wall : 倒數下壓牆（壓到警戒線扣 1 命並回彈安全高度）
 * - bomb chain    : 炸藥磚 3×3 範圍引爆＋延遲連鎖反應
 */
export class ArenaModifierSystem {
  public activeModifiers: ArenaModifierId[] = [];
  public shield: ShieldBar | null = null;
  public portals: PortalPair | null = null;
  public pressEnabled = false;
  public pressInterval = 7.5;
  public pressTimer = 7.5;
  public readonly dangerLineY = 492;

  private bus: EventBus;
  private stageMaxHp = 3;
  private pendingExplosions: PendingExplosion[] = [];

  constructor(bus: EventBus) {
    this.bus = bus;

    bus.on('BRICK_BROKEN', ({ brick }) => {
      if (brick.isBomb) {
        this.queueBombExplosion(brick, 0.01);
      }
    });
  }

  public configure(modifiers: ArenaModifierId[], stageNumber: number, stageMaxHp: number): void {
    this.activeModifiers = [...modifiers];
    this.stageMaxHp = stageMaxHp;
    this.pendingExplosions = [];

    const { width } = GAME_CONFIG.world;

    // 1. 巡邏護盾
    if (modifiers.includes('moving_shield')) {
      this.shield = {
        x: width / 2,
        y: 432,
        width: 132,
        height: 11,
        phase: Math.random() * Math.PI * 2,
        speed: 1.45 + Math.min(1.2, stageNumber * 0.08),
        range: width * 0.3,
        hitFlash: 0,
      };
    } else {
      this.shield = null;
    }

    // 2. 雙向傳送門（下場入口 ↔ 上場側翼出口）
    if (modifiers.includes('portals')) {
      const flip = Math.random() < 0.5;
      const lowerX = flip ? width * 0.24 : width * 0.76;
      const upperX = flip ? width * 0.78 : width * 0.22;
      this.portals = {
        a: {
          x: lowerX,
          y: 404,
          radius: 17,
          color: '#4F748E',
          phase: 0,
        },
        b: {
          x: upperX,
          y: 66,
          radius: 17,
          color: '#D96B52',
          phase: Math.PI,
        },
      };
    } else {
      this.portals = null;
    }

    // 3. 倒數下壓牆
    this.pressEnabled = modifiers.includes('pressing_wall');
    this.pressInterval = Math.max(4.5, 8.0 - stageNumber * 0.25);
    this.pressTimer = this.pressInterval;
  }

  public clearTransient(): void {
    this.pendingExplosions = [];
  }

  public update(
    dt: number,
    bricks: Brick[],
    onBrickBrokenScore: (brick: Brick) => { points: number; combo: number },
    onWallBreach: () => void
  ): void {
    // 1. 更新巡邏護盾位置
    if (this.shield) {
      this.shield.phase += dt * this.shield.speed;
      this.shield.x = GAME_CONFIG.world.width / 2 + Math.sin(this.shield.phase) * this.shield.range;
      this.shield.hitFlash = Math.max(0, this.shield.hitFlash - dt * 5);
    }

    // 2. 更新傳送門旋轉相位
    if (this.portals) {
      this.portals.a.phase += dt * 3.2;
      this.portals.b.phase -= dt * 3.2;
    }

    // 3. 處理延遲連鎖爆炸
    this.processExplosions(dt, bricks, onBrickBrokenScore);

    // 4. 更新倒數下壓牆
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

      // 檢查是否有可破壞磚塊越過警戒線
      const breached = bricks.some(
        (b) => b.alive && !b.indestructible && b.bottom >= this.dangerLineY
      );
      if (breached) {
        // 整面牆回彈 4 格高度，並通知主引擎扣 1 條命（不直接秒殺，保留多命價值）
        for (const brick of bricks) {
          if (brick.alive) {
            brick.shiftDown(-68);
          }
        }
        this.pressTimer = this.pressInterval;
        onWallBreach();
      }
    }
  }

  /**
   * 處理單顆球與巡邏護盾、雙向傳送門的互動（於物理子步內呼叫）
   */
  public resolveBallInteractions(ball: Ball): void {
    if (ball.stuckToPaddle) return;

    // 1. 巡邏護盾反彈
    if (this.shield) {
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
      }
    }

    // 2. 雙向傳送門（冷卻時間避免反覆彈回）
    if (this.portals && ball.portalCooldown <= 0) {
      const { a, b } = this.portals;
      const distA = Math.hypot(ball.x - a.x, ball.y - a.y);
      const distB = Math.hypot(ball.x - b.x, ball.y - b.y);

      if (distA <= a.radius + ball.radius * 0.65) {
        this.warpBall(ball, a, b);
      } else if (distB <= b.radius + ball.radius * 0.65) {
        this.warpBall(ball, b, a);
      }
    }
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
    });
  }

  private queueBombExplosion(brick: Brick, delay: number): void {
    // 涵蓋精準 3×3 鄰近磚塊範圍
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

        if (target.indestructible) {
          target.takeDamage(1); // 僅觸發金屬閃爍
          continue;
        }

        const wasBomb = target.isBomb;
        const destroyed = target.takeDamage(exp.damage);
        if (destroyed) {
          const { points, combo } = onBrickBrokenScore(target);
          // 連鎖炸藥磚以微延遲繼續向外爆破，視覺與聽覺超解壓！
          if (wasBomb) {
            this.queueBombExplosion(target, 0.06);
          }
          // 注意：為避免 constructor 的 BRICK_BROKEN 再次排入重複爆炸，這裡僅讓非炸藥磚透過事件掉寶／計分，
          // 炸藥磚本身也送出事件但不重排（已在上方排好連鎖）
          if (!wasBomb) {
            this.bus.emit('BRICK_BROKEN', {
              brick: target,
              ball: null,
              pointsAwarded: points,
              combo,
              color: target.color,
            });
          } else {
            this.bus.emit('SCORE_CHANGED', { score: points, combo });
          }
        }
      }
    }
  }
}
