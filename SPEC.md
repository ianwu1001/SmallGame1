# MONO BREAK — 專案架構憲法（SPEC.md）

這份文件是本專案給**人類製作人**與 **AI 開發者**共同遵守的架構規範。之後無論你想怎麼爆改（肉鴿升級、子彈時間、技能系統、Boss 戰），都請依照這個分層擴充，專案就不會越改越亂。

> 📊 **數值、技能定義與無限關卡難度對應表**，請參閱：[BALANCE_SPEC.md](./BALANCE_SPEC.md)

## 1. 核心架構原則

1. **資料與邏輯分離（`src/config/`）**
   - 球速、板子寬度、關卡排列、配色、手感特效參數全部集中在 `config/`。
   - 調整數值或新增關卡時，不需要更動任何引擎邏輯。

2. **事件驅動解耦（`src/core/EventBus.ts`）**
   - 遊戲內所有關鍵互動都透過型別安全的 EventBus 廣播：
     - `BALL_LAUNCHED`
     - `PADDLE_HIT`
     - `WALL_HIT`
     - `BRICK_HIT`
     - `BRICK_BROKEN`
     - `LIFE_LOST`
     - `STAGE_CLEARED`
     - `GAME_OVER`
     - `GAME_VICTORY`
     - `SCORE_CHANGED`
     - `STATE_CHANGED`
   - **爆改黃金法則**：想加新功能（例如「每打破 5 顆磚發射雷射」或「連擊 10 次觸發子彈時間」），優先新增獨立系統去監聽事件，不要把邏輯硬塞進 `CollisionSystem`。

3. **邏輯與渲染徹底分離（`src/render/`）**
   - `GameEngine` 與所有 `systems/` 只更新純數據狀態，不碰任何 Canvas API。
   - `MinimalRenderer` 只讀取目前世界狀態來繪製畫面。未來想整套換皮成賽博霓虹、像素風、甚至 Three.js 3D，核心玩法完全不用改。

4. **固定邏輯座標系**
   - 遊戲世界固定使用 `840 × 600` 的邏輯座標，渲染層自動依螢幕 DPR（Retina / 高解析度）縮放，確保物理與碰撞在不同螢幕上表現 100% 一致。

## 2. 目錄職責

```text
src/
├── config/
│   ├── gameConfig.ts      # 物理、手感、計分、板子與球的數值設定
│   ├── theme.ts           # 極簡幾何視覺配色與排版常數
│   └── levels.ts          # ASCII 藍圖式關卡定義（改字元即可設計新關卡）
├── core/
│   ├── types.ts           # 全域強型別定義（State、World、Events）
│   ├── EventBus.ts        # 型別安全的發布/訂閱事件匯流排
│   ├── InputManager.ts    # 鍵盤與滑鼠統一輸入管理
│   └── GameEngine.ts      # 主遊戲迴圈、狀態機與各系統調度中心
├── entities/
│   ├── Paddle.ts          # 檔板實體（含擊球回彈微動畫狀態）
│   ├── Ball.ts            # 球體實體（含位置軌跡歷史）
│   └── Brick.ts           # 磚塊實體（含多血量、受擊閃爍、縮放動畫）
├── systems/
│   ├── CollisionSystem.ts # 球與牆壁、板子、磚塊的精準圓形×矩形碰撞
│   ├── JuiceSystem.ts     # 手感系統：頓幀、微震、幾何碎片、漂浮分數、波紋
│   └── AudioSystem.ts     # Web Audio API 程式合成極簡木琴/玻璃質感音效
├── render/
│   └── MinimalRenderer.ts # 極簡幾何風格 Canvas 2D 渲染器
├── ui/
│   └── HudController.ts   # DOM HUD 與開始/暫停/結算覆蓋層控制
├── styles/
│   └── main.css           # 頁面排版與極簡 UI 樣式
└── main.ts                # 應用程式進入點
```

## 3. 後續爆改建議擴充點

- **肉鴿升級系統**：新增 `src/config/upgrades.ts` + `src/systems/UpgradeSystem.ts`，監聽 `STAGE_CLEARED` 切換至 `UPGRADE` 狀態。
- **掉落道具系統**：新增 `src/entities/PowerUp.ts` + `src/systems/PowerUpSystem.ts`，監聽 `BRICK_BROKEN` 按機率生成。
- **子彈時間 / 技能**：在 `GameEngine` 調整 `timeScale`（已預留乘數概念）。
