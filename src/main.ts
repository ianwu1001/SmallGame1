import './styles/main.css';
import { GameEngine } from './core/GameEngine';
import { HudController } from './ui/HudController';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Missing #game-canvas element');
}

let engine: GameEngine;

const hud = new HudController({
  onPrimary: () => engine.handlePrimaryAction(),
  onSecondary: () => engine.startNewGame(),
  onTogglePause: () => engine.togglePause(),
  onToggleMute: () => engine.toggleMute(),
});

engine = new GameEngine(canvas, (snapshot) => {
  hud.update(snapshot);
});
