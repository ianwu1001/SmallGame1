/**
 * 所有核心數值集中在這裡，方便隨時微調平衡或給 AI 當設定中心。
 */
export const GAME_CONFIG = {
  world: {
    width: 840,
    height: 600,
    wallPadding: 20,
    gridSpacing: 40,
  },

  paddle: {
    width: 124,
    height: 14,
    yOffsetFromBottom: 44,
    keyboardSpeed: 640, // px / sec
    mouseLerp: 0.35, // 滑鼠跟隨平滑度 (0~1, 越大越緊)
    cornerRadius: 7,
    maxBounceAngleDeg: 62, // 擊球邊緣最大偏轉角度
  },

  ball: {
    radius: 7.5,
    baseSpeed: 420,
    maxSpeed: 2200, // 物理安全上限（搭配子步運算，高速不穿牆）
    speedGainPerStage: 0,
    speedGainPerBrick: 0,
    hitSpeedMultiplier: 1.2, // 同一條命內每次檔板擊球 ×1.2
    maxSpeedStacks: 5, // 最高疊 5 層 (1.2^5 ≈ 2.49×)
    launchSpreadDeg: 14, // 多彈道發射時每條軌跡的張角
    burstIntervalSec: 0.09, // 同軌跡連發時每波間隔（秒）
    maxActiveBalls: 80, // 同屏最大球數保護（兼顧超爽畫面與 60 FPS）
    trailLength: 14,
  },

  bricks: {
    topOffset: 44,
    sideMargin: 30,
    gap: 4,
    maxHeight: 20,
    maxAreaHeight: 336, // 磚塊牆最大高度，保證 15~21 層也不會壓到檔板
    cornerRadius: 3.5,
    mysteryBrickRatio: 0.2, // 總磚塊數的 20% 變成 ? 神秘技能磚
  },

  rules: {
    startingLives: 3,
    baseBrickScore: 100,
    comboResetOnPaddleHit: true,
    maxComboMultiplier: 8,
  },

  powerUps: {
    extraLifeDropChance: 0.2, // 一般磚塊打碎 20% 機率掉落 +1 生命
    fallSpeed: 155,
    width: 44,
    height: 19,
  },

  juice: {
    hitStopBreakSec: 0.022, // 擊碎磚塊極短頓幀，創造清脆回饋
    hitStopDamageSec: 0.014,
    shakeBrickBreak: 3.2,
    shakeBrickHit: 1.8,
    shakePaddleHit: 1.2,
    shakeLifeLost: 7.5,
    shakeDecay: 16,
    particlesPerBreak: 10,
    particlesPerHit: 4,
  },
} as const;
