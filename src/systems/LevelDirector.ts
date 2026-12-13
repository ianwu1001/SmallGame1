import { DIRECTOR_CONFIG, type ArenaModifierId } from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import type { BrickColorKey } from '../config/theme';
import { Brick, type BrickKind } from '../entities/Brick';

export interface GeneratedStage {
  stageNumber: number;
  name: string;
  subtitle: string;
  difficultyScore: number;
  maxBrickHp: number;
  modifiers: ArenaModifierId[];
  bricks: Brick[];
  mysteryCount: number;
  indestructibleCount: number;
  bombCount: number;
}

interface CellBlueprint {
  rIdx: number;
  cIdx: number;
  color: BrickColorKey;
  hp: number;
  kind: BrickKind;
  score: number;
}

interface SilhouetteSpec {
  name: string;
  buildMask: (rows: number, cols: number) => boolean[][];
}

const BAND_COLORS: BrickColorKey[] = ['terracotta', 'ochre', 'sage', 'slate', 'plum'];

const SILHOUETTES: SilhouetteSpec[] = [
  {
    name: 'MONOLITH',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          if (r >= rows - 2 && (c < 2 || c >= cols - 2)) return false;
          if (r === rows - 1 && (c < 4 || c >= cols - 4)) return false;
          return true;
        })
      ),
  },
  {
    name: 'ARCHWAY',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const mid = (cols - 1) / 2;
          const dist = Math.abs(c - mid);
          if (r >= Math.floor(rows * 0.45) && dist < 2.2) return false;
          if (r < 2 && dist > cols * 0.36) return false;
          return true;
        })
      ),
  },
  {
    name: 'PRISM',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const rn = Math.abs(r - (rows - 1) / 2) / (rows / 2);
          const cn = Math.abs(c - (cols - 1) / 2) / (cols / 2);
          return rn + cn <= 1.28;
        })
      ),
  },
  {
    name: 'TWIN TOWERS',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const mid = (cols - 1) / 2;
          const dist = Math.abs(c - mid);
          // 中央寬走廊，只在上層有空中連橋
          if (dist < 1.6 && (r < 2 || r > 5)) return false;
          return true;
        })
      ),
  },
  {
    name: 'CANYON',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const mid = (cols - 1) / 2;
          const dist = Math.abs(c - mid);
          const notchWidth = ((rows - 1 - r) / rows) * (cols * 0.32);
          return dist >= notchWidth;
        })
      ),
  },
  {
    name: 'FORTRESS',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const inInnerR = r >= Math.floor(rows * 0.3) && r <= Math.floor(rows * 0.68);
          const inInnerC = c >= 3 && c <= cols - 4;
          if (inInnerR && inInnerC) {
            return (r + c) % 2 === 0;
          }
          return true;
        })
      ),
  },
  {
    name: 'TERRACES',
    buildMask: (rows, cols) =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const band = Math.floor(r / 3) % 2;
          if (band === 0 && (c === 0 || c === cols - 1)) return false;
          if (band === 1 && (c === Math.floor(cols / 2) || c === Math.floor(cols / 2) - 1)) {
            return false;
          }
          return true;
        })
      ),
  },
];

/**
 * 無限關卡動態導演（Procedural Difficulty Director）
 * 每次開關都依關卡編號的難度配額，隨機組合建築輪廓、動態場地機關、
 * 不可破壞鋼牆（<=10%）、連鎖炸藥磚、無上限重裝血量磚與遞減的 ? 技能磚。
 */
export class LevelDirector {
  private lastSilhouetteIdx = -1;

