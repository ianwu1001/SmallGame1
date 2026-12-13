import type { ArenaModifierId } from '../config/directorConfig';
import type { SkillId } from '../config/skills';
import type { BrickColorKey } from '../config/theme';
import type { Brick } from '../entities/Brick';
import type { Ball } from '../entities/Ball';
import type { Paddle } from '../entities/Paddle';
import type { PowerUp, PowerUpType } from '../entities/PowerUp';

export interface GlobalBuffs {
  pierceCount: number; // 單顆球每次擊出可穿透的磚塊數量
  spreadCount: number; // 發射時的扇形彈道數量（預設 1）
  burstCount: number; // 每條彈道沿同一軌跡連發的球數（預設 1）
}

export type GameState =
  | 'TITLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'STAGE_CLEAR'
  | 'GAME_OVER'
  | 'VICTORY';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'rect' | 'circle' | 'diamond';
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  scale: number;
}

export interface HudSnapshot {
  state: GameState;
  stageNumber: number; // 1-based 無限遞增關卡編號
  stageName: string;
  stageSubtitle: string;
  stageDifficulty: number;
  stageModifiers: ArenaModifierId[];
  stageMaxBrickHp: number;
  score: number;
  highScore: number;
  combo: number;
  speedMultiplier: number;
  lifeHitCount: number;
  maxSpeedStacks: number;
  buffs: GlobalBuffs;
  lives: number;
  muted: boolean;
}

/**
 * 全專案事件清單：所有後續爆改功能（肉鴿技能、掉落道具、連擊特效）
 * 都建議透過監聽這些事件掛載，避免侵入核心碰撞程式碼。
 */
export interface GameEventMap {
  BALL_LAUNCHED: { ball: Ball };
  PADDLE_HIT: { ball: Ball; paddle: Paddle; hitRatio: number };
  WALL_HIT: { x: number; y: number; normal: Vec2 };
  BRICK_HIT: { brick: Brick; ball: Ball; remainingHp: number };
  BRICK_BROKEN: {
    brick: Brick;
    ball: Ball | null;
    pointsAwarded: number;
    combo: number;
    color: BrickColorKey;
  };
  BOMB_EXPLODED: { x: number; y: number; radius: number };
  PORTAL_WARPED: { fromX: number; fromY: number; toX: number; toY: number };
  WALL_PRESSED: { stepY: number };
  WALL_BREACHED: { remainingLives: number };
  SHIELD_HIT: { x: number; y: number };
  LIFE_LOST: { remainingLives: number; x: number; y: number };
  POWERUP_SPAWNED: { powerUp: PowerUp };
  POWERUP_COLLECTED: {
    powerUp: PowerUp;
    type: PowerUpType;
    skillId?: SkillId;
    newLives: number;
    buffs: GlobalBuffs;
  };
  STAGE_CLEARED: { stageIndex: number; score: number };
  GAME_OVER: { score: number; highScore: number };
  GAME_VICTORY: { score: number; highScore: number };
  SCORE_CHANGED: { score: number; combo: number };
  STATE_CHANGED: { from: GameState; to: GameState };
}
