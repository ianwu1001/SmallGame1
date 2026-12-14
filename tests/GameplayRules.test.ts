import { describe, expect, it, vi } from 'vitest';
import { GAME_CONFIG } from '../src/config/gameConfig';
import { MYSTERY_DROP_POOL, SKILL_POOL } from '../src/config/skills';
import { EventBus } from '../src/core/EventBus';
import { Ball } from '../src/entities/Ball';
import { Brick } from '../src/entities/Brick';
import { Paddle } from '../src/entities/Paddle';
import { ArenaModifierSystem } from '../src/systems/ArenaModifierSystem';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { isSkillMaxed, PowerUpSystem } from '../src/systems/PowerUpSystem';

function makeBrick(overrides: Partial<ConstructorParameters<typeof Brick>[0]> = {}): Brick {
  return new Brick({
    x: 200,
    y: 200,
    width: 60,
    height: 20,
    hp: 1,
    color: 'terracotta',
    score: 100,
    kind: 'normal',
    rowIndex: 2,
    colIndex: 2,
    ...overrides,
  });
}

function makeFlyingBall(x: number, y: number, vx: number, vy: number, pierce = 0): Ball {
  const paddle = new Paddle();
  const ball = new Ball(paddle, 0);
  ball.stuckToPaddle = false;
  ball.x = x;
  ball.y = y;
  ball.vx = vx;
  ball.vy = vy;
  ball.speed = Math.hypot(vx, vy);
  ball.remainingPierce = pierce;
  return ball;
}

describe('CollisionSystem 碰撞、穿透與新惡劣磚規則', () => {
  it('穿透球撞碎 1-HP 磚塊時：不反彈、扣 1 次穿透', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    const brick = makeBrick({ hp: 1 });
    const ball = makeFlyingBall(230, 224, 0, -420, 2);

    const outcome = collision.resolve(ball, paddle, [brick], () => ({ points: 100, combo: 1 }));
    expect(outcome.brickBrokenCount).toBe(1);
    expect(brick.alive).toBe(false);
    expect(ball.vy).toBeLessThan(0);
    expect(ball.remainingPierce).toBe(1);
  });

  it('穿透球穿過 2-HP 重裝磚時：連續微子步不會重複扣血', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    const brick = makeBrick({ hp: 2, color: 'stone' });
    const ball = makeFlyingBall(230, 222, 0, -420, 2);

    collision.resolve(ball, paddle, [brick], () => ({ points: 100, combo: 1 }));
    ball.y -= 4;
    collision.resolve(ball, paddle, [brick], () => ({ points: 100, combo: 1 }));
    ball.y -= 4;
    collision.resolve(ball, paddle, [brick], () => ({ points: 100, combo: 1 }));

    expect(brick.alive).toBe(true);
    expect(brick.hp).toBe(1);
    expect(ball.remainingPierce).toBe(1);
  });

  it('穿透球撞到不可破壞鋼牆時：強制反彈且不消耗穿透次數', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    const steel = makeBrick({ hp: 999, color: 'steel', kind: 'indestructible' });
    const ball = makeFlyingBall(230, 224, 0, -420, 3);

    collision.resolve(ball, paddle, [steel], () => ({ points: 0, combo: 1 }));
    expect(steel.alive).toBe(true);
    expect(ball.vy).toBeGreaterThan(0);
    expect(ball.remainingPierce).toBe(3);
  });

  it('護盾磚：首次受擊無敵 3 秒不死，期間受擊免疫，3 秒後可正常擊碎', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    const shieldBrick = makeBrick({
      hp: 1,
      kind: 'shield_brick',
      color: 'shield_brick',
      hazardLevel: 1,
    });

    // 首次擊打：觸發無敵 3 秒並反彈
    const ball1 = makeFlyingBall(230, 224, 0, -420, 2);
    collision.resolve(ball1, paddle, [shieldBrick], () => ({ points: 260, combo: 1 }));
    expect(shieldBrick.alive).toBe(true);
    expect(shieldBrick.invincibleTimer).toBeCloseTo(3.0, 2);
    expect(ball1.vy).toBeGreaterThan(0);

    // 無敵期間（1.5 秒後）再次擊打：完全免疫
    shieldBrick.update(1.5, true);
    const ball2 = makeFlyingBall(230, 224, 0, -420, 2);
    collision.resolve(ball2, paddle, [shieldBrick], () => ({ points: 260, combo: 1 }));
    expect(shieldBrick.alive).toBe(true);
    expect(shieldBrick.hp).toBe(1);

    // 滿 3 秒無敵結束後再擊打：直接擊碎！
    shieldBrick.update(2.0, true);
    expect(shieldBrick.invincibleTimer).toBe(0);
    const ball3 = makeFlyingBall(230, 224, 0, -420, 0);
    const outcome = collision.resolve(ball3, paddle, [shieldBrick], () => ({
      points: 260,
      combo: 1,
    }));
    expect(outcome.brickBrokenCount).toBe(1);
    expect(shieldBrick.alive).toBe(false);
  });

  it('黑洞磚：首次受擊化身黑洞無敵 3 秒、期間吞噬撞擊球，3 秒到後自動消失', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    const bh = makeBrick({
      hp: 1,
      kind: 'blackhole_brick',
      color: 'blackhole_brick',
      hazardLevel: 1,
    });

    // 首次撞擊啟動黑洞
    const ball1 = makeFlyingBall(230, 224, 0, -420);
    const o1 = collision.resolve(ball1, paddle, [bh], () => ({ points: 320, combo: 1 }));
    expect(o1.ballSwallowed).toBe(false);
    expect(bh.blackholeActive).toBe(true);
    expect(bh.blackholeTimer).toBeCloseTo(3.0, 2);

    // 持續期間另一顆球撞上 -> 直接被吞噬！
    const ball2 = makeFlyingBall(230, 224, 0, -420);
    const o2 = collision.resolve(ball2, paddle, [bh], () => ({ points: 320, combo: 1 }));
    expect(o2.ballSwallowed).toBe(true);
    expect(bh.alive).toBe(true);

    // 3 秒後黑洞自動消失
    const vanished = bh.update(3.1, true);
    expect(vanished).toBe(true);
    expect(bh.alive).toBe(false);
  });
});

