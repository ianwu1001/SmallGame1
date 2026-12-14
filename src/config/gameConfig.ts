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
    widthGrowthMultiplier: 1.2, // 每次寬板技能 ×1.2
    maxWidthRatioOfPlayfield: 0.3, // 上限為活動範圍 (800px) 的 30% = 240px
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
    initialMaxBounces: 10, // 初始單次離板碰撞上限（碰檔板補滿，歸零防卡死自動消散）
    bounceUpgradeStep: 3, // 每次撿到碰撞技能 +3 次
    maxSpreadCount: 3, // 彈道上限訂為 3
    maxBurstCount: 5, // 連發上限訂為 5
    launchSpreadDeg: 14, // 多彈道發射時每條軌跡的張角
    burstIntervalSec: 0.09, // 同軌跡連發時每波間隔（秒）
    maxActiveBalls: 80, // 同屏最大球數保護（兼顧超爽畫面與 60 FPS）
    trailLength: 14,
  },

  skills: {
    ghostCooldownByLevel: [10, 9, 8, 7, 6] as readonly number[], // Lv.1~5 每 10/9/8/7/6 秒進入 1 秒幽靈狀態
    ghostDurationSec: 1.0,
    ghostMaxLevel: 5,
    assassinateKillsByLevel: [50, 30, 20] as readonly number[], // 單命內每消滅 50/30/20 磚觸發 1 次暗殺
    assassinateMaxLevel: 3,
    silenceKillsByLevel: [50, 30, 20] as readonly number[], // 單命內每消滅 50/30/20 磚觸發 1 次沉默
    silenceMaxLevel: 3,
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
    fallSpeed: 155,
    width: 46,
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
