import { describe, expect, it } from 'vitest';
import {
  DIRECTOR_CONFIG,
  type ArenaModifierId,
  type HazardBrickId,
} from '../src/config/directorConfig';
import type { HazardLevelMap, ModifierLevelMap } from '../src/core/types';
import { LevelDirector } from '../src/systems/LevelDirector';

describe('DIRECTOR_CONFIG v0.2 指數挑戰等級與疊層難度翻倍', () => {
  it('每關挑戰等級為前一關 × 1.5 ~ 2.0 隨機取且嚴格成長', () => {
    for (let i = 0; i < 200; i++) {
      const prev = 20 + i;
      const next = DIRECTOR_CONFIG.rollNextChallengeLevel(prev);
      expect(next).toBeGreaterThanOrEqual(Math.round(prev * 1.5));
      expect(next).toBeLessThanOrEqual(Math.round(prev * 2.0));
    }
  });

  it('場地機關與惡劣磚塊每疊一層難度翻倍，且巡邏護盾維持難度 0', () => {
    expect(DIRECTOR_CONFIG.getModifierCost('portals', 1)).toBe(3);
    expect(DIRECTOR_CONFIG.getModifierCost('portals', 2)).toBe(6);
    expect(DIRECTOR_CONFIG.getModifierCost('portals', 3)).toBe(12);

    expect(DIRECTOR_CONFIG.getModifierCost('moving_bricks', 1)).toBe(3);
    expect(DIRECTOR_CONFIG.getModifierCost('moving_bricks', 2)).toBe(6);
    expect(DIRECTOR_CONFIG.getModifierCost('moving_bricks', 3)).toBe(12);

    expect(DIRECTOR_CONFIG.getModifierCost('pressing_wall', 1)).toBe(10);
    expect(DIRECTOR_CONFIG.getModifierCost('pressing_wall', 2)).toBe(20);
    expect(DIRECTOR_CONFIG.getModifierCost('pressing_wall', 3)).toBe(40);

    expect(DIRECTOR_CONFIG.getModifierCost('moving_shield', 1)).toBe(0);

    expect(DIRECTOR_CONFIG.getHazardUnitCost('indestructible', 1)).toBe(1);
    expect(DIRECTOR_CONFIG.getHazardUnitCost('indestructible', 2)).toBe(2);
    expect(DIRECTOR_CONFIG.getHazardUnitCost('indestructible', 3)).toBe(4);

    expect(DIRECTOR_CONFIG.getHazardUnitCost('shield_brick', 1)).toBe(5);
    expect(DIRECTOR_CONFIG.getHazardUnitCost('shield_brick', 2)).toBe(10);
    expect(DIRECTOR_CONFIG.getHazardUnitCost('blackhole_brick', 1)).toBe(10);
    expect(DIRECTOR_CONFIG.getHazardUnitCost('sacrifice_brick', 1)).toBe(10);
    expect(DIRECTOR_CONFIG.getHazardUnitCost('warden_brick', 1)).toBe(5);
  });

  it('倒數下壓區間嚴格落在 8.0s ~ 2.0s 且隨層數加速', () => {
    const lv1Early = DIRECTOR_CONFIG.getPressIntervalSec(1, 3);
    const lv2Mid = DIRECTOR_CONFIG.getPressIntervalSec(2, 9);
    const lv3Late = DIRECTOR_CONFIG.getPressIntervalSec(3, 20);

    expect(lv1Early).toBeCloseTo(8.0, 2);
    expect(lv3Late).toBeCloseTo(2.0, 2);
    expect(lv1Early).toBeGreaterThan(lv2Mid);
    expect(lv2Mid).toBeGreaterThan(lv3Late);
  });

  it('? 磚比例前 3 關為 20%（養成爽期），第 4 關起固定為 5%（無限續航）', () => {
    expect(DIRECTOR_CONFIG.getMysteryRatio(1)).toBe(0.2);
    expect(DIRECTOR_CONFIG.getMysteryRatio(2)).toBe(0.2);
    expect(DIRECTOR_CONFIG.getMysteryRatio(3)).toBe(0.2);
    expect(DIRECTOR_CONFIG.getMysteryRatio(4)).toBe(0.05);
    expect(DIRECTOR_CONFIG.getMysteryRatio(18)).toBe(0.05);
  });
});

