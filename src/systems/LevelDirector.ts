import {
  DIRECTOR_CONFIG,
  type ArenaModifierId,
  type HazardBrickId,
} from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import type { BrickColorKey } from '../config/theme';
import type {
  HazardLevelMap,
  ModifierLevelMap,
  UnlockRollAward,
} from '../core/types';
import { Brick, type BrickKind } from '../entities/Brick';

export interface GenerateStageInput {
  stageNumber: number;
  challengeLevel: number;
  modifierLevels: ModifierLevelMap;
  hazardLevels: HazardLevelMap;
}

export interface GeneratedStage {
  stageNumber: number;
  name: string;
  subtitle: string;
  challengeLevel: number;
  spentDifficulty: number;
  maxBrickHp: number;
  modifierLevels: ModifierLevelMap;
  hazardLevels: HazardLevelMap;
  bricks: Brick[];
  mysteryCount: number;
  indestructibleCount: number;
  bombCount: number;
  hazardCounts: Partial<Record<HazardBrickId, number>>;
}

interface CellBlueprint {
  rIdx: number;
  cIdx: number;
  color: BrickColorKey;
  hp: number;
  kind: BrickKind;
  hazardLevel: number;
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
 * v0.2 無限關卡動態導演（Procedural Difficulty Director）
 * - 每 3 關永久解鎖／疊層：1 場地機關 + 1 惡劣磚塊（第 3 關必為 倒數下壓 + 不可破壞磚）
 * - 挑戰等級採指數乘法成長（前一關 × 1.5 ~ 2.0）
 * - 場地機關與所有磚塊共用同一份挑戰等級預算
 */
export class LevelDirector {
  private lastSilhouetteIdx = -1;

  /**
   * 檢查該關是否觸發每 3 關的雙軌抽取（Stage 3, 6, 9, ...）
   */
  public rollStageUnlocks(
    stageNumber: number,
    currentModifiers: ModifierLevelMap,
    currentHazards: HazardLevelMap
  ): UnlockRollAward | null {
    if (stageNumber < DIRECTOR_CONFIG.unlockEveryNStages) return null;
    if (stageNumber % DIRECTOR_CONFIG.unlockEveryNStages !== 0) return null;

    // 第 3 關固定解鎖：倒數下壓 Lv.1 ＋ 不可破壞磚 Lv.1
    if (stageNumber === DIRECTOR_CONFIG.unlockEveryNStages) {
      const prevPress = currentModifiers.pressing_wall ?? 0;
      const prevSteel = currentHazards.indestructible ?? 0;
      return {
        stageNumber,
        modifierUnlock: {
          id: 'pressing_wall',
          prevLevel: prevPress,
          newLevel: Math.min(DIRECTOR_CONFIG.modifiers.pressing_wall.maxLevel, prevPress + 1),
        },
        hazardUnlock: {
          id: 'indestructible',
          prevLevel: prevSteel,
          newLevel: Math.min(DIRECTOR_CONFIG.hazards.indestructible.maxLevel, prevSteel + 1),
        },
      };
    }

    // 第 6、9、12... 關：從尚未滿層的場地機關與惡劣磚池各隨機抽 1 層
    const availableMods = (Object.keys(DIRECTOR_CONFIG.modifiers) as ArenaModifierId[]).filter(
      (id) => (currentModifiers[id] ?? 0) < DIRECTOR_CONFIG.modifiers[id].maxLevel
    );
    const availableHazards = (Object.keys(DIRECTOR_CONFIG.hazards) as HazardBrickId[]).filter(
      (id) => (currentHazards[id] ?? 0) < DIRECTOR_CONFIG.hazards[id].maxLevel
    );

    if (availableMods.length === 0 && availableHazards.length === 0) {
      return null;
    }

    const pickedMod =
      availableMods.length > 0
        ? availableMods[Math.floor(Math.random() * availableMods.length)]
        : null;
    const pickedHazard =
      availableHazards.length > 0
        ? availableHazards[Math.floor(Math.random() * availableHazards.length)]
        : null;

    return {
      stageNumber,
      modifierUnlock: pickedMod
        ? {
            id: pickedMod,
            prevLevel: currentModifiers[pickedMod] ?? 0,
            newLevel: (currentModifiers[pickedMod] ?? 0) + 1,
          }
        : null,
      hazardUnlock: pickedHazard
        ? {
            id: pickedHazard,
            prevLevel: currentHazards[pickedHazard] ?? 0,
            newLevel: (currentHazards[pickedHazard] ?? 0) + 1,
          }
        : null,
    };
  }

