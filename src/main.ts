import './styles/main.css';
import { Game } from './core/Game';
import { Poki } from './platform/Poki';

async function boot() {
  const loading = document.getElementById('loading')!;
  try {
    await Poki.init();
    const game = new Game(document.getElementById('game') as HTMLCanvasElement, document.getElementById('ui')!);
    game.start();
    loading.remove();
    Poki.loadingFinished();
    // test hook, stripped from the Poki build
    if (import.meta.env.MODE !== 'poki' && new URLSearchParams(location.search).has('test')) (window as any).__game = game;
  } catch (e) {
    console.error(e);
    loading.innerHTML = '<h1>Could not start the game</h1><p>This browser needs WebGL 2. Try updating it or enabling hardware acceleration.</p>';
  }
}
void boot();
