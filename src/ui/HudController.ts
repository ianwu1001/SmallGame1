import { DIRECTOR_CONFIG, type ArenaModifierId } from '../config/directorConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import type { HudSnapshot, UnlockRollAward } from '../core/types';
import { Paddle } from '../entities/Paddle';

export interface HudActions {
  onPrimary: () => void;
  onSecondary: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
}

/**
 * DOM HUD、雙軌輪盤抽取動畫、暫停關卡構成面板與原地重試覆蓋層控制器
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
  private buffBounceEl: HTMLElement;
  private buffWideEl: HTMLElement;
  private buffGhostEl: HTMLElement;
  private buffAssassinEl: HTMLElement;
  private buffSilenceEl: HTMLElement;
  private stageModifiersEl: HTMLElement;
  private soundBtn: HTMLButtonElement;
  private pauseBtn: HTMLButtonElement;

  private overlayEl: HTMLElement;
  private kickerEl: HTMLElement;
  private titleEl: HTMLElement;
  private descEl: HTMLElement;
  private panelEl: HTMLElement;
  private primaryBtn: HTMLButtonElement;
  private secondaryBtn: HTMLButtonElement;
  private hintEl: HTMLElement;

  private rollTimerId: number | null = null;
  private lastUnlockStage = -1;

  constructor(actions: HudActions) {
    this.stageEl = this.mustGet('hud-stage');
    this.scoreEl = this.mustGet('hud-score');
    this.comboEl = this.mustGet('hud-combo');
    this.speedEl = this.mustGet('hud-speed');
    this.livesEl = this.mustGet('hud-lives');
    this.buffPierceEl = this.mustGet('buff-pierce');
    this.buffSpreadEl = this.mustGet('buff-spread');
    this.buffBurstEl = this.mustGet('buff-burst');
    this.buffBounceEl = this.mustGet('buff-bounce');
    this.buffWideEl = this.mustGet('buff-wide');
    this.buffGhostEl = this.mustGet('buff-ghost');
    this.buffAssassinEl = this.mustGet('buff-assassin');
    this.buffSilenceEl = this.mustGet('buff-silence');
    this.stageModifiersEl = this.mustGet('stage-modifiers');
    this.soundBtn = this.mustGet('btn-sound') as HTMLButtonElement;
    this.pauseBtn = this.mustGet('btn-pause') as HTMLButtonElement;

    this.overlayEl = this.mustGet('overlay');
    this.kickerEl = this.mustGet('overlay-kicker');
    this.titleEl = this.mustGet('overlay-title');
    this.descEl = this.mustGet('overlay-desc');
    this.panelEl = this.mustGet('overlay-panel');
    this.primaryBtn = this.mustGet('overlay-primary-btn') as HTMLButtonElement;
    this.secondaryBtn = this.mustGet('overlay-secondary-btn') as HTMLButtonElement;
    this.hintEl = this.mustGet('overlay-hint');

    this.primaryBtn.addEventListener('click', actions.onPrimary);
    this.secondaryBtn.addEventListener('click', actions.onSecondary);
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

    this.buffSpreadEl.textContent =
      snap.buffs.spreadCount >= GAME_CONFIG.ball.maxSpreadCount
        ? `SPREAD ×${snap.buffs.spreadCount} MAX`
        : `SPREAD ×${snap.buffs.spreadCount}`;
    this.buffSpreadEl.classList.toggle('buff-spread-active', snap.buffs.spreadCount > 1);

    this.buffBurstEl.textContent =
      snap.buffs.burstCount >= GAME_CONFIG.ball.maxBurstCount
        ? `BURST ×${snap.buffs.burstCount} MAX`
        : `BURST ×${snap.buffs.burstCount}`;
    this.buffBurstEl.classList.toggle('buff-burst-active', snap.buffs.burstCount > 1);

    this.buffBounceEl.textContent = `BOUNCE ${snap.buffs.maxBounces}`;
    this.buffBounceEl.classList.toggle('buff-bounce-active', snap.buffs.maxBounces > 10);

    const isWideUpgraded = snap.buffs.paddleWidth > GAME_CONFIG.paddle.width;
    this.buffWideEl.classList.toggle('hidden', !isWideUpgraded);
    if (isWideUpgraded) {
      const pct = Math.round(
        (snap.buffs.paddleWidth / (GAME_CONFIG.world.width - GAME_CONFIG.world.wallPadding * 2)) *
          100
      );
      this.buffWideEl.textContent =
        snap.buffs.paddleWidth >= Paddle.getMaxWidth() ? 'WIDE 30% MAX' : `WIDE ${pct}%`;
      this.buffWideEl.classList.add('buff-wide-active');
    }

    this.buffGhostEl.classList.toggle('hidden', snap.buffs.ghostLevel <= 0);
    if (snap.buffs.ghostLevel > 0) {
      this.buffGhostEl.textContent = snap.ghostActive
        ? `GHOST Lv.${snap.buffs.ghostLevel} ON`
        : `GHOST Lv.${snap.buffs.ghostLevel}`;
      this.buffGhostEl.classList.toggle('buff-ghost-active', true);
      this.buffGhostEl.classList.toggle('buff-ghost-on', snap.ghostActive);
    }

    this.buffAssassinEl.classList.toggle('hidden', snap.buffs.assassinateLevel <= 0);
    if (snap.buffs.assassinateLevel > 0) {
      this.buffAssassinEl.textContent = `暗殺 Lv.${snap.buffs.assassinateLevel}`;
      this.buffAssassinEl.classList.add('buff-assassin-active');
    }

    this.buffSilenceEl.classList.toggle('hidden', snap.buffs.silenceLevel <= 0);
    if (snap.buffs.silenceLevel > 0) {
      this.buffSilenceEl.textContent = `沉默 Lv.${snap.buffs.silenceLevel}`;
      this.buffSilenceEl.classList.add('buff-silence-active');
    }

    this.renderStageMeta(snap);

    this.soundBtn.textContent = snap.muted ? 'MUTED' : 'SOUND ON';
    this.pauseBtn.textContent = snap.state === 'PAUSED' ? 'RESUME' : 'PAUSE';
    this.pauseBtn.disabled = snap.state !== 'PLAYING' && snap.state !== 'PAUSED';

    this.renderLives(snap.lives);
    this.renderOverlay(snap);
  }

  private renderStageMeta(snap: HudSnapshot): void {
    this.stageModifiersEl.innerHTML = '';

    const challenge = document.createElement('span');
    challenge.className = 'threat-badge';
    challenge.textContent = `挑戰等級 ${snap.challengeLevel}`;
    this.stageModifiersEl.appendChild(challenge);

    const activeMods = (Object.keys(snap.modifierLevels) as ArenaModifierId[]).filter(
      (id) => (snap.modifierLevels[id] ?? 0) > 0
    );
    for (const modId of activeMods) {
      const lv = snap.modifierLevels[modId] ?? 1;
      const badge = document.createElement('span');
      badge.className = modId === 'moving_shield' ? 'mod-badge neutral' : 'mod-badge';
      badge.textContent =
        modId === 'moving_shield'
          ? DIRECTOR_CONFIG.modifiers[modId].nameZh
          : `${DIRECTOR_CONFIG.modifiers[modId].nameZh} Lv.${lv}`;
      this.stageModifiersEl.appendChild(badge);
    }
  }

  private renderLives(lives: number): void {
    this.livesEl.innerHTML = '';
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
    if (snap.state !== 'UNLOCK_ROLL') {
      this.stopRollAnimation();
      this.lastUnlockStage = -1;
    }

    if (snap.state === 'PLAYING') {
      this.overlayEl.classList.add('hidden');
      return;
    }

    this.overlayEl.classList.remove('hidden');
    this.secondaryBtn.classList.add('hidden');
    this.panelEl.classList.add('hidden');
    this.panelEl.innerHTML = '';
    this.primaryBtn.disabled = false;

    const stageStr = String(snap.stageNumber).padStart(2, '0');

    switch (snap.state) {
      case 'TITLE':
        this.kickerEl.textContent = 'ENDLESS PROCEDURAL ARCADE · v0.2';
        this.titleEl.textContent = 'MONO BREAK';
        this.descEl.textContent =
          '挑戰等級指數攀升！每 3 關永久抽取「場地機關＋惡劣磚塊」，死亡後可用進關全盛狀態重試當前關卡。';
        this.primaryBtn.textContent = 'START RUN';
        this.hintEl.textContent =
          snap.highScore > 0
            ? `BEST ${snap.highScore} · SPACE 開始 · P 暫停檢視關卡構成`
            : 'SPACE 開始 · P 暫停檢視關卡構成 · M 靜音';
        break;

      case 'UNLOCK_ROLL':
        this.kickerEl.textContent = `STAGE ${stageStr} · 挑戰等級 ${snap.challengeLevel}`;
        this.titleEl.textContent =
          snap.stageNumber === 3 ? '首次危機解鎖' : '環境嚴峻升級抽取';
        this.descEl.textContent =
          snap.stageNumber === 3
            ? '第 3 關固定解鎖「倒數下壓」與「不可破壞磚」，永久繼承整場戰役！'
            : '每 3 關永久抽取 1 層場地機關 ＋ 1 層惡劣磚塊，環境變得更加嚴峻！';
        this.primaryBtn.textContent = `進入第 ${stageStr} 關`;
        this.hintEl.textContent = '按 SPACE 或點擊按鈕開始挑戰';
        if (snap.pendingUnlock) {
          this.panelEl.classList.remove('hidden');
          this.renderUnlockRoulette(snap.pendingUnlock);
        }
        break;

      case 'PAUSED':
        this.kickerEl.textContent = `STAGE ${stageStr} · ${snap.stageName} · 挑戰等級 ${snap.challengeLevel}`;
        this.titleEl.textContent = '關卡構成情報';
        this.descEl.textContent = `最高磚血 ${snap.stageMaxBrickHp} HP · 進關全盛生命 ×${snap.entryLivesSnapshot}`;
        this.panelEl.classList.remove('hidden');
        this.renderPauseInspector(snap);
        this.primaryBtn.textContent = '繼續遊戲';
        this.secondaryBtn.textContent = '重開新局';
        this.secondaryBtn.classList.remove('hidden');
        this.hintEl.textContent = '按 P / ESC 繼續 · R 重試本關';
        break;

      case 'STAGE_CLEAR':
        this.kickerEl.textContent = `STAGE ${stageStr} CLEARED · 挑戰等級 ${snap.challengeLevel}`;
        this.titleEl.textContent = 'CLEAN SWEEP';
        this.descEl.textContent =
          (snap.stageNumber + 1) % DIRECTOR_CONFIG.unlockEveryNStages === 0
            ? `分數 ${snap.score} — 下一關將觸發「雙軌危機抽取」並乘算挑戰等級！`
            : `分數 ${snap.score} — 準備進入第 ${String(snap.stageNumber + 1).padStart(2, '0')} 關（挑戰等級 ×1.5~2.0）！`;
        this.primaryBtn.textContent = `前往第 ${String(snap.stageNumber + 1).padStart(2, '0')} 關`;
        this.hintEl.textContent = '按 SPACE 或點擊按鈕前往下一關';
        break;

      case 'GAME_OVER':
        this.kickerEl.textContent = `STAGE ${stageStr} · 挑戰等級 ${snap.challengeLevel}`;
        this.titleEl.textContent = 'CHALLENGE FAILED';
        this.descEl.textContent = `分數 ${snap.score} · 最高紀錄 ${snap.highScore} — 可保留本關原抽取參數並回復進關全盛狀態（生命 ×${snap.entryLivesSnapshot}）再戰！`;
        this.primaryBtn.textContent = `重試第 ${stageStr} 關`;
        this.secondaryBtn.textContent = '從第 1 關重開';
        this.secondaryBtn.classList.remove('hidden');
        this.hintEl.textContent = 'SPACE 重試本關 · 點右側按鈕全新開局';
        break;

      case 'VICTORY':
        this.kickerEl.textContent = 'RUN COMPLETE';
        this.titleEl.textContent = 'VICTORY';
        this.descEl.textContent = `最終分數 ${snap.score} · 最高紀錄 ${snap.highScore}`;
        this.primaryBtn.textContent = 'NEW RUN';
        this.hintEl.textContent = '按 SPACE 展開新戰役';
        break;
    }
  }

  private renderPauseInspector(snap: HudSnapshot): void {
    const modEntries = (Object.keys(snap.modifierLevels) as ArenaModifierId[]).filter(
      (id) => (snap.modifierLevels[id] ?? 0) > 0
    );

    const modHtml =
      modEntries.length > 0
        ? modEntries
            .map((id) => {
              const lv = snap.modifierLevels[id] ?? 1;
              const def = DIRECTOR_CONFIG.modifiers[id];
              const cost = DIRECTOR_CONFIG.getModifierCost(id, lv);
              return `<span class="inspect-chip mod">${def.nameZh} Lv.${lv} <small>(難度 ${cost})</small></span>`;
            })
            .join('')
        : '<span class="inspect-empty">尚無場地機關（第 3 關解鎖）</span>';

    const brickHtml = snap.brickComposition
      .map((item) => {
        const lvTag = item.level ? ` Lv.${item.level}` : '';
        return `<span class="inspect-chip brick">${item.labelZh}${lvTag} <b>${item.alive}/${item.total}</b></span>`;
      })
      .join('');

    this.panelEl.innerHTML = `
      <div class="inspect-section">
        <div class="inspect-label">已繼承場地機關</div>
        <div class="inspect-grid">${modHtml}</div>
      </div>
      <div class="inspect-section">
        <div class="inspect-label">本關磚塊構成（剩餘 / 總數）</div>
        <div class="inspect-grid">${brickHtml}</div>
      </div>
    `;
  }

  private renderUnlockRoulette(award: UnlockRollAward): void {
    const modPool = Object.values(DIRECTOR_CONFIG.modifiers);
    const hazPool = Object.values(DIRECTOR_CONFIG.hazards);

    const modDef = award.modifierUnlock ? DIRECTOR_CONFIG.modifiers[award.modifierUnlock.id] : null;
    const hazDef = award.hazardUnlock ? DIRECTOR_CONFIG.hazards[award.hazardUnlock.id] : null;

    this.panelEl.innerHTML = `
      <div class="roulette-grid">
        <div class="roulette-slot" id="slot-mod">
          <div class="slot-type">場地機關抽取</div>
          <div class="slot-name" id="slot-mod-name">${modDef ? '...' : '全部滿層'}</div>
          <div class="slot-lv" id="slot-mod-lv"></div>
          <div class="slot-desc" id="slot-mod-desc"></div>
        </div>
        <div class="roulette-slot" id="slot-haz">
          <div class="slot-type">惡劣磚塊抽取</div>
          <div class="slot-name" id="slot-haz-name">${hazDef ? '...' : '全部滿層'}</div>
          <div class="slot-lv" id="slot-haz-lv"></div>
          <div class="slot-desc" id="slot-haz-desc"></div>
        </div>
      </div>
    `;

    // 避免同一個關卡重複重播輪盤
    const alreadyRevealed = this.lastUnlockStage === award.stageNumber;
    const revealFinal = () => {
      const modSlot = document.getElementById('slot-mod');
      const hazSlot = document.getElementById('slot-haz');
      const modNameEl = document.getElementById('slot-mod-name');
      const modLvEl = document.getElementById('slot-mod-lv');
      const modDescEl = document.getElementById('slot-mod-desc');
      const hazNameEl = document.getElementById('slot-haz-name');
      const hazLvEl = document.getElementById('slot-haz-lv');
      const hazDescEl = document.getElementById('slot-haz-desc');

      if (modDef && award.modifierUnlock && modNameEl && modLvEl && modDescEl) {
        modNameEl.textContent = modDef.nameZh;
        modLvEl.textContent =
          award.modifierUnlock.prevLevel === 0
            ? `NEW · Lv.${award.modifierUnlock.newLevel}`
            : `Lv.${award.modifierUnlock.prevLevel} → Lv.${award.modifierUnlock.newLevel}`;
        modDescEl.textContent = modDef.description(award.modifierUnlock.newLevel);
        modSlot?.classList.add('locked');
      }

      if (hazDef && award.hazardUnlock && hazNameEl && hazLvEl && hazDescEl) {
        hazNameEl.textContent = hazDef.nameZh;
        hazLvEl.textContent =
          award.hazardUnlock.prevLevel === 0
            ? `NEW · Lv.${award.hazardUnlock.newLevel}`
            : `Lv.${award.hazardUnlock.prevLevel} → Lv.${award.hazardUnlock.newLevel}`;
        hazDescEl.textContent = hazDef.description(award.hazardUnlock.newLevel);
        hazSlot?.classList.add('locked');
      }

      this.primaryBtn.disabled = false;
    };

    if (alreadyRevealed) {
      revealFinal();
      return;
    }

    this.lastUnlockStage = award.stageNumber;
    this.primaryBtn.disabled = true;

    let step = 0;
    const totalSteps = 14;
    const tick = () => {
      step += 1;
      const modNameEl = document.getElementById('slot-mod-name');
      const hazNameEl = document.getElementById('slot-haz-name');

      if (step < totalSteps) {
        if (modDef && modNameEl) {
          modNameEl.textContent = modPool[step % modPool.length].nameZh;
        }
        if (hazDef && hazNameEl) {
          hazNameEl.textContent = hazPool[(step + 2) % hazPool.length].nameZh;
        }
        const delay = 45 + step * 10; // 由快漸慢停格
        this.rollTimerId = window.setTimeout(tick, delay);
      } else {
        this.rollTimerId = null;
        revealFinal();
      }
    };

    this.rollTimerId = window.setTimeout(tick, 40);
  }

  private stopRollAnimation(): void {
    if (this.rollTimerId !== null) {
      clearTimeout(this.rollTimerId);
      this.rollTimerId = null;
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