  public cloneStageBricks(stage: GeneratedStage): Brick[] {
    return stage.bricks.map((b) => b.cloneFresh());
  }

  public generateStage(input: GenerateStageInput): GeneratedStage {
    const { stageNumber, challengeLevel } = input;
    const modifierLevels: ModifierLevelMap = { ...input.modifierLevels };
    const hazardLevels: HazardLevelMap = { ...input.hazardLevels };

    let remainingBudget = challengeLevel;
    let spentDifficulty = 0;

    // 1. 扣除所有已繼承場地機關的共用預算（每層難度翻倍；巡邏護盾難度 0）
    const activeModIds = (Object.keys(modifierLevels) as ArenaModifierId[]).filter(
      (id) => (modifierLevels[id] ?? 0) > 0
    );
    for (const id of activeModIds) {
      const lv = modifierLevels[id] ?? 0;
      const cost = DIRECTOR_CONFIG.getModifierCost(id, lv);
      spentDifficulty += cost;
      remainingBudget = Math.max(0, remainingBudget - cost);
    }

    // 2. 建置建築輪廓（14~19 層 × 14 欄）
    const cols = 14;
    const rows = Math.min(19, 14 + Math.min(5, Math.floor((stageNumber - 1) / 2)));
    const silhouette = this.pickSilhouette(stageNumber);
    const mask = silhouette.buildMask(rows, cols);

    // 移動方塊列：Lv.1=3 列、Lv.2=4 列、Lv.3=5 列
    const shiftLevel = modifierLevels.moving_bricks ?? 0;
    const movingRows = new Set<number>();
    if (shiftLevel > 0) {
      const desiredMoving = Math.min(rows - 2, shiftLevel + 2);
      const rowCandidates = Array.from({ length: rows - 1 }, (_, i) => i);
      this.shuffle(rowCandidates);
      for (const r of rowCandidates.slice(0, desiredMoving)) {
        movingRows.add(r);
        for (let c = 0; c < cols; c++) {
          mask[r][c] = c >= 2 && c < cols - 2;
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
          hazardLevel: 1,
          score: 100 + (rows - r) * 5,
        });
      }
    }

    const totalCells = cells.length;
    const maxRowIndex = Math.max(...cells.map((c) => c.rIdx));
    const hazardCounts: Partial<Record<HazardBrickId, number>> = {};

    const rowTotalCounts = new Map<number, number>();
    const rowSteelCounts = new Map<number, number>();
    for (const cell of cells) {
      rowTotalCounts.set(cell.rIdx, (rowTotalCounts.get(cell.rIdx) ?? 0) + 1);
    }

    // 3. 共用剩餘預算：先在已解鎖的惡劣磚塊之間隨機輪抽配置（每種遵守各自層數上限與難度翻倍單價）
    const activeHazards = (Object.keys(hazardLevels) as HazardBrickId[]).filter(
      (id) => (hazardLevels[id] ?? 0) > 0
    );
    const hazardCaps = new Map<HazardBrickId, number>();
    for (const hId of activeHazards) {
      const lv = hazardLevels[hId] ?? 1;
      const ratio = DIRECTOR_CONFIG.getHazardMaxRatio(hId, lv);
      hazardCaps.set(hId, Math.floor(totalCells * ratio));
      hazardCounts[hId] = 0;
    }