  public generateStage(stageNumber: number): GeneratedStage {
    const targetDifficulty = DIRECTOR_CONFIG.getTargetDifficulty(stageNumber);
    let remainingBudget = targetDifficulty;
    let spentDifficulty = 0;

    // 1. 決定本關格數規模（14~19 層，高壓下壓關略微留出更多下方空間）
    const cols = 14;
    const rows = Math.min(19, 14 + Math.min(5, Math.floor((stageNumber - 1) / 2)));

    // 2. 抽取動態場地機關（踩機制消耗難度配額）
    const modifiers = this.rollModifiers(stageNumber, remainingBudget);
    for (const modId of modifiers) {
      const cost = DIRECTOR_CONFIG.modifiers[modId].difficultyCost;
      remainingBudget = Math.max(0, remainingBudget - cost);
      spentDifficulty += cost;
    }

    // 3. 隨機挑選建築輪廓並建置初始方塊網格
    const silhouette = this.pickSilhouette(stageNumber);
    const mask = silhouette.buildMask(rows, cols);

    // 若抽到「移動方塊列」，挑出 3~5 列並將左右各縮 2 格留出平滑滑動軌道
    const movingRows = new Set<number>();
    if (modifiers.includes('moving_bricks')) {
      const desiredMoving = Math.min(5, 3 + Math.floor(stageNumber / 4));
      const rowCandidates = Array.from({ length: rows - 1 }, (_, i) => i);
      this.shuffle(rowCandidates);
      for (const r of rowCandidates.slice(0, desiredMoving)) {
        movingRows.add(r);
        for (let c = 0; c < cols; c++) {
          if (c < 2 || c >= cols - 2) {
            mask[r][c] = false;
          } else {
            mask[r][c] = true;
          }
        }
      }
    }

    const cells: CellBlueprint[] = [];
    for (let r = 0; r < rows; r++) {
      const bandColor = BAND_COLORS[Math.floor((r / rows) * BAND_COLORS.length) % BAND_COLORS.length];
      for (let c = 0; c < cols; c++) {
        if (!mask[r][c]) continue;
        cells.push({
          rIdx: r,
          cIdx: c,
          color: bandColor,
          hp: 1,
          kind: 'normal',
          score: 100 + (rows - r) * 5,
        });
      }
    }

    const totalCells = cells.length;
    const maxRowIndex = Math.max(...cells.map((c) => c.rIdx));

    // 4. 先從剩餘預算中隨機配置「不可破壞鋼牆 #」（每塊 +1 難度，嚴格 <= 10%，且不封死任何一列）
    let indestructibleCount = 0;
    const maxIndestructibleTotal = Math.floor(totalCells * DIRECTOR_CONFIG.maxIndestructibleRatio);
    const steelShare = stageNumber === 1 ? 0.12 : 0.16 + Math.random() * 0.18;
    const steelBudgetCap = Math.min(
      maxIndestructibleTotal,
      Math.floor((remainingBudget * steelShare) / DIRECTOR_CONFIG.difficultyCost.indestructible)
    );

    const rowTotalCounts = new Map<number, number>();
    const rowSteelCounts = new Map<number, number>();
    for (const cell of cells) {
      rowTotalCounts.set(cell.rIdx, (rowTotalCounts.get(cell.rIdx) ?? 0) + 1);
    }

    const steelCandidates = cells
      .map((cell, idx) => ({ cell, idx }))
      .filter(({ cell }) => cell.rIdx > 0 && cell.rIdx < maxRowIndex && !movingRows.has(cell.rIdx));
    this.shuffle(steelCandidates);

    for (const { cell } of steelCandidates) {
      if (indestructibleCount >= steelBudgetCap) break;
      if (remainingBudget < DIRECTOR_CONFIG.difficultyCost.indestructible) break;

      const rowTot = rowTotalCounts.get(cell.rIdx) ?? 1;
      const rowSteel = rowSteelCounts.get(cell.rIdx) ?? 0;
      const maxForRow = Math.max(1, Math.floor(rowTot * DIRECTOR_CONFIG.maxIndestructiblePerRowRatio));
      if (rowSteel >= maxForRow) continue;

      cell.kind = 'indestructible';
      cell.color = 'steel';
      cell.hp = 999;
      cell.score = 0;

      indestructibleCount += 1;
      rowSteelCounts.set(cell.rIdx, rowSteel + 1);
      remainingBudget -= DIRECTOR_CONFIG.difficultyCost.indestructible;
      spentDifficulty += DIRECTOR_CONFIG.difficultyCost.indestructible;
    }

    // 5. 剩餘難度配額全部投入「無上限多血量重裝磚」（3HP +1、5HP +2、高關無上限疊加）
    const stageMaxHp = DIRECTOR_CONFIG.getMaxBrickHpForStage(stageNumber);
    const hpPool = this.buildHpTierPool(stageMaxHp);
    const upgradable = cells.filter((c) => c.kind === 'normal');
    this.shuffle(upgradable);

    let actualMaxHp = 1;

    // 第一輪：盡可能分散到不同磚塊上
    for (const cell of upgradable) {
      if (remainingBudget <= 0) break;
      const affordable = hpPool.filter(
        (hp) => DIRECTOR_CONFIG.getHpDifficultyCost(hp) <= remainingBudget
      );
      if (affordable.length === 0) break;

      const chosenHp = this.pickWeightedHp(affordable, stageNumber);
      const cost = DIRECTOR_CONFIG.getHpDifficultyCost(chosenHp);

      cell.hp = chosenHp;
      cell.color = chosenHp >= 5 ? 'stone' : cell.color;
      cell.score = 100 + chosenHp * 55;
      actualMaxHp = Math.max(actualMaxHp, chosenHp);

      remainingBudget -= cost;
      spentDifficulty += cost;
    }

    // 第二輪：超高關卡如果還有超多難度預算，繼續把現有磚塊無上限強化上去！
    let safetyLoops = 0;
    while (remainingBudget >= 2 && upgradable.length > 0 && safetyLoops < 400) {
      safetyLoops += 1;
      const cell = upgradable[Math.floor(Math.random() * upgradable.length)];
      const addHp = Math.min(4, Math.max(2, Math.floor(stageNumber / 2)));
      const prevCost = DIRECTOR_CONFIG.getHpDifficultyCost(cell.hp);
      const nextHp = cell.hp + addHp;
      const nextCost = DIRECTOR_CONFIG.getHpDifficultyCost(nextHp);
      const deltaCost = Math.max(1, nextCost - prevCost);

      if (deltaCost > remainingBudget) break;

      cell.hp = nextHp;
      cell.color = 'stone';
      cell.score = 100 + nextHp * 55;
      actualMaxHp = Math.max(actualMaxHp, nextHp);
      remainingBudget -= deltaCost;
      spentDifficulty += deltaCost;
    }

    // 6. 放置 3×3 連鎖炸藥磚（B）：佔總磚塊約 4.5% ~ 8.5%，創造解壓戰術突破口
    const bombRatio =
      DIRECTOR_CONFIG.bombRatioMin +
      Math.random() * (DIRECTOR_CONFIG.bombRatioMax - DIRECTOR_CONFIG.bombRatioMin);
    const targetBombs = Math.max(3, Math.round(totalCells * bombRatio));
    const bombCandidates = cells.filter((c) => c.kind === 'normal' && c.hp <= 3);
    this.shuffle(bombCandidates);

    let bombCount = 0;
    for (const cell of bombCandidates.slice(0, targetBombs)) {
      cell.kind = 'bomb';
      cell.color = 'bomb';
      cell.hp = 1;
      cell.score = 160;
      bombCount += 1;
    }

    // 7. 嚴格依遞減曲線放置 ? 神秘技能磚（Stage 1: 10%, Stage 2: 5%, Stage 3: 3%, Stage 4+: 0%）
    const mysteryRatio = DIRECTOR_CONFIG.getMysteryRatio(stageNumber);
    const targetMystery = Math.round(totalCells * mysteryRatio);
    let mysteryCount = 0;

    if (targetMystery > 0) {
      const mysteryCandidates = cells.filter((c) => c.kind === 'normal');
      this.shuffle(mysteryCandidates);
      for (const cell of mysteryCandidates.slice(0, targetMystery)) {
        cell.kind = 'mystery';
        cell.color = 'mystery';
        cell.hp = 1;
        cell.score = 150;
        mysteryCount += 1;
      }
    }

    // 8. 將抽象藍圖實體化為實際座標與物理 Brick 陣列
    const { sideMargin, gap, topOffset, maxHeight, maxAreaHeight } = GAME_CONFIG.bricks;
    // 若有下壓牆，初始磚牆略高、留出更多垂直緩衝空間
    const areaHeight = modifiers.includes('pressing_wall')
      ? maxAreaHeight - 48
      : maxAreaHeight;
    const usableWidth = GAME_CONFIG.world.width - sideMargin * 2;
    const brickWidth = (usableWidth - gap * (cols - 1)) / cols;
    const fittedHeight = (areaHeight - gap * (rows - 1)) / rows;
    const brickHeight = Math.max(10, Math.min(maxHeight, fittedHeight));

    // 為每個移動列預先指定一致的滑動速度與相位，確保同列方塊整齊同步滑動不互撞
    const rowMoveMeta = new Map<number, { range: number; speed: number; phase: number }>();
    let dirSign = 1;
    for (const r of movingRows) {
      rowMoveMeta.set(r, {
        range: (brickWidth + gap) * 1.85,
        speed: 1.05 + Math.random() * 0.55,
        phase: dirSign > 0 ? 0 : Math.PI,
      });
      dirSign *= -1;
    }

    const bricks: Brick[] = cells.map((cell) => {
      const x = sideMargin + cell.cIdx * (brickWidth + gap);
      const y = topOffset + cell.rIdx * (brickHeight + gap);
      const move = rowMoveMeta.get(cell.rIdx);

      const brick = new Brick({
        x,
        y,
        width: brickWidth,
        height: brickHeight,
        hp: cell.hp,
        color: cell.color,
        score: cell.score,
        kind: cell.kind,
        rowIndex: cell.rIdx,
        moveRange: move?.range ?? 0,
        moveSpeed: move?.speed ?? 0,
        movePhase: move?.phase ?? 0,
      });
      brick.spawnProgress = -0.02 * (cell.rIdx + cell.cIdx * 0.25);
      return brick;
    });

    const modLabels = modifiers.map((id) => DIRECTOR_CONFIG.modifiers[id].nameZh);
    const modDesc =
      modLabels.length > 0 ? `機關：${modLabels.join(' ＋ ')}` : '純粹熱身陣列（無場地機關）';
    const mysteryDesc =
      mysteryCount > 0 ? `? 技能磚 ${Math.round(mysteryRatio * 100)}%` : '無 ? 技能磚（純實戰驗收）';

    return {
      stageNumber,
      name: silhouette.name,
      subtitle: `${modDesc} · ${mysteryDesc} · 最高磚血 ${actualMaxHp} HP`,
      difficultyScore: spentDifficulty,
      maxBrickHp: actualMaxHp,
      modifiers,
      bricks,
      mysteryCount,
      indestructibleCount,
      bombCount,
    };
  }

