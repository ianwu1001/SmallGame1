import { GAME_CONFIG } from '../config/gameConfig';
import { SKILLS } from '../config/skills';
import { THEME } from '../config/theme';
import type { GlobalBuffs } from '../core/types';
import type { Ball } from '../entities/Ball';
import type { Brick } from '../entities/Brick';
import type { Paddle } from '../entities/Paddle';
import type { PowerUp } from '../entities/PowerUp';
import type { ArenaModifierSystem } from '../systems/ArenaModifierSystem';
import type { JuiceSystem } from '../systems/JuiceSystem';

export interface RenderState {
  paddle: Paddle;
  balls: Ball[];
  bricks: Brick[];
  powerUps: PowerUp[];
  arena: ArenaModifierSystem;
  juice: JuiceSystem;
  buffs: GlobalBuffs;
  stageLabel: string;
}

/**
 * 極簡幾何現代風渲染器（Canvas 2D）
 * 邏輯層與繪圖層完全分離：只讀取狀態、不修改任何遊戲資料。
 */
export class MinimalRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to initialize Canvas 2D context');
    }
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = GAME_CONFIG.world;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public render(state: RenderState): void {
    const ctx = this.ctx;
    const { width, height } = GAME_CONFIG.world;

    ctx.save();
    ctx.fillStyle = THEME.canvasBg;
    ctx.fillRect(0, 0, width, height);

    // 套用輕微震動偏移
    ctx.translate(state.juice.shakeOffset.x, state.juice.shakeOffset.y);

    this.drawBackdrop(ctx, state.stageLabel);
    this.drawArenaDangerLine(ctx, state.arena);
    this.drawPortals(ctx, state.arena);
    this.drawShockwaves(ctx, state.juice);
    this.drawBricks(ctx, state.bricks);
    this.drawShield(ctx, state.arena);
    this.drawPowerUps(ctx, state.powerUps);
    for (const ball of state.balls) {
      this.drawBallTrail(ctx, ball);
      this.drawAimGuide(ctx, ball, state.buffs.spreadCount, state.buffs.burstCount);
    }
    this.drawPaddle(ctx, state.paddle);
    for (const ball of state.balls) {
      this.drawBall(ctx, ball);
    }
    this.drawParticles(ctx, state.juice);
    this.drawFloatingTexts(ctx, state.juice);

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, stageLabel: string): void {
    const { width, height, wallPadding, gridSpacing } = GAME_CONFIG.world;

    // 內場微暖底面
    ctx.fillStyle = THEME.canvasSurface;
    this.roundRect(
      ctx,
      wallPadding,
      wallPadding,
      width - wallPadding * 2,
      height - wallPadding * 2,
      14
    );
    ctx.fill();

    // 細緻建築製圖格線
    ctx.save();
    this.roundRect(
      ctx,
      wallPadding,
      wallPadding,
      width - wallPadding * 2,
      height - wallPadding * 2,
      14
    );
    ctx.clip();

    ctx.strokeStyle = THEME.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = wallPadding + gridSpacing; x < width - wallPadding; x += gridSpacing) {
      ctx.moveTo(x + 0.5, wallPadding);
      ctx.lineTo(x + 0.5, height - wallPadding);
    }
    for (let y = wallPadding + gridSpacing; y < height - wallPadding; y += gridSpacing) {
      ctx.moveTo(wallPadding, y + 0.5);
      ctx.lineTo(width - wallPadding, y + 0.5);
    }
    ctx.stroke();

    // 場地底部極簡水印字樣
    ctx.fillStyle = 'rgba(30, 32, 34, 0.05)';
    ctx.font = '600 11px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.letterSpacing = '3px';
    ctx.fillText(stageLabel, width / 2, height - wallPadding - 10);
    ctx.restore();

    // 外框極細線
    ctx.strokeStyle = THEME.borderLine;
    ctx.lineWidth = 1.25;
    this.roundRect(
      ctx,
      wallPadding,
      wallPadding,
      width - wallPadding * 2,
      height - wallPadding * 2,
      14
    );
    ctx.stroke();
  }

  private drawBricks(ctx: CanvasRenderingContext2D, bricks: Brick[]): void {
    const r = GAME_CONFIG.bricks.cornerRadius;

    for (const brick of bricks) {
      if (!brick.alive) continue;

      const palette = THEME.bricks[brick.color];
      const easeSpawn = 1 - Math.pow(1 - brick.spawnProgress, 3);
      const scale = easeSpawn * brick.scalePop;

      ctx.save();
      ctx.translate(brick.centerX, brick.centerY);
      ctx.scale(scale, scale);

      const hw = brick.width / 2;
      const hh = brick.height / 2;

      // 柔和立體陰影
      ctx.fillStyle = palette.shadow;
      this.roundRect(ctx, -hw, -hh + 3.5, brick.width, brick.height, r);
      ctx.fill();

      // 磚塊本體
      ctx.fillStyle = brick.hitFlash > 0.25 ? '#FFFFFF' : palette.fill;
      this.roundRect(ctx, -hw, -hh, brick.width, brick.height, r);
      ctx.fill();

      // 頂部細緻高光條（幾何工藝感）
      ctx.fillStyle = brick.hitFlash > 0.25 ? '#FFFFFF' : palette.accent;
      const highlightH = Math.max(2, Math.min(3.5, brick.height * 0.16));
      this.roundRect(ctx, -hw + 1.5, -hh + 1, brick.width - 3, highlightH, 1.5);
      ctx.fill();

      // ? 神秘技能磚塊：細緻內框＋呼吸光澤＋依磚高自動縮放的俐落問號
      if (brick.isMystery) {
        const pulse = 0.55 + Math.sin(brick.shimmerPhase) * 0.28;
        ctx.strokeStyle = `rgba(246, 243, 236, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 1;
        this.roundRect(
          ctx,
          -hw + 2,
          -hh + 2,
          brick.width - 4,
          brick.height - 4,
          Math.max(1.5, r - 1.5)
        );
        ctx.stroke();

        const fontSize = Math.max(9, Math.min(13, Math.round(brick.height * 0.78)));
        ctx.fillStyle = THEME.canvasBg;
        ctx.font = `800 ${fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 0.5);
      } else if (brick.indestructible) {
        // 不可破壞鋼牆：極簡工業對角斜紋＋雙側鉚釘點
        ctx.strokeStyle = 'rgba(246, 243, 236, 0.22)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(-hw + 6, hh - 3);
        ctx.lineTo(-hw + 14, -hh + 3);
        ctx.moveTo(hw - 14, hh - 3);
        ctx.lineTo(hw - 6, -hh + 3);
        ctx.stroke();

        ctx.fillStyle = 'rgba(246, 243, 236, 0.65)';
        ctx.beginPath();
        ctx.arc(-hw + 5, 0, 1.4, 0, Math.PI * 2);
        ctx.arc(hw - 5, 0, 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (brick.isBomb) {
        // 3×3 炸藥連鎖磚：脈動核心菱形
        const pulse = 0.7 + Math.sin(brick.shimmerPhase) * 0.3;
        const d = Math.max(3.5, Math.min(5.5, brick.height * 0.34));
        ctx.fillStyle = `rgba(246, 243, 236, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(0, -d);
        ctx.lineTo(d, 0);
        ctx.lineTo(0, d);
        ctx.lineTo(-d, 0);
        ctx.closePath();
        ctx.fill();
      } else if (brick.hp > 1) {
        // 多血量重裝磚（3HP、5HP、無上限高血量）：直接印出清晰剩餘血量數字！
        const fontSize = Math.max(9, Math.min(12, Math.round(brick.height * 0.72)));
        ctx.fillStyle = THEME.canvasBg;
        ctx.font = `800 ${fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(brick.hp), 0, 0.5);
      }

      ctx.restore();
    }
  }

  private drawPaddle(ctx: CanvasRenderingContext2D, paddle: Paddle): void {
    const r = GAME_CONFIG.paddle.cornerRadius;
    const x = paddle.left;
    const y = paddle.top + paddle.recoilY;

    ctx.save();

    // 柔和陰影
    ctx.fillStyle = THEME.paddleShadow;
    this.roundRect(ctx, x, y + 4.5, paddle.width, paddle.height, r);
    ctx.fill();

    // 檔板本體
    ctx.fillStyle = THEME.paddleFill;
    this.roundRect(ctx, x, y, paddle.width, paddle.height, r);
    ctx.fill();

    // 中央核心視覺錨點（擊球時發亮）
    const accentW = 24 + paddle.hitFlash * 16;
    ctx.fillStyle = paddle.hitFlash > 0.2 ? '#F6F3EC' : THEME.paddleAccent;
    this.roundRect(
      ctx,
      paddle.x - accentW / 2,
      y + paddle.height / 2 - 2,
      accentW,
      4,
      2
    );
    ctx.fill();

    ctx.restore();
  }

  private drawArenaDangerLine(ctx: CanvasRenderingContext2D, arena: ArenaModifierSystem): void {
    if (!arena.pressEnabled) return;

    const { width, wallPadding } = GAME_CONFIG.world;
    const y = arena.dangerLineY;
    const progress = 1 - Math.max(0, arena.pressTimer / arena.pressInterval);

    ctx.save();
    // 警戒虛線
    ctx.strokeStyle = 'rgba(196, 69, 54, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(wallPadding + 8, y);
    ctx.lineTo(width - wallPadding - 8, y);
    ctx.stroke();

    // 下壓倒數進度條（在場地最頂端細緻呈現）
    ctx.setLineDash([]);
    const barW = (width - wallPadding * 2 - 28) * progress;
    ctx.fillStyle = 'rgba(196, 69, 54, 0.55)';
    this.roundRect(ctx, wallPadding + 14, wallPadding + 6, Math.max(4, barW), 3, 1.5);
    ctx.fill();
    ctx.restore();
  }

  private drawShield(ctx: CanvasRenderingContext2D, arena: ArenaModifierSystem): void {
    const s = arena.shield;
    if (!s) return;

    const x = s.x - s.width / 2;
    const y = s.y - s.height / 2;
    const r = s.height / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(30, 32, 34, 0.14)';
    this.roundRect(ctx, x, y + 3.5, s.width, s.height, r);
    ctx.fill();

    ctx.fillStyle = s.hitFlash > 0.2 ? THEME.paddleAccent : '#3A3E42';
    this.roundRect(ctx, x, y, s.width, s.height, r);
    ctx.fill();

    ctx.fillStyle = 'rgba(246, 243, 236, 0.75)';
    this.roundRect(ctx, s.x - 16, s.y - 1.5, 32, 3, 1.5);
    ctx.fill();
    ctx.restore();
  }

  private drawPortals(ctx: CanvasRenderingContext2D, arena: ArenaModifierSystem): void {
    if (!arena.portals) return;
    const nodes = [arena.portals.a, arena.portals.b];

    for (const node of nodes) {
      ctx.save();
      ctx.translate(node.x, node.y);

      // 外圈慢速旋轉虛線環
      ctx.rotate(node.phase);
      ctx.strokeStyle = node.color;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, node.radius, 0, Math.PI * 2);
      ctx.stroke();

      // 內圈實心半透核心
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = node.color;
      ctx.beginPath();
      ctx.arc(0, 0, node.radius - 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.9;
      ctx.fillStyle = node.color;
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawPowerUps(ctx: CanvasRenderingContext2D, powerUps: PowerUp[]): void {
    const sage = THEME.bricks.sage;

    for (const item of powerUps) {
      if (!item.alive) continue;

      const isSkill = item.type === 'skill' && item.skillId;
      const skillDef = isSkill && item.skillId ? SKILLS[item.skillId] : null;
      const fill = skillDef ? skillDef.color : sage.fill;
      const shadow = skillDef ? skillDef.shadow : sage.shadow;
      const label = skillDef ? skillDef.shortLabel : '+1';

      const pulse = 1 + Math.sin(item.pulsePhase) * 0.06;
      const hw = item.width / 2;
      const hh = item.height / 2;

      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.scale(pulse, pulse);

      // 外圈柔和光環暗示可拾取
      ctx.strokeStyle = shadow;
      ctx.lineWidth = 1.8;
      this.roundRect(ctx, -hw - 3, -hh - 3, item.width + 6, item.height + 6, hh + 3);
      ctx.stroke();

      // 陰影
      ctx.fillStyle = shadow;
      this.roundRect(ctx, -hw, -hh + 3, item.width, item.height, hh);
      ctx.fill();

      // 膠囊本體
      ctx.fillStyle = fill;
      this.roundRect(ctx, -hw, -hh, item.width, item.height, hh);
      ctx.fill();

      // 簡潔文字標籤 (+1 / PRC / +BALL)
      ctx.fillStyle = THEME.canvasBg;
      ctx.font = '800 9.5px "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.5);

      ctx.restore();
    }
  }

  private drawBallTrail(ctx: CanvasRenderingContext2D, ball: Ball): void {
    const len = ball.trail.length;
    if (len === 0) return;

    const speedRatio = Math.min(2.5, ball.speed / GAME_CONFIG.ball.baseSpeed);
    const maxAlpha = Math.min(0.55, 0.24 + (speedRatio - 1) * 0.18);

    ctx.save();
    for (let i = 0; i < len; i++) {
      const pt = ball.trail[i];
      const t = 1 - i / len;
      ctx.globalAlpha = t * maxAlpha;
      ctx.fillStyle = THEME.paddleAccent;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, ball.radius * (0.35 + t * 0.58), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAimGuide(
    ctx: CanvasRenderingContext2D,
    ball: Ball,
    spreadCount: number,
    burstCount: number
  ): void {
    if (!ball.stuckToPaddle) return;

    const baseAngle = ball.getAimAngleRad();
    const count = Math.max(1, spreadCount);
    const desiredSpread = (GAME_CONFIG.ball.launchSpreadDeg * Math.PI) / 180;
    const maxTotalArc = (108 * Math.PI) / 180;
    const stepRad = count > 1 ? Math.min(desiredSpread, maxTotalArc / (count - 1)) : 0;
    const len = 58;
    const visibleDots = Math.min(5, Math.max(1, burstCount));

    ctx.save();
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * stepRad;
      const angle = Math.max(-Math.PI + 0.36, Math.min(-0.36, baseAngle + offset));

      const startX = ball.x + Math.cos(angle) * (ball.radius + 6);
      const startY = ball.y + Math.sin(angle) * (ball.radius + 6);
      const endX = ball.x + Math.cos(angle) * (ball.radius + len);
      const endY = ball.y + Math.sin(angle) * (ball.radius + len);

      ctx.strokeStyle = 'rgba(217, 107, 82, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // 沿著軌跡畫出連發圓點（1 顆代表單發，多顆代表同軌跡連發串珠！）
      ctx.setLineDash([]);
      for (let b = 0; b < visibleDots; b++) {
        const dist = ball.radius + len - b * 9;
        const dx = ball.x + Math.cos(angle) * dist;
        const dy = ball.y + Math.sin(angle) * dist;
        ctx.fillStyle = b === 0 ? THEME.paddleAccent : '#7E6887';
        ctx.beginPath();
        ctx.arc(dx, dy, b === 0 ? 2.8 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawBall(ctx: CanvasRenderingContext2D, ball: Ball): void {
    ctx.save();

    // 若球帶有穿透充能，外層顯示細緻陶橘光環提示「貫穿模式」
    if (ball.remainingPierce > 0 && !ball.stuckToPaddle) {
      ctx.strokeStyle = 'rgba(217, 107, 82, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 陰影
    ctx.fillStyle = 'rgba(30, 32, 34, 0.16)';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y + 3, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    // 球體主圓
    ctx.fillStyle = ball.remainingPierce > 0 && !ball.stuckToPaddle ? THEME.paddleAccent : THEME.ballFill;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    // 中心極簡高光點
    ctx.fillStyle = THEME.ballCore;
    ctx.beginPath();
    ctx.arc(ball.x - 2, ball.y - 2, ball.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, juice: JuiceSystem): void {
    ctx.save();
    for (const s of juice.shockwaves) {
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.lineWidth;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, juice: JuiceSystem): void {
    ctx.save();
    for (const p of juice.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        const s = p.size * 0.65;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, juice: JuiceSystem): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of juice.floatingTexts) {
      ctx.globalAlpha = t.alpha;
      ctx.fillStyle = t.color;
      ctx.font = `700 ${Math.round(13 * t.scale)}px "Inter", "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