    if (activeHazards.length > 0 && remainingBudget > 0) {
      // 預留部分預算給重裝磚，其餘投入惡劣磚隨機抽選（但完全共用同一個池）
      const hazardBudgetTarget = Math.max(
        Math.min(remainingBudget, 15),
        Math.floor(remainingBudget * (0.45 + Math.random() * 0.25))
      );
      let hazardSpent = 0;

      const normalPool = cells.filter((c) => c.kind === 'normal');
      this.shuffle(normalPool);

      let cursor = 0;
      let attempts = 0;
      while (
        hazardSpent < hazardBudgetTarget &&
        remainingBudget > 0 &&
        cursor < normalPool.length &&
        attempts < 600
      ) {
        attempts += 1;
        const affordableHazards = activeHazards.filter((hId) => {
          const lv = hazardLevels[hId] ?? 1;
          const cost = DIRECTOR_CONFIG.getHazardUnitCost(hId, lv);
          const count = hazardCounts[hId] ?? 0;
          const cap = hazardCaps.get(hId) ?? 0;
          return cost <= remainingBudget && count < cap;
        });

        if (affordableHazards.length === 0) break;

        const chosenId = affordableHazards[Math.floor(Math.random() * affordableHazards.length)];
        const lv = hazardLevels[chosenId] ?? 1;
        const cost = DIRECTOR_CONFIG.getHazardUnitCost(chosenId, lv);

        // 找到一個合規的位置
        let targetCell: CellBlueprint | null = null;
        for (let k = cursor; k < normalPool.length; k++) {
          const cand = normalPool[k];
          if (cand.kind !== 'normal') continue;

          if (chosenId === 'indestructible') {
            if (cand.rIdx === 0 || cand.rIdx === maxRowIndex || movingRows.has(cand.rIdx)) {
              continue;
            }
            const rowTot = rowTotalCounts.get(cand.rIdx) ?? 1;
            const rowSteel = rowSteelCounts.get(cand.rIdx) ?? 0;
            const maxForRow = Math.max(
              1,
              Math.floor(rowTot * DIRECTOR_CONFIG.maxIndestructiblePerRowRatio)
            );
            if (rowSteel >= maxForRow) continue;
          }

          targetCell = cand;
          // 交換到 cursor 位置加速後續尋找
          [normalPool[cursor], normalPool[k]] = [normalPool[k], normalPool[cursor]];
          cursor += 1;
          break;
        }

        if (!targetCell) {
          // 此惡劣磚已無合法空位，設為已達上限避免死迴圈
          hazardCaps.set(chosenId, hazardCounts[chosenId] ?? 0);
          continue;
        }

        targetCell.kind = chosenId;
        targetCell.hazardLevel = lv;
        if (chosenId === 'indestructible') {
          targetCell.color = 'steel';
          targetCell.hp = 999;
          targetCell.score = 0;
          rowSteelCounts.set(targetCell.rIdx, (rowSteelCounts.get(targetCell.rIdx) ?? 0) + 1);
        } else if (chosenId === 'shield_brick') {
          targetCell.color = 'shield_brick';
          targetCell.hp = Math.min(3, lv);
          targetCell.score = 260 * lv;
        } else if (chosenId === 'blackhole_brick') {
          targetCell.color = 'blackhole_brick';
          targetCell.hp = 1;
          targetCell.score = 320 * lv;
        } else if (chosenId === 'sacrifice_brick') {
          targetCell.color = 'sacrifice_brick';
          targetCell.hp = Math.min(3, lv);
          targetCell.score = 350 * lv;
        } else if (chosenId === 'warden_brick') {
          targetCell.color = 'warden_brick';
          targetCell.hp = Math.min(3, lv + 1);
          targetCell.score = 300 * lv;
        }

        hazardCounts[chosenId] = (hazardCounts[chosenId] ?? 0) + 1;
        hazardSpent += cost;
        remainingBudget -= cost;
        spentDifficulty += cost;
      }
    }

    // 4. 剩餘挑戰預算全數投入「重裝多血量磚」（無上限成長）
    const stageMaxHp = DIRECTOR_CONFIG.getMaxBrickHpForStage(stageNumber, challengeLevel);
    const hpPool = this.buildHpTierPool(stageMaxHp);
    const upgradable = cells.filter((c) => c.kind === 'normal');
    this.shuffle(upgradable);

    let actualMaxHp = 1;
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

    // 超高挑戰等級第二輪無上限血量疊加
    let boostLoops = 0;
    while (remainingBudget >= 2 && upgradable.length > 0 && boostLoops < 600) {
      boostLoops += 1;
      const cell = upgradable[Math.floor(Math.random() * upgradable.length)];
      const addHp = Math.max(2, Math.floor(Math.sqrt(challengeLevel) * 0.4));
      const prevCost = DIRECTOR_CONFIG.getHpDifficultyCost(cell.hp);
      const nextHp = cell.hp + addHp;
      const deltaCost = Math.max(1, DIRECTOR_CONFIG.getHpDifficultyCost(nextHp) - prevCost);
      if (deltaCost > remainingBudget) break;

      cell.hp = nextHp;
      cell.color = 'stone';
      cell.score = 100 + nextHp * 55;
      actualMaxHp = Math.max(actualMaxHp, nextHp);
      remainingBudget -= deltaCost;
      spentDifficulty += deltaCost;
    }

