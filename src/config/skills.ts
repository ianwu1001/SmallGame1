export type SkillId = 'pierce' | 'spread_ball' | 'burst_ball';

export interface SkillDefinition {
  id: SkillId;
  shortLabel: string; // 顯示在掉落膠囊上
  name: string; // 顯示在漂浮文字
  color: string;
  shadow: string;
}

/**
 * 全局技能註冊表（資料驅動）：
 * - pierce      : 單顆球每次擊出可穿透磚塊數 +1
 * - spread_ball : 扇形彈道數 +1（多角度齊射）
 * - burst_ball  : 同一軌跡連發球數 +1（串珠式連射）
 */
export const SKILLS: Record<SkillId, SkillDefinition> = {
  pierce: {
    id: 'pierce',
    shortLabel: 'PRC',
    name: 'PIERCE +1',
    color: '#D96B52', // 暖陶橘
    shadow: 'rgba(217, 107, 82, 0.28)',
  },
  spread_ball: {
    id: 'spread_ball',
    shortLabel: '+LANE',
    name: 'SPREAD +1',
    color: '#4F748E', // 靜謐藍灰
    shadow: 'rgba(79, 116, 142, 0.28)',
  },
  burst_ball: {
    id: 'burst_ball',
    shortLabel: '+BURST',
    name: 'BURST +1',
    color: '#7E6887', // 典雅梅紫
    shadow: 'rgba(126, 104, 135, 0.3)',
  },
};

export const SKILL_POOL: SkillId[] = ['pierce', 'spread_ball', 'burst_ball'];
