import { GAME_CONFIG } from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';
import type { Ball } from '../entities/Ball';
import type { Brick } from '../entities/Brick';
import type { Paddle } from '../entities/Paddle';

export interface CollisionOutcome {
  ballLost: boolean;
  brickBrokenCount: number;
}

/**
 * 負責所有幾何碰撞偵測與物理反彈。
 * 本身不直接處理音效、粒子或 UI，全部透過 EventBus 通知其他系統。
 */
export class CollisionSystem {
  private bus: EventBus;

  constructor(bus: EventBus) {
    this.bus = bus;
  }

  public resolve(
    ball: Ball,
    paddle: Paddle,
    bricks: Brick[],
    onBrickBrokenScore: (brick: Brick) => { points: number; combo: number }
  ): CollisionOutcome {
    const outcome: CollisionOutcome = {
      ballLost: false,
      brickBrokenCount: 0,
    };

    if (ball.stuckToPaddle) {
      return outcome;
    }

    const { width, height, wallPadding } = GAME_CONFIG.world;
    const minX = wallPadding + ball.radius;
    const maxX = width - wallPadding - ball.radius;
    const minY = wallPadding + ball.radius;

    // 1. 左右牆壁
    if (ball.x < minX) {
      ball.x = minX;
      ball.vx = Math.abs(ball.vx);
      this.bus.emit('WALL_HIT', { x: wallPadding, y: ball.y, normal: { x: 1, y: 0 } });
    } else if (ball.x > maxX) {
      ball.x = maxX;
      ball.vx = -Math.abs(ball.vx);
      this.bus.emit('WALL_HIT', {
        x: width - wallPadding,
        y: ball.y,
        normal: { x: -1, y: 0 },
      });
    }

    // 2. 頂部牆壁
    if (ball.y < minY) {
      ball.y = minY;
      ball.vy = Math.abs(ball.vy);
      this.bus.emit('WALL_HIT', { x: ball.x, y: wallPadding, normal: { x: 0, y: 1 } });
    }

    // 3. 底部出界
    if (ball.y - ball.radius > height + 12) {
      outcome.ballLost = true;
      return outcome;
    }

    // 4. 球 × 檔板（僅在球往下飛時判定，避免卡板）
    if (ball.vy > 0 && this.circleIntersectsRect(ball.x, ball.y, ball.radius, paddle.left, paddle.top, paddle.width, paddle.height)) {
      const rawRatio = (ball.x - paddle.x) / (paddle.width / 2);
      const hitRatio = Math.max(-1, Math.min(1, rawRatio));
      const maxRad = (GAME_CONFIG.paddle.maxBounceAngleDeg * Math.PI) / 180;

      // 加入一點檔板水平移動帶來的微旋球手感
      const englishOffset = Math.max(-0.18, Math.min(0.18, paddle.vx / 2800));
      const bounceAngle = Math.max(-maxRad, Math.min(maxRad, hitRatio * maxRad + englishOffset));

      ball.vx = Math.sin(bounceAngle) * ball.speed;
      ball.vy = -Math.cos(bounceAngle) * ball.speed;
      ball.y = paddle.top - ball.radius - 0.5;

      paddle.triggerHitFeedback();
      this.bus.emit('PADDLE_HIT', { ball, paddle, hitRatio });
    }

    // 5. 清理已經離開球體範圍的穿透中磚塊
    for (const overlapped of ball.piercingOverlap) {
      if (
        !overlapped.alive ||
        !this.circleIntersectsRect(
          ball.x,
          ball.y,
          ball.radius,
          overlapped.x,
          overlapped.y,
          overlapped.width,
          overlapped.height
        )
      ) {
        ball.piercingOverlap.delete(overlapped);
      }
    }

    // 6. 球 × 磚塊（每子步最多處理一顆，支援穿透不反彈）
    for (const brick of bricks) {
      if (!brick.alive) continue;
      if (ball.piercingOverlap.has(brick)) continue;

      if (!this.circleIntersectsRect(ball.x, ball.y, ball.radius, brick.x, brick.y, brick.width, brick.height)) {
        continue;
      }

      if (brick.indestructible) {
        // 不可破壞鋼牆：就算帶穿透也會強制反彈，且不消耗穿透次數
        this.resolveBrickBounce(ball, brick);
        brick.takeDamage(1);
        this.bus.emit('BRICK_HIT', {
          brick,
          ball,
          remainingHp: brick.hp,
        });
        break;
      }

      if (ball.remainingPierce > 0) {
        // 觸發穿透：不反彈，直接貫穿磚塊並扣一次穿透次數
        ball.remainingPierce -= 1;
        ball.piercingOverlap.add(brick);
      } else {
        this.resolveBrickBounce(ball, brick);
      }

      const destroyed = brick.takeDamage(1);
      if (destroyed) {
        outcome.brickBrokenCount += 1;
        ball.boostSpeed(GAME_CONFIG.ball.speedGainPerBrick);
        const { points, combo } = onBrickBrokenScore(brick);
        this.bus.emit('BRICK_BROKEN', {
          brick,
          ball,
          pointsAwarded: points,
          combo,
          color: brick.color,
        });
      } else {
        this.bus.emit('BRICK_HIT', {
          brick,
          ball,
          remainingHp: brick.hp,
        });
      }

      break;
    }

    // 7. 防止球陷入幾乎純水平的死循環
    const minVy = ball.speed * 0.2;
    if (Math.abs(ball.vy) < minVy) {
      const signY = ball.vy >= 0 ? 1 : -1;
      const signX = ball.vx >= 0 ? 1 : -1;
      ball.vy = signY * minVy;
      ball.vx = signX * Math.sqrt(Math.max(1, ball.speed * ball.speed - ball.vy * ball.vy));
    }

    return outcome;
  }

  private circleIntersectsRect(
    cx: number,
    cy: number,
    r: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): boolean {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= r * r;
  }

  private resolveBrickBounce(ball: Ball, brick: Brick): void {
    const overlapLeft = ball.x + ball.radius - brick.x;
    const overlapRight = brick.x + brick.width - (ball.x - ball.radius);
    const overlapTop = ball.y + ball.radius - brick.y;
    const overlapBottom = brick.y + brick.height - (ball.y - ball.radius);

    const minOverlapX = Math.min(overlapLeft, overlapRight);
    const minOverlapY = Math.min(overlapTop, overlapBottom);

    if (minOverlapX < minOverlapY) {
      if (overlapLeft < overlapRight) {
        ball.x = brick.x - ball.radius - 0.5;
        ball.vx = -Math.abs(ball.vx);
      } else {
        ball.x = brick.x + brick.width + ball.radius + 0.5;
        ball.vx = Math.abs(ball.vx);
      }
    } else {
      if (overlapTop < overlapBottom) {
        ball.y = brick.y - ball.radius - 0.5;
        ball.vy = -Math.abs(ball.vy);
      } else {
        ball.y = brick.y + brick.height + ball.radius + 0.5;
        ball.vy = Math.abs(ball.vy);
      }
    }
  }
}
