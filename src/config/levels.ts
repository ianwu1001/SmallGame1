import type { BrickColorKey } from './theme';

export interface BrickLegendItem {
  hp: number;
  color: BrickColorKey;
  score: number;
  isMystery?: boolean;
}

export interface LevelDefinition {
  id: number;
  name: string;
  subtitle: string;
  /**
   * 使用 ASCII 字元繪製關卡，'.' 代表空白。
   * 每關建置時會自動將總磚塊數的 20% 隨機升級為 ? 神秘技能磚！
   */
  layout: string[];
}

export const BRICK_LEGEND: Record<string, BrickLegendItem> = {
  T: { hp: 1, color: 'terracotta', score: 120 },
  O: { hp: 1, color: 'ochre', score: 110 },
  G: { hp: 1, color: 'sage', score: 100 },
  S: { hp: 1, color: 'slate', score: 100 },
  P: { hp: 1, color: 'plum', score: 130 },
  X: { hp: 2, color: 'stone', score: 220 }, // 2 HP 強化磚
  '?': { hp: 1, color: 'mystery', score: 150, isMystery: true },
};

export const LEVELS: LevelDefinition[] = [
  {
    id: 1,
    name: 'MONOLITH',
    subtitle: '15 層巨型幾何陣列 — 20% 神秘 ? 磚等你瘋狂疊技能',
    layout: [
      'TTTTTTTTTTTTTT',
      'TTTTTTTTTTTTTT',
      'TTTTTTTTTTTTTT',
      'OOOOOOOOOOOOOO',
      'OOOOOOOOOOOOOO',
      'OOOOOOOOOOOOOO',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
      'SSSSSSSSSSSSSS',
      'SSSSSSSSSSSSSS',
      'SSSSSSSSSSSSSS',
      '..PPPPPPPPPP..',
      '..PPPPPPPPPP..',
      '....PPPPPP....',
    ],
  },
  {
    id: 2,
    name: 'ARCHWAY',
    subtitle: '18 層建築拱門 — 善用多球與穿透撕開雙血裝甲牆',
    layout: [
      'XXX..TTTT..XXX',
      'XX..TTTTTT..XX',
      'XX.TTTTTTTT.XX',
      'X.OOOOOOOOOO.X',
      'X.OOOOOOOOOO.X',
      'X.OO..OO..OO.X',
      'GGGG..GG..GGGG',
      'GGGG..GG..GGGG',
      'GGGGGGGGGGGGGG',
      'SSS.XX..XX.SSS',
      'SSS.XX..XX.SSS',
      'SSS........SSS',
      'PPP.PPPPPP.PPP',
      'PPP.PPPPPP.PPP',
      'PPP..PPPP..PPP',
      '..GGGGGGGGGG..',
      '..GGGGGGGGGG..',
      '....SSSSSS....',
    ],
  },
  {
    id: 3,
    name: 'PRISM',
    subtitle: '21 層菱形要塞 — 終極多球穿透大亂鬥',
    layout: [
      '......TT......',
      '.....TTTT.....',
      '....TTXXTT....',
      '...TTXXXXTT...',
      '..TTOOOOOOTT..',
      '.TTOOOOOOOOTT.',
      'TTXXGGGGGGXXTT',
      'TXGGGGGGGGGGXT',
      'TXGGPPPPPPGGXT',
      'TSXPPPPPPPPXST',
      'TSXPPXXXXPPXST',
      'TSXPPPPPPPPXST',
      'TXGGPPPPPPGGXT',
      'TXGGGGGGGGGGXT',
      'TTXXGGGGGGXXTT',
      '.TTOOOOOOOOTT.',
      '..TTOOOOOOTT..',
      '...TTXXXXTT...',
      '....TTXXTT....',
      '.....SSSS.....',
      '......SS......',
    ],
  },
];
