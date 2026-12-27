import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [{
    name: 'poki-sdk',
    transformIndexHtml: (html: string) => mode === 'poki'
      ? html.replace('</head>', '  <script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>\n  </head>')
      : html,
  }],
}));