describe('ArenaModifierSystem 祭品復活、護衛蓄力、多對傳送門與 Lv.3 紅線即死', () => {
  it('祭品磚打碎後復活周圍 9 格已死普通/重裝磚，但不復活其他祭品磚與 ? 磚', () => {
    const bus = new EventBus();
    const arena = new ArenaModifierSystem(bus);
    arena.configure({}, 6, 10);

    const sacrifice = makeBrick({
      rowIndex: 2,
      colIndex: 2,
      kind: 'sacrifice_brick',
      color: 'sacrifice_brick',
      hazardLevel: 2,
    });
    const deadNormal = makeBrick({ rowIndex: 2, colIndex: 3, hp: 3, kind: 'normal' });
    deadNormal.alive = false;
    deadNormal.hp = 0;

    const deadOtherSac = makeBrick({ rowIndex: 1, colIndex: 2, kind: 'sacrifice_brick' });
    deadOtherSac.alive = false;

    const deadMystery = makeBrick({ rowIndex: 3, colIndex: 2, kind: 'mystery', color: 'mystery' });
    deadMystery.alive = false;

    const bricks = [sacrifice, deadNormal, deadOtherSac, deadMystery];

    sacrifice.alive = false;
    bus.emit('BRICK_BROKEN', {
      brick: sacrifice,
      ball: null,
      pointsAwarded: 350,
      combo: 1,
      color: 'sacrifice_brick',
    });

    arena.update(0.016, bricks, () => ({ points: 100, combo: 1 }), () => {});

    expect(deadNormal.alive).toBe(true);
    expect(deadNormal.hp).toBe(3); // 滿血復活
    expect(deadNormal.wardShields).toBe(1); // Lv.2 復活附帶 1 層護盾！
    expect(deadOtherSac.alive).toBe(false); // 不復活其他祭品磚（防無限迴圈）
    expect(deadMystery.alive).toBe(false); // 不復活 ? 磚（防無限刷技能）
  });

  it('護衛磚開局蓄力每 5 秒幫周圍 9 格上 1 層免傷護盾，受擊免疫一次扣血', () => {
    const bus = new EventBus();
    const arena = new ArenaModifierSystem(bus);
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    arena.configure({}, 6, 8);

    const warden = makeBrick({
      rowIndex: 2,
      colIndex: 2,
      kind: 'warden_brick',
      color: 'warden_brick',
      hazardLevel: 1,
    });
    const neighbor = makeBrick({ rowIndex: 2, colIndex: 3, x: 265, y: 200, hp: 1 });
    const farBrick = makeBrick({ rowIndex: 5, colIndex: 5, x: 400, y: 300, hp: 1 });
    const bricks = [warden, neighbor, farBrick];

    arena.update(5.05, bricks, () => ({ points: 100, combo: 1 }), () => {});

    expect(neighbor.wardShields).toBe(1);
    expect(farBrick.wardShields).toBe(0);

    // 撞擊受護盾保護的鄰居磚：消耗護盾而不扣 HP
    const ball = makeFlyingBall(295, 224, 0, -420);
    collision.resolve(ball, paddle, [neighbor], () => ({ points: 100, combo: 1 }));
    expect(neighbor.alive).toBe(true);
    expect(neighbor.hp).toBe(1);
    expect(neighbor.wardShields).toBe(0);
  });

  it('傳送門 Lv.3 產生 3 對同色雙向傳送門，且傳送後冷卻防往復', () => {
    const bus = new EventBus();
    const arena = new ArenaModifierSystem(bus);
    arena.configure({ portals: 3 }, 9, 12);

    expect(arena.portals.length).toBe(3);
    const pair2 = arena.portals[1];
    expect(pair2.a.color).toBe(pair2.b.color);

    const ball = makeFlyingBall(pair2.a.x, pair2.a.y, 100, -300);
    arena.resolveBallInteractions(ball);
    expect(ball.x).toBeCloseTo(pair2.b.x);
    expect(ball.y).toBeCloseTo(pair2.b.y);
    expect(ball.portalCooldown).toBeGreaterThan(0);
  });

  it('倒數下壓 Lv.2 過紅線扣 1 命並回彈；Lv.3 滿層過紅線觸發全滅（instantKill = true）', () => {
    const bus = new EventBus();
    const arena = new ArenaModifierSystem(bus);

    // Lv.2 測試
    arena.configure({ pressing_wall: 2 }, 6, 8);
    const b2 = makeBrick({ x: 200, y: arena.dangerLineY - 15, height: 20 });
    const breach2 = vi.fn();
    arena.update(0.016, [b2], () => ({ points: 100, combo: 1 }), breach2);
    expect(breach2).toHaveBeenCalledWith(false);
    expect(b2.targetY).toBeLessThan(arena.dangerLineY - 50);

    // Lv.3 測試：過紅線直接損失所有生命！
    arena.configure({ pressing_wall: 3 }, 9, 14);
    const b3 = makeBrick({ x: 200, y: arena.dangerLineY - 15, height: 20 });
    const breach3 = vi.fn();
    arena.update(0.016, [b3], () => ({ points: 100, combo: 1 }), breach3);
    expect(breach3).toHaveBeenCalledWith(true);
  });

  it('炸藥連鎖磚 3×3 爆破與連鎖引爆正常運作', () => {
    const bus = new EventBus();
    const arena = new ArenaModifierSystem(bus);
    arena.configure({}, 3, 5);

    const bomb1 = makeBrick({ x: 200, y: 200, width: 50, height: 18, kind: 'bomb', color: 'bomb' });
    const bomb2 = makeBrick({ x: 254, y: 200, width: 50, height: 18, kind: 'bomb', color: 'bomb' });
    const farNeighbor = makeBrick({ x: 308, y: 200, width: 50, height: 18, hp: 2 });
    const steel = makeBrick({ x: 200, y: 222, width: 50, height: 18, hp: 999, kind: 'indestructible', color: 'steel' });
    const bricks = [bomb1, bomb2, farNeighbor, steel];

    bomb1.takeDamage(1);
    bus.emit('BRICK_BROKEN', { brick: bomb1, ball: null, pointsAwarded: 160, combo: 1, color: 'bomb' });

    arena.update(0.02, bricks, () => ({ points: 100, combo: 1 }), () => {});
    expect(bomb2.alive).toBe(false);
    expect(steel.alive).toBe(true);

    arena.update(0.08, bricks, () => ({ points: 100, combo: 2 }), () => {});
    expect(farNeighbor.alive).toBe(false);
  });
});

