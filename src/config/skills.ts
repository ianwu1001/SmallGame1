export type SkillId =
  | 'pierce'
  | 'spread_ball'
  | 'burst_ball'
  | 'bounce_cap'
  | 'paddle_width'
  | 'ghost_mode'
  | 'assassinate'
  | 'silence';

export interface SkillDefinition {
  id: SkillId;
  shortLabel: string; // 顯示在掉落膠囊上
  name: string; // 顯示在漂浮文字
  color: string;
  shadow: string;
}

/**
 * v0.3 全局技能註冊表（資料驅動，滿上限後自動退出 ? 抽池）：
 * - pierce       : 穿透 +1（無上限）
 * - spread_ball  : 彈道 +1（無上限）
 * - burst_ball   : 連發 +1（上限 5）
 * - bounce_cap   : 碰撞耐力 +3（無上限）
 * - paddle_width : 檔板寬度 ×1.2（上限活動範圍 50% = 400px）
 * - ghost_mode   : 幽靈狀態（上限 Lv.5，每 10/9/8/7/6 秒進入 1 秒穿過不可阻擋）
 * - assassinate  : 暗殺（上限 Lv.3，單命每消滅 50/30/20 磚無條件消除場上 1 磚，含不可破壞，不觸發技能）
 * - silence      : 沉默（上限 Lv.3，單命每消滅 50/30/20 磚隨機將 1 惡劣磚淨化為普通磚）
 */
export const SKILLS: Record<SkillId, SkillDefinition> = {
  pierce: {
    id: 'pierce',
    shortLabel: 'PRC',
    name: 'PIERCE +1',
    color: '#D96B52',
    shadow: 'rgba(217, 107, 82, 0.28)',
  },
  spread_ball: {
    id: 'spread_ball',
    shortLabel: '+LANE',
    name: 'SPREAD +1',
    color: '#4F748E',
    shadow: 'rgba(79, 116, 142, 0.28)',
  },
  burst_ball: {
    id: 'burst_ball',
    shortLabel: '+BRST',
    name: 'BURST +1',
    color: '#7E6887',
    shadow: 'rgba(126, 104, 135, 0.3)',
  },
  bounce_cap: {
    id: 'bounce_cap',
    shortLabel: '+3HIT',
    name: 'BOUNCE +3',
    color: '#C9963B',
    shadow: 'rgba(201, 150, 59, 0.3)',
  },
  paddle_width: {
    id: 'paddle_width',
    shortLabel: 'WIDE',
    name: 'PADDLE ×1.2',
    color: '#3F7D7A',
    shadow: 'rgba(63, 125, 122, 0.3)',
  },
  ghost_mode: {
    id: 'ghost_mode',
    shortLabel: 'GHOST',
    name: 'GHOST UP',
    color: '#5B8FB9',
    shadow: 'rgba(91, 143, 185, 0.32)',
  },
  assassinate: {
    id: 'assassinate',
    shortLabel: 'EXEC',
    name: 'ASSASSIN UP',
    color: '#A83333',
    shadow: 'rgba(168, 51, 51, 0.32)',
  },
  silence: {
    id: 'silence',
    shortLabel: 'MUTE',
    name: 'SILENCE UP',
    color: '#6C667E',
    shadow: 'rgba(108, 102, 126, 0.32)',
  },
};

export const SKILL_POOL: SkillId[] = [
  'pierce',
  'spread_ball',
  'burst_ball',
  'bounce_cap',
  'paddle_width',
  'ghost_mode',
  'assassinate',
  'silence',
];

export type MysteryDropEntry =
  | { type: 'extra_life' }
  | { type: 'skill'; skillId: SkillId };

export const MYSTERY_DROP_POOL: readonly MysteryDropEntry[] = [
  { type: 'extra_life' },
  { type: 'skill', skillId: 'pierce' },
  { type: 'skill', skillId: 'spread_ball' },
  { type: 'skill', skillId: 'burst_ball' },
  { type: 'skill', skillId: 'bounce_cap' },
  { type: 'skill', skillId: 'paddle_width' },
  { type: 'skill', skillId: 'ghost_mode' },
  { type: 'skill', skillId: 'assassinate' },
  { type: 'skill', skillId: 'silence' },
];
