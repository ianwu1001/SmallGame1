export type ArenaModifierId =
  | 'pressing_wall'
  | 'portals'
  | 'moving_bricks'
  | 'moving_shield';

export type HazardBrickId =
  | 'indestructible'
  | 'shield_brick'
  | 'blackhole_brick'
  | 'sacrifice_brick'
  | 'warden_brick';

export interface ModifierDefinition {
  id: ArenaModifierId;
  label: string;
  nameZh: string;
  baseDifficultyCost: number; // Lv.1 難度（每疊 1 層翻倍：base * 2^(lv-1)）
  maxLevel: number;
  description: (level: number) => string;
}

export interface HazardBrickDefinition {
  id: HazardBrickId;
  label: string;
  nameZh: string;
  baseDifficultyCost: number; // Lv.1 單顆難度（每疊 1 層翻倍）
  maxLevel: number;
  maxRatioByLevel: readonly number[]; // Lv.1 / Lv.2 / Lv.3 單關最大佔比
  description: (level: number) => string;
}

/**
 * v0.2 無限關卡動態導演參數中心：
 * - 挑戰等級採指數成長：每關 = 前一關 × 隨機 [1.5, 2.0]，上不封頂
 * - 場地機關與磚塊共用同一份挑戰等級預算
 * - 每過 3 關（Stage 3, 6, 9...）永久解鎖／疊層：1 場地機關 + 1 惡劣磚塊
 */
