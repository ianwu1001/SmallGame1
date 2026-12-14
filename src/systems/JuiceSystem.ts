import { GAME_CONFIG } from '../config/gameConfig';
import { SKILLS } from '../config/skills';
import { THEME } from '../config/theme';
import type { EventBus } from '../core/EventBus';
import type { FloatingText, Particle, Shockwave, Vec2 } from '../core/types';

/**
 * 手感與視覺回饋系統（Game Juice）
 * 透過監聽 EventBus 自動產生頓幀、微震、幾何碎片、擴散波紋與漂浮分數。
 */
export class JuiceSystem {
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public floatingTexts: FloatingText[] = [];
  public shakeOffset: Vec2 = { x: 0, y: 0 };

  private shakeMagnitude = 0;
  private hitStopTimer = 0;
  private hitStopCooldown = 0; // 避免多球同時狂碎時陷入連續頓幀卡頓

  private readonly maxParticles = 240;
  private readonly maxShockwaves = 28;
  private readonly maxFloatingTexts = 30;

  constructor(bus: EventBus) {
    bus.on('BRICK_BROKEN', ({ brick, pointsAwarded, combo, color }) => {
      const palette = THEME.bricks[color];
      if (this.hitStopCooldown <= 0) {
        this.hitStopTimer = Math.max(this.hitStopTimer, GAME_CONFIG.juice.hitStopBreakSec);
        this.hitStopCooldown = 0.14;
      }
      this.addShake(GAME_CONFIG.juice.shakeBrickBreak + Math.min(combo * 0.35, 2.5));

      this.spawnParticles(
        brick.centerX,
        brick.centerY,
        palette.fill,
        GAME_CONFIG.juice.particlesPerBreak
      );
      this.spawnShockwave(brick.centerX, brick.centerY, palette.fill, 40, 2.0);

      const label = combo > 1 ? `+${pointsAwarded} ×${combo}` : `+${pointsAwarded}`;
      this.spawnFloatingText(brick.centerX, brick.centerY - 4, label, palette.fill, combo > 2 ? 1.12 : 0.96);
    });

    bus.on('BRICK_HIT', ({ brick }) => {
      const palette = THEME.bricks[brick.color];
      if (this.hitStopCooldown <= 0) {
        this.hitStopTimer = Math.max(this.hitStopTimer, GAME_CONFIG.juice.hitStopDamageSec);
        this.hitStopCooldown = 0.14;
      }
      this.addShake(GAME_CONFIG.juice.shakeBrickHit);
      this.spawnParticles(
        brick.centerX,
        brick.centerY,
        palette.accent,
        GAME_CONFIG.juice.particlesPerHit
      );
      this.spawnShockwave(brick.centerX, brick.centerY, THEME.ink, 26, 1.4);
    });

    bus.on('PADDLE_HIT', ({ ball }) => {
      this.addShake(GAME_CONFIG.juice.shakePaddleHit);
      this.spawnShockwave(ball.x, ball.y + ball.radius, THEME.paddleAccent, 24, 1.5);
    });

    bus.on('WALL_HIT', ({ x, y }) => {
      this.spawnShockwave(x, y, THEME.inkSoft, 18, 1.2);
    });

    bus.on('LIFE_LOST', ({ x, y }) => {
      this.addShake(GAME_CONFIG.juice.shakeLifeLost);
      this.spawnParticles(x, y - 10, THEME.paddleAccent, 14);
    });

    bus.on('POWERUP_COLLECTED', ({ powerUp, type, skillId }) => {
      if (type === 'skill' && skillId) {
        const def = SKILLS[skillId];
        this.addShake(2.2);
        this.spawnParticles(powerUp.x, powerUp.y, def.color, 14);
        this.spawnShockwave(powerUp.x, powerUp.y, def.color, 48, 2.4);
        this.spawnFloatingText(powerUp.x, powerUp.y - 12, def.name, def.color, 1.22);
        return;
      }

      const sage = THEME.bricks.sage.fill;
      this.addShake(1.6);
      this.spawnParticles(powerUp.x, powerUp.y, sage, 12);
      this.spawnShockwave(powerUp.x, powerUp.y, sage, 42, 2.2);
      this.spawnFloatingText(powerUp.x, powerUp.y - 12, '+1 LIFE', sage, 1.2);
    });

    bus.on('BOMB_EXPLODED', ({ x, y, radius }) => {
      this.addShake(6.2);
      this.spawnParticles(x, y, THEME.bricks.bomb.fill, 18);
      this.spawnParticles(x, y, THEME.bricks.ochre.fill, 8);
      this.spawnShockwave(x, y, THEME.bricks.bomb.fill, radius * 1.15, 3.2);
      this.spawnFloatingText(x, y - 6, 'BOOM!', THEME.bricks.bomb.fill, 1.25);
    });

    bus.on('PORTAL_WARPED', ({ fromX, fromY, toX, toY, color }) => {
      this.spawnShockwave(fromX, fromY, color, 34, 2);
      this.spawnShockwave(toX, toY, color, 38, 2.2);
    });

    bus.on('SHIELD_BRICK_ACTIVATED', ({ brick }) => {
      this.addShake(2.2);
      this.spawnShockwave(brick.centerX, brick.centerY, THEME.bricks.shield_brick.accent, 38, 2.4);
      this.spawnFloatingText(brick.centerX, brick.centerY - 6, 'INVINCIBLE', THEME.bricks.shield_brick.fill, 0.95);
    });

    bus.on('BLACKHOLE_ACTIVATED', ({ brick }) => {
      this.addShake(3.4);
      this.spawnShockwave(brick.centerX, brick.centerY, '#544669', 48, 2.8);
      this.spawnFloatingText(brick.centerX, brick.centerY - 6, 'VOID OPEN', '#18181D', 1.05);
    });

    bus.on('BLACKHOLE_SWALLOWED', ({ x, y }) => {
      this.addShake(4.2);
      this.spawnParticles(x, y, '#18181D', 12);
      this.spawnShockwave(x, y, '#544669', 36, 2.4);
      this.spawnFloatingText(x, y - 6, 'SWALLOWED', '#544669', 1.0);
    });

    bus.on('BLACKHOLE_VANISHED', ({ brick }) => {
      this.spawnParticles(brick.centerX, brick.centerY, '#544669', 10);
      this.spawnShockwave(brick.centerX, brick.centerY, '#18181D', 34, 1.8);
    });

    bus.on('BALL_EXPIRED', ({ x, y }) => {
      this.spawnParticles(x, y, THEME.inkMuted, 6);
      this.spawnShockwave(x, y, THEME.inkSoft, 22, 1.4);
    });

    bus.on('GHOST_ACTIVATED', () => {
      this.spawnFloatingText(GAME_CONFIG.world.width / 2, 468, 'GHOST PHASE', '#5B8FB9', 1.12);
    });

    bus.on('BRICK_ASSASSINATED', ({ brick }) => {
      this.addShake(4.8);
      this.spawnParticles(brick.centerX, brick.centerY, '#A83333', 14);
      this.spawnShockwave(brick.centerX, brick.centerY, '#A83333', 56, 2.8);
      this.spawnFloatingText(brick.centerX, brick.centerY - 8, 'ASSASSINATE!', '#A83333', 1.2);
    });

    bus.on('BRICK_SILENCED', ({ brick }) => {
      this.addShake(2.4);
      this.spawnParticles(brick.centerX, brick.centerY, '#6C667E', 10);
      this.spawnShockwave(brick.centerX, brick.centerY, '#6C667E', 50, 2.4);
      this.spawnFloatingText(brick.centerX, brick.centerY - 8, 'SILENCED', '#6C667E', 1.1);
    });

    bus.on('SACRIFICE_REVIVED', ({ brick, revivedCount }) => {
      this.addShake(4.0);
      this.spawnShockwave(brick.centerX, brick.centerY, THEME.bricks.sacrifice_brick.fill, 74, 2.6);
      this.spawnFloatingText(
        brick.centerX,
        brick.centerY - 8,
        `REVIVE ×${revivedCount}`,
        THEME.bricks.sacrifice_brick.fill,
        1.15
      );
    });

    bus.on('WARDEN_CAST', ({ brick }) => {
      this.spawnShockwave(brick.centerX, brick.centerY, THEME.bricks.warden_brick.accent, 66, 2.0);
    });

    bus.on('WARD_BLOCKED', ({ brick }) => {
      this.spawnShockwave(brick.centerX, brick.centerY, '#FFFFFF', 26, 2.0);
    });

    bus.on('SHIELD_HIT', ({ x, y }) => {
      this.addShake(1.8);
      this.spawnShockwave(x, y, THEME.ink, 26, 1.8);
    });

    bus.on('WALL_PRESSED', () => {
      this.addShake(2.6);
    });

    bus.on('WALL_BREACHED', () => {
      this.addShake(9);
    });
  }

