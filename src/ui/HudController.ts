import { DIRECTOR_CONFIG } from '../config/directorConfig';
import type { HudSnapshot } from '../core/types';

export interface HudActions {
  onPrimary: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
}

/**
 * 專職負責 DOM HUD 與覆蓋層（開始／暫停／過關／結算），與遊戲邏輯完全分離。
 */
export class HudController {
  private stageEl: HTMLElement;
  private scoreEl: HTMLElement;
  private comboEl: HTMLElement;
  private speedEl: HTMLElement;
  private livesEl: HTMLElement;
  private buffPierceEl: HTMLElement;
  private buffSpreadEl: HTMLElement;
  private buffBurstEl: HTMLElement;
  private stageModifiersEl: HTMLElement;
  private soundBtn: HTMLButtonElement;
  private pauseBtn: HTMLButtonElement;

  private overlayEl: HTMLElement;
  private kickerEl: HTMLElement;
  private titleEl: HTMLElement;
  private descEl: HTMLElement;
  private primaryBtn: HTMLButtonElement;
  private secondaryBtn: HTMLButtonElement;
  private hintEl: HTMLElement;

  constructor(actions: HudActions) {
    this.stageEl = this.mustGet('hud-stage');
    this.scoreEl = this.mustGet('hud-score');
    this.comboEl = this.mustGet('hud-combo');
    this.speedEl = this.mustGet('hud-speed');
    this.livesEl = this.mustGet('hud-lives');
    this.buffPierceEl = this.mustGet('buff-pierce');
    this.buffSpreadEl = this.mustGet('buff-spread');
    this.buffBurstEl = this.mustGet('buff-burst');
    this.stageModifiersEl = this.mustGet('stage-modifiers');
    this.soundBtn = this.mustGet('btn-sound') as HTMLButtonElement;
    this.pauseBtn = this.mustGet('btn-pause') as HTMLButtonElement;

    this.overlayEl = this.mustGet('overlay');
    this.kickerEl = this.mustGet('overlay-kicker');
    this.titleEl = this.mustGet('overlay-title');
    this.descEl = this.mustGet('overlay-desc');
    this.primaryBtn = this.mustGet('overlay-primary-btn') as HTMLButtonElement;
    this.secondaryBtn = this.mustGet('overlay-secondary-btn') as HTMLButtonElement;
    this.hintEl = this.mustGet('overlay-hint');

    this.primaryBtn.addEventListener('click', actions.onPrimary);
    this.secondaryBtn.addEventListener('click', actions.onRestart);
    this.pauseBtn.addEventListener('click', actions.onTogglePause);
    this.soundBtn.addEventListener('click', actions.onToggleMute);
  }

  public update(snap: HudSnapshot): void {
    this.stageEl.textContent = String(snap.stageNumber).padStart(2, '0');
    this.scoreEl.textContent = String(snap.score).padStart(4, '0');
    this.comboEl.textContent = `×${snap.combo}`;
    this.comboEl.classList.toggle('combo-active', snap.combo > 1);

    this.speedEl.textContent =
      snap.lifeHitCount >= snap.maxSpeedStacks
        ? `${snap.speedMultiplier.toFixed(1)}× MAX`
        : `${snap.speedMultiplier.toFixed(1)}×`;
    this.speedEl.classList.toggle('speed-boosted', snap.speedMultiplier > 1.05);

    this.buffPierceEl.textContent = `PIERCE +${snap.buffs.pierceCount}`;
    this.buffPierceEl.classList.toggle('buff-pierce-active', snap.buffs.pierceCount > 0);

    this.buffSpreadEl.textContent = `SPREAD ×${snap.buffs.spreadCount}`;
    this.buffSpreadEl.classList.toggle('buff-spread-active', snap.buffs.spreadCount > 1);

    this.buffBurstEl.textContent = `BURST ×${snap.buffs.burstCount}`;
    this.buffBurstEl.classList.toggle('buff-burst-active', snap.buffs.burstCount > 1);

    this.renderStageMeta(snap);

    this.soundBtn.textContent = snap.muted ? 'MUTED' : 'SOUND ON';
    this.pauseBtn.textContent = snap.state === 'PAUSED' ? 'RESUME' : 'PAUSE';
    this.pauseBtn.disabled = snap.state !== 'PLAYING' && snap.state !== 'PAUSED';

    this.renderLives(snap.lives);
    this.renderOverlay(snap);
  }

