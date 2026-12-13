export type ArenaModifierId =
  | 'moving_shield'
  | 'portals'
  | 'pressing_wall'
  | 'moving_bricks';

export interface ModifierDefinition {
  id: ArenaModifierId;
  label: string; // HUD 標籤
  nameZh: string; // 中文說明
  difficultyCost: number; // 踩機制消耗的難度配額
  minStage: number; // 最早出現的關卡（1-based）
}

/**
 * 無限關卡動態導演參數中心（所有權重與區間都在這裡，隨時可微調）
 */
export const DIRECTOR_CONFIG = {
  /**
   * ? 神秘技能磚比例遞減表（依關卡 1, 2, 3, 4+）：
   * 第 1 關 10% -> 第 2 關 5% -> 第 3 關 3% -> 第 4 關起 0%
   */
  mysteryRatioByStage: [0.1, 0.05, 0.03] as readonly number[],

  /**
   * 不可破壞鋼牆上限（佔總方塊數最多 10%，且每列最多 30% 防封死）
   */
  maxIndestructibleRatio: 0.1,
  maxIndestructiblePerRowRatio: 0.3,

  /**
   * 炸藥連鎖磚基礎比例區間（讓高壓關卡永遠有戰術爽點）
   */
  bombRatioMin: 0.045,
  bombRatioMax: 0.085,

  /**
   * 難度分數權重（照製作人規格：不可破壞 +1、3HP +1、5HP +2，更高血量線性遞增）
   */
  difficultyCost: {
    indestructible: 1,
    hp3: 1,
    hp5: 2,
  },

  /**
   * 動態場地機關清單與難度配額
   */
  modifiers: {
    moving_shield: {
      id: 'moving_shield',
      label: 'SHIELD',
      nameZh: '巡邏護盾',
      difficultyCost: 10,
      minStage: 2,
    },
    portals: {
      id: 'portals',
      label: 'PORTAL',
      nameZh: '雙向傳送門',
      difficultyCost: 8,
      minStage: 2,
    },
    moving_bricks: {
      id: 'moving_bricks',
      label: 'SHIFT',
      nameZh: '移動方塊列',
      difficultyCost: 12,
      minStage: 2,
    },
    pressing_wall: {
      id: 'pressing_wall',
      label: 'PRESS',
      nameZh: '倒數下壓牆',
      difficultyCost: 14,
      minStage: 3,
    },
  } satisfies Record<ArenaModifierId, ModifierDefinition>,

  /**
   * 隨關卡（1-based）計算總難度預算：
   * Stage 1 ≈ 12, Stage 2 ≈ 26, Stage 3 ≈ 44, Stage 5 ≈ 90, Stage 10 ≈ 260... 無上限
   */
  getTargetDifficulty(stageNumber: number): number {
    return Math.round(10 + (stageNumber - 1) * 14 + Math.pow(stageNumber - 1, 1.55) * 4.5);
  },

  /**
   * 隨關卡（1-based）計算可隨機出現的「磚塊最大血量上限」（完全無上限成長）
   */
  getMaxBrickHpForStage(stageNumber: number): number {
    if (stageNumber <= 1) return 3;
    if (stageNumber === 2) return 5;
    // 第 3 關起無限疊加：Stage 3 -> 7, Stage 5 -> 12, Stage 10 -> 28, Stage 20 -> 72...
    return Math.round(3 + stageNumber * 1.4 + Math.pow(Math.max(0, stageNumber - 2), 1.35) * 0.9);
  },

  /**
   * 依關卡（1-based）取得 ? 神秘技能磚比例
   */
  getMysteryRatio(stageNumber: number): number {
    const idx = stageNumber - 1;
    if (idx < 0 || idx >= this.mysteryRatioByStage.length) {
      return 0;
    }
    return this.mysteryRatioByStage[idx];
  },

  /**
   * 計算任意血量磚塊的難度成本（3HP = 1, 5HP = 2, 更高血量依公式平順遞增）
   */
  getHpDifficultyCost(hp: number): number {
    if (hp <= 1) return 0;
    if (hp <= 3) return this.difficultyCost.hp3;
    if (hp <= 5) return this.difficultyCost.hp5;
    return 2 + Math.ceil((hp - 5) / 2.5);
  },
} as const;