  private rollModifiers(stageNumber: number, budget: number): ArenaModifierId[] {
    if (stageNumber <= 1) return [];

    const eligible = (Object.keys(DIRECTOR_CONFIG.modifiers) as ArenaModifierId[]).filter(
      (id) => DIRECTOR_CONFIG.modifiers[id].minStage <= stageNumber
    );
    this.shuffle(eligible);

    // 隨關卡提高同時觸發的機關上限，但最多不把總預算吃超過 50%
    const maxMods = stageNumber === 2 ? 1 : stageNumber === 3 ? 2 : Math.min(eligible.length, 3);
    const maxModBudget = Math.floor(budget * 0.55);

    const chosen: ArenaModifierId[] = [];
    let modBudgetUsed = 0;

    for (const id of eligible) {
      if (chosen.length >= maxMods) break;
      const cost = DIRECTOR_CONFIG.modifiers[id].difficultyCost;
      if (modBudgetUsed + cost <= maxModBudget) {
        // 第 2 關必抽 1 個；之後每個候選高機率抽入
        if (chosen.length === 0 || Math.random() < 0.72) {
          chosen.push(id);
          modBudgetUsed += cost;
        }
      }
    }

    return chosen;
  }

  private pickSilhouette(stageNumber: number): SilhouetteSpec {
    if (stageNumber === 1) {
      this.lastSilhouetteIdx = 0;
      return SILHOUETTES[0];
    }
    let idx = Math.floor(Math.random() * SILHOUETTES.length);
    if (idx === this.lastSilhouetteIdx) {
      idx = (idx + 1) % SILHOUETTES.length;
    }
    this.lastSilhouetteIdx = idx;
    return SILHOUETTES[idx];
  }

  private buildHpTierPool(maxHp: number): number[] {
    const tiers: number[] = [];
    if (maxHp >= 3) tiers.push(3);
    if (maxHp >= 5) tiers.push(5);
    let current = 7;
    while (current <= maxHp) {
      tiers.push(current);
      current += Math.max(2, Math.floor(current * 0.35));
    }
    if (maxHp > 5 && tiers[tiers.length - 1] !== maxHp) {
      tiers.push(maxHp);
    }
    return tiers;
  }

  private pickWeightedHp(tiers: number[], stageNumber: number): number {
    // 越後面關卡越偏向高血量層級
    const bias = Math.min(0.85, 0.25 + stageNumber * 0.08);
    const r = Math.pow(Math.random(), 1 - bias * 0.65);
    const idx = Math.min(tiers.length - 1, Math.floor(r * tiers.length));
    return tiers[idx];
  }

  private shuffle<T>(arr: T[]): void {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }
}