  public clear(): void {
    this.particles = [];
    this.shockwaves = [];
    this.floatingTexts = [];
    this.shakeMagnitude = 0;
    this.hitStopTimer = 0;
    this.hitStopCooldown = 0;
    this.shakeOffset = { x: 0, y: 0 };
  }

  /**
   * 回傳是否正處於頓幀期間（true 時主引擎暫停物理更新，但特效照常推進）
   */
  public consumeHitStop(dt: number): boolean {
    if (this.hitStopCooldown > 0) {
      this.hitStopCooldown = Math.max(0, this.hitStopCooldown - dt);
    }
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return true;
    }
    return false;
  }

  public update(dt: number): void {
    // 1. 螢幕微震衰減
    if (this.shakeMagnitude > 0.05) {
      const angle = Math.random() * Math.PI * 2;
      this.shakeOffset.x = Math.cos(angle) * this.shakeMagnitude;
      this.shakeOffset.y = Math.sin(angle) * this.shakeMagnitude;
      this.shakeMagnitude *= Math.exp(-GAME_CONFIG.juice.shakeDecay * dt);
    } else {
      this.shakeMagnitude = 0;
      this.shakeOffset.x = 0;
      this.shakeOffset.y = 0;
    }

    // 2. 幾何碎片更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 320 * dt; // 輕微重力
      p.vx *= Math.pow(0.96, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }

    // 3. 擴散波紋更新
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += (s.maxRadius - s.radius) * Math.min(1, dt * 11);
      s.alpha -= dt * 2.8;
      if (s.alpha <= 0.01) {
        this.shockwaves.splice(i, 1);
      }
    }

    // 4. 漂浮分數更新
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.92, dt * 60);
      t.alpha = Math.min(1, (t.life / t.maxLife) * 1.4);
    }
  }

  private addShake(amount: number): void {
    this.shakeMagnitude = Math.min(10, Math.max(this.shakeMagnitude, amount));
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    const shapes: Particle['shape'][] = ['rect', 'circle', 'diamond'];
    const available = Math.max(0, this.maxParticles - this.particles.length);
    const actualCount = Math.min(count, available);
    for (let i = 0; i < actualCount; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const speed = 90 + Math.random() * 210;
      const maxLife = 0.32 + Math.random() * 0.28;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: 3.5 + Math.random() * 4.5,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 10,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        shape: shapes[i % shapes.length],
      });
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    color: string,
    maxRadius: number,
    lineWidth: number
  ): void {
    if (this.shockwaves.length >= this.maxShockwaves) {
      this.shockwaves.shift();
    }
    this.shockwaves.push({
      x,
      y,
      radius: 4,
      maxRadius,
      color,
      alpha: 0.72,
      lineWidth,
    });
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number
  ): void {
    if (this.floatingTexts.length >= this.maxFloatingTexts) {
      this.floatingTexts.shift();
    }
    const maxLife = 0.65;
    this.floatingTexts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      alpha: 1,
      life: maxLife,
      maxLife,
      scale,
    });
  }
}
