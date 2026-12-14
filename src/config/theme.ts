export type BrickColorKey =
  | 'terracotta'
  | 'ochre'
  | 'sage'
  | 'slate'
  | 'plum'
  | 'stone'
  | 'steel'
  | 'bomb'
  | 'mystery'
  | 'shield_brick'
  | 'blackhole_brick'
  | 'sacrifice_brick'
  | 'warden_brick';

export interface BrickPaletteEntry {
  fill: string;
  accent: string;
  shadow: string;
}

/**
 * 極簡幾何現代風（Swiss / Architectural Indie Palette）
 * 暖白紙感底色 + 低飽和建築色塊 + 深炭黑焦點元素
 */
export const THEME = {
  canvasBg: '#F6F3EC',
  canvasSurface: '#EFECE3',
  gridLine: 'rgba(30, 32, 34, 0.045)',
  borderLine: 'rgba(30, 32, 34, 0.12)',

  ink: '#1E2022',
  inkMuted: '#6A6D70',
  inkSoft: 'rgba(30, 32, 34, 0.16)',

  paddleFill: '#1E2022',
  paddleAccent: '#D96B52',
  paddleShadow: 'rgba(30, 32, 34, 0.14)',

  ballFill: '#1E2022',
  ballCore: '#F6F3EC',
  ballTrail: 'rgba(217, 107, 82, 0.24)',

  bricks: {
    terracotta: {
      fill: '#D96B52',
      accent: '#E88B75',
      shadow: 'rgba(217, 107, 82, 0.24)',
    },
    ochre: {
      fill: '#DFA048',
      accent: '#EBB76D',
      shadow: 'rgba(223, 160, 72, 0.24)',
    },
    sage: {
      fill: '#5D8F7B',
      accent: '#7EA998',
      shadow: 'rgba(93, 143, 123, 0.24)',
    },
    slate: {
      fill: '#4F748E',
      accent: '#7294AC',
      shadow: 'rgba(79, 116, 142, 0.24)',
    },
    plum: {
      fill: '#7E6887',
      accent: '#9C87A5',
      shadow: 'rgba(126, 104, 135, 0.24)',
    },
    stone: {
      fill: '#575A5E',
      accent: '#82868C',
      shadow: 'rgba(30, 32, 34, 0.22)',
    },
    steel: {
      fill: '#2E3136',
      accent: '#596069',
      shadow: 'rgba(20, 22, 24, 0.34)',
    },
    bomb: {
      fill: '#C44536',
      accent: '#EA7B6B',
      shadow: 'rgba(196, 69, 54, 0.34)',
    },
    mystery: {
      fill: '#C9963B',
      accent: '#E9C57A',
      shadow: 'rgba(201, 150, 59, 0.3)',
    },
    shield_brick: {
      fill: '#3F6E8C',
      accent: '#7EB5D6',
      shadow: 'rgba(63, 110, 140, 0.32)',
    },
    blackhole_brick: {
      fill: '#18181D',
      accent: '#544669',
      shadow: 'rgba(24, 24, 29, 0.42)',
    },
    sacrifice_brick: {
      fill: '#8E3B5A',
      accent: '#C96F8F',
      shadow: 'rgba(142, 59, 90, 0.34)',
    },
    warden_brick: {
      fill: '#3B7A69',
      accent: '#7BC2AD',
      shadow: 'rgba(59, 122, 105, 0.32)',
    },
  } satisfies Record<BrickColorKey, BrickPaletteEntry>,
} as const;
