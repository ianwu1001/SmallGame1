import { GAME_CONFIG } from '../config/gameConfig';
import { MYSTERY_DROP_POOL, type MysteryDropEntry, type SkillId } from '../config/skills';
import type { EventBus } from '../core/EventBus';
import type { GlobalBuffs } from '../core/types';
import { Paddle } from '../entities/Paddle';
import { PowerUp } from '../entities/PowerUp';

export interface CollectResult {
  lives: number;
  buffs: GlobalBuffs;
}

/**
 * 檢查指定技能是否已達滿層上限（滿層後自動移出 ? 磚掉落池，不抽廢卡）
 */
export function isSkillMaxed(skillId: SkillId, buffs?: GlobalBuffs): boolean {
  if (!buffs) return false;
  switch (skillId) {
    case 'spread_ball':
      return buffs.spreadCount >= GAME_CONFIG.ball.maxSpreadCount;
    case 'burst_ball':
      return buffs.burstCount >= GAME_CONFIG.ball.maxBurstCount;
    case 'paddle_width':
      return buffs.paddleWidth >= Paddle.getMaxWidth();
    case 'ghost_mode':
      return buffs.ghostLevel >= GAME_CONFIG.skills.ghostMaxLevel;
    case 'assassinate':
      return buffs.assassinateLevel >= GAME_CONFIG.skills.assassinateMaxLevel;
    case 'silence':
      return buffs.silenceLevel >= GAME_CONFIG.skills.silenceMaxLevel;
    default:
      return false;
  }
}

/**
 * 事件驅動的道具掉落與拾取系統：
 * - 只有 ? 神秘磚打碎會掉落獎勵（100% 掉落）
 * - 自動過濾已滿上限的技能，其餘可用獎勵均分機率
 */
export class PowerUpSystem {
  public items: PowerUp[] = [];
  private bus: EventBus;
  private getBuffs?: () => GlobalBuffs;

  constructor(bus: EventBus, getBuffs?: () => GlobalBuffs) {
    this.bus = bus;
    this.getBuffs = getBuffs;

    bus.on('BRICK_BROKEN', ({ brick }) => {
      if (!brick.isMystery) return;

      const entry = this.pickMysteryDrop();
      const drop =
        entry.type === 'extra_life'
          ? new PowerUp(brick.centerX, brick.centerY, 'extra_life')
          : new PowerUp(brick.centerX, brick.centerY, 'skill', entry.skillId);

      this.items.push(drop);
      this.bus.emit('POWERUP_SPAWNED', { powerUp: drop });
    });
  }

  public clear(): void {
    this.items = [];
  }

  public update(dt: number, paddle: Paddle, onCollect: (item: PowerUp) => CollectResult): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.update(dt);

      if (!item.alive) {
        this.items.splice(i, 1);
        continue;
      }

      if (this.intersectsPaddle(item, paddle)) {
        item.alive = false;
        this.items.splice(i, 1);
        const result = onCollect(item);
        this.bus.emit('POWERUP_COLLECTED', {
          powerUp: item,
          type: item.type,
          skillId: item.skillId,
          newLives: result.lives,
          buffs: result.buffs,
        });
      }
    }
  }

  public getAvailablePool(): MysteryDropEntry[] {
    const buffs = this.getBuffs?.();
    return MYSTERY_DROP_POOL.filter((entry) => {
      if (entry.type === 'extra_life') return true;
      return !isSkillMaxed(entry.skillId, buffs);
    });
  }

  private pickMysteryDrop(): MysteryDropEntry {
    const pool = this.getAvailablePool();
    const idx = Math.floor(Math.random() * pool.length);
    return pool[idx];
  }

  private intersectsPaddle(item: PowerUp, paddle: Paddle): boolean {
    return (
      item.right >= paddle.left &&
      item.left <= paddle.right &&
      item.bottom >= paddle.top &&
      item.top <= paddle.bottom
    );
  }
}