  private renderStageMeta(snap: HudSnapshot): void {
    this.stageModifiersEl.innerHTML = '';

    const threat = document.createElement('span');
    threat.className = 'threat-badge';
    threat.textContent = `THREAT ${snap.stageDifficulty}`;
    this.stageModifiersEl.appendChild(threat);

    for (const modId of snap.stageModifiers) {
      const badge = document.createElement('span');
      badge.className = 'mod-badge';
      badge.textContent = DIRECTOR_CONFIG.modifiers[modId].nameZh;
      this.stageModifiersEl.appendChild(badge);
    }
  }

  private renderLives(lives: number): void {
    this.livesEl.innerHTML = '';

    // 生命儲存無上限：5 條以下顯示極簡圓點，超過 5 條優雅切換為「圓點 ×N」避免版面爆開
    if (lives <= 5) {
      const displaySlots = Math.max(3, lives);
      for (let i = 0; i < displaySlots; i++) {
        const dot = document.createElement('span');
        dot.className = i < lives ? 'life-dot active' : 'life-dot';
        this.livesEl.appendChild(dot);
      }
      return;
    }

    const dot = document.createElement('span');
    dot.className = 'life-dot active extra';
    const count = document.createElement('span');
    count.className = 'lives-count';
    count.textContent = `×${lives}`;
    this.livesEl.appendChild(dot);
    this.livesEl.appendChild(count);
  }

  private renderOverlay(snap: HudSnapshot): void {
    if (snap.state === 'PLAYING') {
      this.overlayEl.classList.add('hidden');
      return;
    }

    this.overlayEl.classList.remove('hidden');
    this.secondaryBtn.classList.add('hidden');

    switch (snap.state) {
      case 'TITLE':
        this.kickerEl.textContent = 'ENDLESS PROCEDURAL ARCADE';
        this.titleEl.textContent = 'MONO BREAK';
        this.descEl.textContent =
          '無限動態隨機生成關卡：前 3 關打破 ? 磚構築永久流派（10% → 5% → 3%），第 4 關起迎接無上限血量磚與隨機機關考驗！';
        this.primaryBtn.textContent = 'START RUN';
        this.hintEl.textContent =
          snap.highScore > 0
            ? `BEST ${snap.highScore} · SPACE 開始 · M 靜音`
            : 'SPACE 開始 · P 暫停 · M 靜音';
        break;

      case 'PAUSED':
        this.kickerEl.textContent = `STAGE ${String(snap.stageNumber).padStart(2, '0')} · ${snap.stageName}`;
        this.titleEl.textContent = 'PAUSED';
        this.descEl.textContent = snap.stageSubtitle;
        this.primaryBtn.textContent = 'RESUME';
        this.secondaryBtn.textContent = 'RESTART';
        this.secondaryBtn.classList.remove('hidden');
        this.hintEl.textContent = '按 P / ESC 繼續遊戲';
        break;

      case 'STAGE_CLEAR':
        this.kickerEl.textContent = `STAGE ${String(snap.stageNumber).padStart(2, '0')} CLEARED · THREAT ${snap.stageDifficulty}`;
        this.titleEl.textContent = 'CLEAN SWEEP';
        this.descEl.textContent = `分數 ${snap.score} — 準備隨機生成第 ${snap.stageNumber + 1} 關（更高難度配額＋無上限磚血）！`;
        this.primaryBtn.textContent = `ENTER STAGE ${String(snap.stageNumber + 1).padStart(2, '0')}`;
        this.hintEl.textContent = '按 SPACE 或點擊按鈕進入下一關';
        break;

      case 'GAME_OVER':
        this.kickerEl.textContent = `REACHED STAGE ${String(snap.stageNumber).padStart(2, '0')}`;
        this.titleEl.textContent = 'RUN ENDED';
        this.descEl.textContent = `本次分數 ${snap.score} · 最高紀錄 ${snap.highScore}`;
        this.primaryBtn.textContent = 'NEW RUN';
        this.hintEl.textContent = '按 SPACE 或 R 開始全新隨機戰役';
        break;

      case 'VICTORY':
        this.kickerEl.textContent = 'ALL STAGES COMPLETE';
        this.titleEl.textContent = 'VICTORY';
        this.descEl.textContent = `全數通關！最終分數 ${snap.score} · 最高紀錄 ${snap.highScore}`;
        this.primaryBtn.textContent = 'PLAY AGAIN';
        this.hintEl.textContent = '基礎版通關完成 — 現在可以開始你的爆改企劃了！';
        break;
    }
  }

  private mustGet(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`Missing required HUD element: #${id}`);
    }
    return el;
  }
}
