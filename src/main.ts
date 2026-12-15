import '@fontsource-variable/manrope';
import '@fontsource-variable/playfair-display';
import './styles/base.css';
import './styles/themes.css';
import './styles/layout.css';
import './styles/board.css';
import './styles/components.css';
import './styles/fx.css';
import './styles/customization.css';
import './styles/board3d.css';
import { registerSW } from 'virtual:pwa-register';
import { ChessApp } from './app';

const root = document.getElementById('app');

if (root) {
  const app = new ChessApp(root);
  (window as unknown as { __magicChess?: ChessApp }).__magicChess = app;
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}