    // 5. 放置 3×3 炸藥連鎖磚（20% 超爽連鎖核爆；優先放低血一般磚，不夠再補其他一般磚）
    const bombRatio =
      DIRECTOR_CONFIG.bombRatioMin +
      Math.random() * (DIRECTOR_CONFIG.bombRatioMax - DIRECTOR_CONFIG.bombRatioMin);
    const targetBombs = Math.max(3, Math.round(totalCells * bombRatio));
    const lowHpNormal = cells.filter((c) => c.kind === 'normal' && c.hp <= 3);
    const highHpNormal = cells.filter((c) => c.kind === 'normal' && c.hp > 3);
    this.shuffle(lowHpNormal);
    this.shuffle(highHpNormal);
    const bombCandidates = [...lowHpNormal, ...highHpNormal];

    let bombCount = 0;
    for (const cell of bombCandidates.slice(0, targetBombs)) {
      cell.kind = 'bomb';
      cell.color = 'bomb';
      cell.hp = 1;
      cell.score = 160;
      bombCount += 1;
    }

    // 6. 放置 ? 神秘技能磚（Stage 1: 10%, Stage 2: 5%, Stage 3: 3%, Stage 4+: 0%）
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

    // 7. 實體化 Brick 陣列
    const { sideMargin, gap, topOffset, maxHeight, maxAreaHeight } = GAME_CONFIG.bricks;
    const hasPress = (modifierLevels.pressing_wall ?? 0) > 0;
    const areaHeight = hasPress ? maxAreaHeight - 48 : maxAreaHeight;
    const usableWidth = GAME_CONFIG.world.width - sideMargin * 2;
    const brickWidth = (usableWidth - gap * (cols - 1)) / cols;
    const fittedHeight = (areaHeight - gap * (rows - 1)) / rows;
    const brickHeight = Math.max(10, Math.min(maxHeight, fittedHeight));

    const rowMoveMeta = new Map<number, { range: number; speed: number; phase: number }>();
    let dirSign = 1;
    const shiftSpeedBase = 1.0 + (shiftLevel - 1) * 0.45;
    for (const r of movingRows) {
      rowMoveMeta.set(r, {
        range: (brickWidth + gap) * 1.85,
        speed: shiftSpeedBase + Math.random() * 0.4,
        phase: dirSign > 0 ? 0 : Math.PI,
      });
      dirSign *= -1;
    }

    const bricks: Brick[] = cells.map((cell) => {
      const x = sideMargin + cell.cIdx * (brickWidth + gap);
      const y = topOffset + cell.rIdx * (brickHeight + gap);
      const move = rowMoveMeta.get(cell.rIdx);

      return new Brick({
        x,
        y,
        width: brickWidth,
        height: brickHeight,
        hp: cell.hp,
        color: cell.color,
        score: cell.score,
        kind: cell.kind,
        hazardLevel: cell.hazardLevel,
        rowIndex: cell.rIdx,
        colIndex: cell.cIdx,
        moveRange: move?.range ?? 0,
        moveSpeed: move?.speed ?? 0,
        movePhase: move?.phase ?? 0,
        spawnProgress: -0.02 * (cell.rIdx + cell.cIdx * 0.25),
      });
    });

    const modLabels = activeModIds.map(
      (id) => `${DIRECTOR_CONFIG.modifiers[id].nameZh} Lv.${modifierLevels[id]}`
    );
    const modDesc = modLabels.length > 0 ? modLabels.join(' · ') : '無場地機關（初始構築期）';

    return {
      stageNumber,
      name: silhouette.name,
      subtitle: `${modDesc} · 最高磚血 ${actualMaxHp} HP`,
      challengeLevel,
      spentDifficulty,
      maxBrickHp: actualMaxHp,
      modifierLevels,
      hazardLevels,
      bricks,
      mysteryCount,
      indestructibleCount: hazardCounts.indestructible ?? 0,
      bombCount,
      hazardCounts,
    };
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
    const bias = Math.min(0.88, 0.25 + stageNumber * 0.08);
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
