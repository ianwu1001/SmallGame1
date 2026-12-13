import { GAME_CONFIG } from '../config/gameConfig';

export interface InputCallbacks {
  onLaunch: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
}

/**
 * 統一管理鍵盤與滑鼠輸入，並將滑鼠螢幕座標轉換為固定邏輯座標 (840x600)。
 */
export class InputManager {
  public moveAxis = 0; // -1 (左) ~ +1 (右)
  public pointerX: number | null = null;
  public usingPointer = false;

  private keys = new Set<string>();
  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keys.add('left');
      this.usingPointer = false;
      this.recomputeAxis();
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keys.add('right');
      this.usingPointer = false;
      this.recomputeAxis();
    } else if (e.code === 'Space') {
      e.preventDefault();
      this.callbacks.onLaunch();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      this.callbacks.onTogglePause();
    } else if (e.code === 'KeyR') {
      this.callbacks.onRestart();
    } else if (e.code === 'KeyM') {
      this.callbacks.onToggleMute();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keys.delete('left');
      this.recomputeAxis();
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keys.delete('right');
      this.recomputeAxis();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normalized = (e.clientX - rect.left) / rect.width;
    this.pointerX = normalized * GAME_CONFIG.world.width;
    this.usingPointer = true;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.handlePointerMove(e);
    this.callbacks.onLaunch();
  };

  private recomputeAxis(): void {
    const left = this.keys.has('left') ? -1 : 0;
    const right = this.keys.has('right') ? 1 : 0;
    this.moveAxis = left + right;
  }
}