export const DIRECTOR_CONFIG = {
  initialChallengeLevel: 10,
  challengeGrowthMin: 1.5,
  challengeGrowthMax: 2.0,
  unlockEveryNStages: 3,

  /**
   * ? 神秘技能磚比例：前 3 關 20%（前期極致爽快養成），第 4 關起 5%（無限續航）
   */
  earlyMysteryStages: 3,
  earlyMysteryRatio: 0.2,
  lateMysteryRatio: 0.05,

  /**
   * 炸藥連鎖磚比例：20%（連鎖核爆清場爽感！）
   */
  bombRatioMin: 0.2,
  bombRatioMax: 0.2,

  /**
   * 單一水平列不可破壞鋼牆上限（即使 Lv.3 總佔比達 30%，仍保證單列絕不封死）
   */
  maxIndestructiblePerRowRatio: 0.48,

  /**
   * 場地機關池（每 3 關抽取，永久繼承；每層難度翻倍）
   */
  modifiers: {
    pressing_wall: {
      id: 'pressing_wall',
      label: 'PRESS',
      nameZh: '倒數下壓',
      baseDifficultyCost: 10, // Lv.1=10, Lv.2=20, Lv.3=40
      maxLevel: 3,
      description: (lv) =>
        lv >= 3
          ? 'Lv.3 滿層：2.0~3.5 秒極速下壓，過紅線直接損失所有生命！'
          : `Lv.${lv}：整牆定時下壓（間隔縮短至 ${lv === 1 ? '5.0~8.0' : '3.2~5.5'} 秒）`,
    },
    portals: {
      id: 'portals',
      label: 'PORTAL',
      nameZh: '傳送門',
      baseDifficultyCost: 3, // Lv.1=3, Lv.2=6, Lv.3=12
      maxLevel: 3,
      description: (lv) => `Lv.${lv}：場上出現 ${lv} 對同色雙向傳送門`,
    },
    moving_bricks: {
      id: 'moving_bricks',
      label: 'SHIFT',
      nameZh: '移動方塊列',
      baseDifficultyCost: 3, // Lv.1=3, Lv.2=6, Lv.3=12
      maxLevel: 3,
      description: (lv) => `Lv.${lv}：${lv + 2} 列方塊左右巡邏滑動且速度提升`,
    },
    moving_shield: {
      id: 'moving_shield',
      label: 'SHIELD',
      nameZh: '巡邏護盾',
      baseDifficultyCost: 0, // 中性機制，難度 0，不疊加
      maxLevel: 1,
      description: () => '中性機制（難度 0）：場中左右移動反射護盾，不疊加',
    },
  } satisfies Record<ArenaModifierId, ModifierDefinition>,

  /**
   * 惡劣磚塊池（每 3 關抽取，永久繼承；每層上限提升、單顆難度翻倍、效果強化）
   */
  hazards: {
    indestructible: {
      id: 'indestructible',
      label: 'STEEL',
      nameZh: '不可破壞磚',
      baseDifficultyCost: 1, // Lv.1=1, Lv.2=2, Lv.3=4
      maxLevel: 3,
      maxRatioByLevel: [0.1, 0.2, 0.3],
      description: (lv) => `Lv.${lv}：單局上限 ${lv * 10}%，無法擊碎亦不計入清關`,
    },
    shield_brick: {
      id: 'shield_brick',
      label: 'AEGIS',
      nameZh: '護盾磚',
      baseDifficultyCost: 5, // Lv.1=5, Lv.2=10, Lv.3=20
      maxLevel: 3,
      maxRatioByLevel: [0.04, 0.07, 0.1],
      description: (lv) => `Lv.${lv}：首次受擊後無敵 ${2 + lv} 秒，上限 ${[4, 7, 10][lv - 1]}%`,
    },
    blackhole_brick: {
      id: 'blackhole_brick',
      label: 'VOID',
      nameZh: '黑洞磚',
      baseDifficultyCost: 10, // Lv.1=10, Lv.2=20, Lv.3=40
      maxLevel: 3,
      maxRatioByLevel: [0.03, 0.055, 0.08],
      description: (lv) =>
        `Lv.${lv}：首次受擊化身黑洞 ${2 + lv} 秒吞噬所有撞擊球後消失`,
    },
    sacrifice_brick: {
      id: 'sacrifice_brick',
      label: 'ALTAR',
      nameZh: '祭品磚',
      baseDifficultyCost: 10, // Lv.1=10, Lv.2=20, Lv.3=40
      maxLevel: 3,
      maxRatioByLevel: [0.03, 0.055, 0.08],
      description: (lv) =>
        lv >= 2
          ? `Lv.${lv}：打碎後復活周圍 9 格已死磚塊並附帶 1 層護盾`
          : 'Lv.1：打碎後復活周圍 9 格已死磚塊（不復活祭品與 ? 磚）',
    },
    warden_brick: {
      id: 'warden_brick',
      label: 'WARDEN',
      nameZh: '護衛磚',
      baseDifficultyCost: 5, // Lv.1=5, Lv.2=10, Lv.3=20
      maxLevel: 3,
      maxRatioByLevel: [0.04, 0.07, 0.1],
      description: (lv) =>
        `Lv.${lv}：開局蓄力，每 ${6 - lv} 秒幫周圍 9 格上 1 層免傷護盾`,
    },
  } satisfies Record<HazardBrickId, HazardBrickDefinition>,

  /**
   * 計算疊層後的難度成本（每層翻倍：Lv.1 = base, Lv.2 = 2x, Lv.3 = 4x）
   */
  getModifierCost(id: ArenaModifierId, level: number): number {
    if (level <= 0) return 0;
    const base = this.modifiers[id].baseDifficultyCost;
    if (base === 0) return 0;
    return base * Math.pow(2, level - 1);
  },

  getHazardUnitCost(id: HazardBrickId, level: number): number {
    if (level <= 0) return 0;
    const base = this.hazards[id].baseDifficultyCost;
    return base * Math.pow(2, level - 1);
  },

  getHazardMaxRatio(id: HazardBrickId, level: number): number {
    const def = this.hazards[id];
    const idx = Math.max(0, Math.min(def.maxRatioByLevel.length - 1, level - 1));
    return def.maxRatioByLevel[idx];
  },

  /**
   * 各惡劣磚依層數強化的專屬參數
   */
  getShieldInvincibleSec(level: number): number {
    return 2 + Math.max(1, level); // Lv.1=3s, Lv.2=4s, Lv.3=5s
  },

  getBlackholeDurationSec(level: number): number {
    return 2 + Math.max(1, level); // Lv.1=3s, Lv.2=4s, Lv.3=5s
  },

  getWardenChargeSec(level: number): number {
    return Math.max(3, 6 - Math.max(1, level)); // Lv.1=5s, Lv.2=4s, Lv.3=3s
  },

  /**
   * 倒數下壓間隔：總區間 8.0s ~ 2.0s，隨層數與關卡越來越急促
   */
  getPressIntervalSec(level: number, stageNumber: number): number {
    const lv = Math.max(1, Math.min(3, level));
    const stageFactor = Math.min(1, Math.max(0, (stageNumber - 3) / 12));
    if (lv === 1) return Number((8.0 - stageFactor * 3.0).toFixed(2)); // 8.0 -> 5.0s
    if (lv === 2) return Number((5.5 - stageFactor * 2.3).toFixed(2)); // 5.5 -> 3.2s
    return Number((3.5 - stageFactor * 1.5).toFixed(2)); // 3.5 -> 2.0s
  },

  /**
   * 指數乘法計算下一關挑戰等級：前一關 × 隨機 [1.5, 2.0]
   */
  rollNextChallengeLevel(prevChallengeLevel: number, rng: () => number = Math.random): number {
    const mult =
      this.challengeGrowthMin + rng() * (this.challengeGrowthMax - this.challengeGrowthMin);
    return Math.max(prevChallengeLevel + 1, Math.round(prevChallengeLevel * mult));
  },

  /**
   * 磚塊最大血量上限隨關卡與挑戰等級無上限成長
   */
  getMaxBrickHpForStage(stageNumber: number, challengeLevel: number): number {
    if (stageNumber <= 1) return 3;
    if (stageNumber === 2) return 5;
    return Math.round(3 + stageNumber * 1.5 + Math.pow(challengeLevel, 0.58) * 1.1);
  },

  getMysteryRatio(stageNumber: number): number {
    return stageNumber <= this.earlyMysteryStages ? this.earlyMysteryRatio : this.lateMysteryRatio;
  },

  getHpDifficultyCost(hp: number): number {
    if (hp <= 1) return 0;
    if (hp <= 3) return 1;
    if (hp <= 5) return 2;
    return 2 + Math.ceil((hp - 5) / 2.5);
  },
} as const;
