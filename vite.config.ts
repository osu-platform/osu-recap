import { defineConfig, loadEnv } from 'vite';
import { httpsOrigin } from './services/recap-images/origin.mjs';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const raw = loadEnv(mode, process.cwd(), 'VITE_RECAP_IMAGE_ORIGIN').VITE_RECAP_IMAGE_ORIGIN;
  const origin = raw ? httpsOrigin(raw) : '';
  return {
    define: { __RECAP_IMAGE_ORIGIN__: JSON.stringify(origin) },
    base: '/osu-recap/',
    plugins: [
      react(),
      {
        name: 'recap-image-csp',
        apply: 'build',
        transformIndexHtml(html) {
          if (!origin || origin === 'https://www.osu.ru') return html;
          const directive = 'connect-src https://www.osu.ru;';
          if (!html.includes(directive)) throw new Error('Missing recap connect-src');
          return html.replace(directive, 'connect-src https://www.osu.ru ' + origin + ';');
        },
      },
      {
        name: 'local-refresh',
        apply: 'serve',
        transformIndexHtml(html) {
          // The development server injects the React refresh preamble and a WebSocket.
          return html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, '');
        },
      },
    ],
    publicDir: false,
    build: {
      target: 'es2022',
      rollupOptions: { output: { manualChunks: { parser: ['cheerio'] } } },
    },
  };
});