describe('LevelDirector v0.2 每 3 關雙軌抽取與無限戰役壓力測試', () => {
  it('第 3 關必解鎖倒數下壓 Lv.1 + 不可破壞磚 Lv.1；非 3 倍數關卡不觸發抽取', () => {
    const director = new LevelDirector();
    expect(director.rollStageUnlocks(1, {}, {})).toBeNull();
    expect(director.rollStageUnlocks(2, {}, {})).toBeNull();
    expect(director.rollStageUnlocks(4, {}, {})).toBeNull();

    const s3 = director.rollStageUnlocks(3, {}, {});
    expect(s3).not.toBeNull();
    expect(s3!.modifierUnlock).toEqual({ id: 'pressing_wall', prevLevel: 0, newLevel: 1 });
    expect(s3!.hazardUnlock).toEqual({ id: 'indestructible', prevLevel: 0, newLevel: 1 });
  });

  it('模擬 15 場完整的 1~15 關戰役（共 225 關），驗證永久繼承、上限保護與防封死', () => {
    const director = new LevelDirector();

    for (let run = 0; run < 15; run++) {
      let challenge: number = DIRECTOR_CONFIG.initialChallengeLevel;
      const modLevels: ModifierLevelMap = {};
      const hazLevels: HazardLevelMap = {};

      for (let stageNum = 1; stageNum <= 15; stageNum++) {
        if (stageNum > 1) {
          challenge = DIRECTOR_CONFIG.rollNextChallengeLevel(challenge);
        }

        const unlock = director.rollStageUnlocks(stageNum, modLevels, hazLevels);
        if (stageNum % 3 === 0) {
          expect(unlock).not.toBeNull();
          if (unlock?.modifierUnlock) {
            const id = unlock.modifierUnlock.id as ArenaModifierId;
            modLevels[id] = unlock.modifierUnlock.newLevel;
            expect(modLevels[id]).toBeLessThanOrEqual(DIRECTOR_CONFIG.modifiers[id].maxLevel);
          }
          if (unlock?.hazardUnlock) {
            const id = unlock.hazardUnlock.id as HazardBrickId;
            hazLevels[id] = unlock.hazardUnlock.newLevel;
            expect(hazLevels[id]).toBeLessThanOrEqual(DIRECTOR_CONFIG.hazards[id].maxLevel);
          }
        }

        const stage = director.generateStage({
          stageNumber: stageNum,
          challengeLevel: challenge,
          modifierLevels: modLevels,
          hazardLevels: hazLevels,
        });

        const totalBricks = stage.bricks.length;
        expect(totalBricks).toBeGreaterThan(40);

        // 第 1~2 關僅包含基礎磚塊（一般、重裝、?、炸藥）
        if (stageNum <= 2) {
          expect(stage.indestructibleCount).toBe(0);
          expect(Object.values(stage.hazardCounts).reduce((a, b) => a + (b ?? 0), 0)).toBe(0);
        }

        // 不可破壞磚嚴格 <= 當前層數上限（10% / 20% / 30%）且絕不封死單列
        const steelLv = hazLevels.indestructible ?? 0;
        const maxSteelRatio =
          steelLv > 0 ? DIRECTOR_CONFIG.getHazardMaxRatio('indestructible', steelLv) : 0;
        expect(stage.indestructibleCount).toBeLessThanOrEqual(Math.floor(totalBricks * maxSteelRatio));

        const rowTotals = new Map<number, number>();
        const rowSteel = new Map<number, number>();
        for (const b of stage.bricks) {
          rowTotals.set(b.rowIndex, (rowTotals.get(b.rowIndex) ?? 0) + 1);
          if (b.indestructible) {
            rowSteel.set(b.rowIndex, (rowSteel.get(b.rowIndex) ?? 0) + 1);
          }
        }
        for (const [r, cnt] of rowSteel.entries()) {
          expect(cnt).toBeLessThan(rowTotals.get(r) ?? 1);
        }

        // ? 磚與炸藥磚比例符合設定（前 3 關 20% ? 磚、第 4 關起 5%；炸藥 20%）
        const expectedMysteryRatio = DIRECTOR_CONFIG.getMysteryRatio(stageNum);
        expect(stage.mysteryCount).toBeGreaterThan(0);
        expect(stage.mysteryCount).toBeLessThanOrEqual(
          Math.round(totalBricks * expectedMysteryRatio)
        );
        if (stageNum <= 3) {
          expect(stage.mysteryCount).toBe(Math.round(totalBricks * 0.2));
          expect(stage.bombCount).toBe(Math.round(totalBricks * 0.2));
        }

        // 重試複製功能驗證：產出的磚塊為全新滿血、位置還原
        const cloned = director.cloneStageBricks(stage);
        expect(cloned.length).toBe(stage.bricks.length);
        expect(cloned[0].x).toBe(stage.bricks[0].baseX);
        expect(cloned[0].hp).toBe(stage.bricks[0].maxHp);
      }
    }
  });
});