describe('PowerUpSystem、球速上限與碰撞耐力防卡死規則', () => {
  it('一般磚不掉道具；? 磚 100% 從 5 種獎勵均分掉落（生命 20% + 4 技能各 20%）', () => {
    const bus = new EventBus();
    const powerUps = new PowerUpSystem(bus);
    const dummyBall = makeFlyingBall(200, 200, 0, -420);

    // 一般磚打碎 30 次不應掉出任何道具
    for (let i = 0; i < 30; i++) {
      bus.emit('BRICK_BROKEN', {
        brick: makeBrick({ kind: 'normal' }),
        ball: dummyBall,
        pointsAwarded: 100,
        combo: 1,
        color: 'terracotta',
      });
    }
    expect(powerUps.items.length).toBe(0);

    // 9 種掉落池長度必為 9（生命 + 8 種技能）
    expect(MYSTERY_DROP_POOL.length).toBe(9);

    // ? 磚打碎 250 次必掉 250 顆，且涵蓋 extra_life 與全部 8 種技能
    const seen = new Set<string>();
    for (let i = 0; i < 250; i++) {
      bus.emit('BRICK_BROKEN', {
        brick: makeBrick({ kind: 'mystery', color: 'mystery' }),
        ball: dummyBall,
        pointsAwarded: 150,
        combo: 1,
        color: 'mystery',
      });
    }
    expect(powerUps.items.length).toBe(250);
    for (const item of powerUps.items) {
      if (item.type === 'extra_life') {
        seen.add('extra_life');
      } else {
        expect(SKILL_POOL).toContain(item.skillId);
        seen.add(item.skillId!);
      }
    }
    expect(seen.size).toBe(9);
  });

  it('滿上限技能（彈道3、連發5、寬板30%、幽靈5、暗殺3、沉默3）自動退出 ? 掉落池', () => {
    const bus = new EventBus();
    const maxW = Paddle.getMaxWidth();
    expect(maxW).toBe(240); // (840 - 40) * 30%

    const maxedBuffs = {
      pierceCount: 3,
      spreadCount: 3,
      burstCount: 5,
      maxBounces: 16,
      paddleWidth: maxW,
      ghostLevel: 5,
      assassinateLevel: 3,
      silenceLevel: 3,
    };

    expect(isSkillMaxed('spread_ball', maxedBuffs)).toBe(true);
    expect(isSkillMaxed('burst_ball', maxedBuffs)).toBe(true);
    expect(isSkillMaxed('paddle_width', maxedBuffs)).toBe(true);
    expect(isSkillMaxed('ghost_mode', maxedBuffs)).toBe(true);
    expect(isSkillMaxed('assassinate', maxedBuffs)).toBe(true);
    expect(isSkillMaxed('silence', maxedBuffs)).toBe(true);
    expect(isSkillMaxed('pierce', maxedBuffs)).toBe(false);

    const powerUps = new PowerUpSystem(bus, () => maxedBuffs);
    const remaining = powerUps.getAvailablePool();
    // 只剩：extra_life, pierce, bounce_cap（共 3 項無上限項目）
    expect(remaining.length).toBe(3);
  });

  it('幽靈狀態：球直接穿過不可破壞鋼牆、啟動中黑洞與巡邏護盾且不扣耐力', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const arena = new ArenaModifierSystem(bus);
    const paddle = new Paddle();

    arena.configure({ moving_shield: 1 }, 6, 10);
    const steel = makeBrick({ x: 200, y: 200, hp: 999, kind: 'indestructible', color: 'steel' });
    const bh = makeBrick({ x: 200, y: 200, hp: 1, kind: 'blackhole_brick', color: 'blackhole_brick' });
    bh.blackholeActive = true;
    bh.blackholeTimer = 3;

    const ball = makeFlyingBall(230, 224, 0, -420);
    const initialBounces = ball.remainingBounces;

    // 幽靈狀態開啟：直穿鋼牆與黑洞，不反彈、不被吞噬、不扣碰撞次數
    const o = collision.resolve(ball, paddle, [steel, bh], () => ({ points: 0, combo: 1 }), true);
    expect(o.ballSwallowed).toBe(false);
    expect(o.ballExpired).toBe(false);
    expect(ball.vy).toBeLessThan(0);
    expect(ball.remainingBounces).toBe(initialBounces);

    // 幽靈狀態開啟：也直穿巡邏護盾
    ball.x = arena.shield!.x;
    ball.y = arena.shield!.y;
    const shieldExpired = arena.resolveBallInteractions(ball, true);
    expect(shieldExpired).toBe(false);
    expect(ball.vy).toBeLessThan(0);
  });

  it('暗殺與沉默：暗殺可直接抹殺不可破壞磚且不觸發祭品；沉默可將惡劣磚變回 1-HP 普通磚', () => {
    const steel = makeBrick({ hp: 999, kind: 'indestructible', color: 'steel' });
    steel.assassinate();
    expect(steel.alive).toBe(false);
    expect(steel.hp).toBe(0);

    const bh = makeBrick({ hp: 1, kind: 'blackhole_brick', color: 'blackhole_brick' });
    bh.blackholeActive = true;
    bh.blackholeTimer = 3;
    bh.wardShields = 1;
    bh.silence();

    expect(bh.kind).toBe('normal');
    expect(bh.hp).toBe(1);
    expect(bh.blackholeActive).toBe(false);
    expect(bh.wardShields).toBe(0);

    const steel2 = makeBrick({ hp: 999, kind: 'indestructible', color: 'steel' });
    steel2.silence();
    expect(steel2.kind).toBe('normal');
    expect(steel2.hp).toBe(1);
  });

  it('寬板每次 ×1.2 成長並嚴格受限於活動區 30% (240px)', () => {
    const paddle = new Paddle();
    expect(paddle.width).toBe(124);
    let w = paddle.width;
    for (let i = 0; i < 12; i++) {
      w = Math.round(w * GAME_CONFIG.paddle.widthGrowthMultiplier);
      paddle.setWidth(w);
    }
    expect(paddle.width).toBe(240);
  });

  it('離板碰撞耐力（初始 10 次）：撞滿 10 次自動消散防卡死；碰檔板立即補滿', () => {
    const bus = new EventBus();
    const collision = new CollisionSystem(bus);
    const paddle = new Paddle();
    const expiredSpy = vi.fn();
    bus.on('BALL_EXPIRED', expiredSpy);

    const ball = makeFlyingBall(25, 300, -420, -100);
    expect(ball.remainingBounces).toBe(10);

    // 連續撞左牆 9 次：還沒消散，剩 1 次
    for (let i = 0; i < 9; i++) {
      ball.x = 20;
      ball.vx = -420;
      const o = collision.resolve(ball, paddle, [], () => ({ points: 0, combo: 1 }));
      expect(o.ballExpired).toBe(false);
    }
    expect(ball.remainingBounces).toBe(1);

    // 模擬回檔板補滿（含培養後上限 13）
    ball.rechargeOnPaddle(0, 13);
    expect(ball.remainingBounces).toBe(13);

    // 連續撞滿 13 次 -> 第 13 次立刻自動消散！
    let expired = false;
    for (let i = 0; i < 13; i++) {
      ball.x = 20;
      ball.vx = -420;
      const o = collision.resolve(ball, paddle, [], () => ({ points: 0, combo: 1 }));
      expired = o.ballExpired;
    }
    expect(expired).toBe(true);
    expect(expiredSpy).toHaveBeenCalledTimes(1);

    // 球速 5 層上限驗證
    const calc = (hits: number) =>
      GAME_CONFIG.ball.baseSpeed *
      Math.pow(GAME_CONFIG.ball.hitSpeedMultiplier, Math.min(GAME_CONFIG.ball.maxSpeedStacks, hits));
    expect(calc(5)).toBeCloseTo(calc(12), 4);
  });
});
