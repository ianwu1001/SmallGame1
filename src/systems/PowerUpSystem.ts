import { GAME_CONFIG } from '../config/gameConfig';
import { SKILL_POOL, type SkillId } from '../config/skills';
import type { EventBus } from '../core/EventBus';
import type { GlobalBuffs } from '../core/types';
import type { Paddle } from '../entities/Paddle';
import { PowerUp } from '../entities/PowerUp';

export interface CollectResult {
  lives: number;
  buffs: GlobalBuffs;
}

/**
 * 事件驅動的道具掉落與拾取系統。
 * - 神秘磚塊 (?) 打碎：100% 掉落全局永久技能膠囊
 * - 一般磚塊打碎：20% 機率掉落 +1 生命膠囊（上限無限）
 */
export class PowerUpSystem {
  public items: PowerUp[] = [];
  private bus: EventBus;
  private lastSkillIndex = -1;

  constructor(bus: EventBus) {
    this.bus = bus;

    bus.on('BRICK_BROKEN', ({ brick }) => {
      if (brick.isMystery) {
        const skillId = this.pickSkill();
        const drop = new PowerUp(brick.centerX, brick.centerY, 'skill', skillId);
        this.items.push(drop);
        this.bus.emit('POWERUP_SPAWNED', { powerUp: drop });
        return;
      }

      if (Math.random() < GAME_CONFIG.powerUps.extraLifeDropChance) {
        const drop = new PowerUp(brick.centerX, brick.centerY, 'extra_life');
        this.items.push(drop);
        this.bus.emit('POWERUP_SPAWNED', { powerUp: drop });
      }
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

  private pickSkill(): SkillId {
    // 隨機抽取，但避免連續一直重複抽到同一個（體驗更均衡）
    if (SKILL_POOL.length <= 1) return SKILL_POOL[0];
    let idx = Math.floor(Math.random() * SKILL_POOL.length);
    if (idx === this.lastSkillIndex && Math.random() < 0.7) {
      idx = (idx + 1) % SKILL_POOL.length;
    }
    this.lastSkillIndex = idx;
    return SKILL_POOL[idx];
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
