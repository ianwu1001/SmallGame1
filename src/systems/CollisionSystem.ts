import { GAME_CONFIG } from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';
import type { Ball } from '../entities/Ball';
import type { Brick } from '../entities/Brick';
import type { Paddle } from '../entities/Paddle';

export interface CollisionOutcome {
  ballLost: boolean;
  ballSwallowed: boolean;
  ballExpired: boolean;
  brickBrokenCount: number;
}

/**
 * 負責所有幾何碰撞偵測與物理反彈（支援穿透、鋼牆、護盾磚無敵、黑洞吞球、護衛免傷盾）。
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
    onBrickBrokenScore: (brick: Brick) => { points: number; combo: number },
    ghostActive = false
  ): CollisionOutcome {
    const outcome: CollisionOutcome = {
      ballLost: false,
      ballSwallowed: false,
      ballExpired: false,
      brickBrokenCount: 0,
    };

    if (ball.stuckToPaddle) {
      return outcome;
    }

    const { width, height, wallPadding } = GAME_CONFIG.world;
    const minX = wallPadding + ball.radius;
    const maxX = width - wallPadding - ball.radius;
    const minY = wallPadding + ball.radius;

    // 1. 左右牆壁（計入離板碰撞次數，歸零自動消散防卡死）
    if (ball.x < minX) {
      ball.x = minX;
      ball.vx = Math.abs(ball.vx);
      this.bus.emit('WALL_HIT', { x: wallPadding, y: ball.y, normal: { x: 1, y: 0 } });
      if (this.consumeBallBounce(ball, outcome)) return outcome;
    } else if (ball.x > maxX) {
      ball.x = maxX;
      ball.vx = -Math.abs(ball.vx);
      this.bus.emit('WALL_HIT', {
        x: width - wallPadding,
        y: ball.y,
        normal: { x: -1, y: 0 },
      });
      if (this.consumeBallBounce(ball, outcome)) return outcome;
    }

    // 2. 頂部牆壁
    if (ball.y < minY) {
      ball.y = minY;
      ball.vy = Math.abs(ball.vy);
      this.bus.emit('WALL_HIT', { x: ball.x, y: wallPadding, normal: { x: 0, y: 1 } });
      if (this.consumeBallBounce(ball, outcome)) return outcome;
    }

    // 3. 底部出界
    if (ball.y - ball.radius > height + 12) {
      outcome.ballLost = true;
      return outcome;
    }

    // 4. 球 × 檔板
    if (
      ball.vy > 0 &&
      this.circleIntersectsRect(
        ball.x,
        ball.y,
        ball.radius,
        paddle.left,
        paddle.top,
        paddle.width,
        paddle.height
      )
    ) {
      const rawRatio = (ball.x - paddle.x) / (paddle.width / 2);
      const hitRatio = Math.max(-1, Math.min(1, rawRatio));
      const maxRad = (GAME_CONFIG.paddle.maxBounceAngleDeg * Math.PI) / 180;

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

    // 6. 球 × 磚塊
    for (const brick of bricks) {
      if (!brick.alive) continue;
      if (ball.piercingOverlap.has(brick)) continue;

      // 幽靈狀態：直接穿過「不可阻擋」障礙（不可破壞鋼牆、無敵護盾磚、運作中黑洞磚），不反彈也不扣耐力！
      if (ghostActive && (brick.indestructible || brick.isInvincibleNow)) {
        continue;
      }

      if (
        !this.circleIntersectsRect(
          ball.x,
          ball.y,
          ball.radius,
          brick.x,
          brick.y,
          brick.width,
          brick.height
        )
      ) {
        continue;
      }

      const hitResult = brick.applyHit(1, false);

      if (hitResult === 'blackhole_swallow') {
        outcome.ballSwallowed = true;
        this.bus.emit('BLACKHOLE_SWALLOWED', { brick, x: ball.x, y: ball.y });
        return outcome;
      }

      if (hitResult === 'indestructible' || hitResult === 'invincible_blocked') {
        this.resolveBrickBounce(ball, brick);
        this.bus.emit('BRICK_HIT', { brick, ball, remainingHp: brick.hp });
        this.consumeBallBounce(ball, outcome);
        break;
      }

      if (hitResult === 'shield_activated') {
        this.resolveBrickBounce(ball, brick);
        this.bus.emit('SHIELD_BRICK_ACTIVATED', { brick });
        this.consumeBallBounce(ball, outcome);
        break;
      }

      if (hitResult === 'blackhole_activated') {
        this.resolveBrickBounce(ball, brick);
        this.bus.emit('BLACKHOLE_ACTIVATED', { brick });
        this.consumeBallBounce(ball, outcome);
        break;
      }

      if (hitResult === 'ward_blocked') {
        this.resolveBrickBounce(ball, brick);
        this.bus.emit('WARD_BLOCKED', { brick });
        this.consumeBallBounce(ball, outcome);
        break;
      }

      // 一般受傷或擊碎：若球有穿透充能則直接切穿不反彈
      if (ball.remainingPierce > 0) {
        ball.remainingPierce -= 1;
        ball.piercingOverlap.add(brick);
      } else {
        this.resolveBrickBounce(ball, brick);
      }

      if (hitResult === 'destroyed') {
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
      } else if (hitResult === 'damaged') {
        this.bus.emit('BRICK_HIT', {
          brick,
          ball,
          remainingHp: brick.hp,
        });
      }

      this.consumeBallBounce(ball, outcome);
      break;
    }

    if (outcome.ballExpired) {
      return outcome;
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

  private consumeBallBounce(ball: Ball, outcome: CollisionOutcome): boolean {
    if (ball.consumeBounce()) {
      outcome.ballExpired = true;
      this.bus.emit('BALL_EXPIRED', { x: ball.x, y: ball.y });
      return true;
    }
    return false;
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
