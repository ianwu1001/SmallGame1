import type { ArenaModifierId, HazardBrickId } from '../config/directorConfig';
import type { SkillId } from '../config/skills';
import type { BrickColorKey } from '../config/theme';
import type { Ball } from '../entities/Ball';
import type { Brick, BrickKind } from '../entities/Brick';
import type { Paddle } from '../entities/Paddle';
import type { PowerUp, PowerUpType } from '../entities/PowerUp';

export type GameState =
  | 'TITLE'
  | 'UNLOCK_ROLL'
  | 'PLAYING'
  | 'PAUSED'
  | 'STAGE_CLEAR'
  | 'GAME_OVER'
  | 'VICTORY';

export interface GlobalBuffs {
  pierceCount: number; // 單顆球每次擊出可穿透的磚塊數量
  spreadCount: number; // 發射時的扇形彈道數量（預設 1）
  burstCount: number; // 每條彈道沿同一軌跡連發的球數（預設 1，上限 5）
  maxBounces: number; // 每次離板最大碰撞次數（初始 10，每次 +3，碰檔板補滿）
  paddleWidth: number; // 檔板當前寬度（初始 124，每次 ×1.2，上限活動範圍 50% = 400px）
  ghostLevel: number; // 幽靈等級（0~5，每 10/9/8/7/6 秒進入 1 秒穿過不可阻擋）
  assassinateLevel: number; // 暗殺等級（0~3，單命每消滅 50/30/20 磚無條件消除場上 1 磚）
  silenceLevel: number; // 沉默等級（0~3，單命每消滅 50/30/20 磚隨機將 1 惡劣磚變為普通磚）
}

export type ModifierLevelMap = Partial<Record<ArenaModifierId, number>>;
export type HazardLevelMap = Partial<Record<HazardBrickId, number>>;

export interface UnlockRollAward {
  stageNumber: number;
  modifierUnlock: { id: ArenaModifierId; prevLevel: number; newLevel: number } | null;
  hazardUnlock: { id: HazardBrickId; prevLevel: number; newLevel: number } | null;
}

export interface BrickCompositionEntry {
  kind: BrickKind;
  labelZh: string;
  alive: number;
  total: number;
  level?: number;
}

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
  challengeLevel: number; // 挑戰等級（每關 ×1.5~2.0 指數成長）
  modifierLevels: ModifierLevelMap;
  hazardLevels: HazardLevelMap;
  stageMaxBrickHp: number;
  brickComposition: BrickCompositionEntry[];
  pendingUnlock: UnlockRollAward | null;
  canRetryStage: boolean;
  entryLivesSnapshot: number;
  score: number;
  highScore: number;
  combo: number;
  speedMultiplier: number;
  lifeHitCount: number;
  maxSpeedStacks: number;
  buffs: GlobalBuffs;
  ghostActive: boolean;
  lives: number;
  muted: boolean;
}

/**
 * 全專案事件清單（Event Bus）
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
  SHIELD_BRICK_ACTIVATED: { brick: Brick };
  BLACKHOLE_ACTIVATED: { brick: Brick };
  BLACKHOLE_SWALLOWED: { brick: Brick; x: number; y: number };
  BLACKHOLE_VANISHED: { brick: Brick };
  BALL_EXPIRED: { x: number; y: number };
  GHOST_ACTIVATED: { durationSec: number };
  BRICK_ASSASSINATED: { brick: Brick };
  BRICK_SILENCED: { brick: Brick };
  SACRIFICE_REVIVED: { brick: Brick; revivedCount: number };
  WARDEN_CAST: { brick: Brick; shieldedCount: number };
  WARD_BLOCKED: { brick: Brick };
  PORTAL_WARPED: { fromX: number; fromY: number; toX: number; toY: number; color: string };
  WALL_PRESSED: { stepY: number };
  WALL_BREACHED: { remainingLives: number; instantKill: boolean };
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
