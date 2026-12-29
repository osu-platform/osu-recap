import { defineConfig, loadEnv } from 'vite';
import { httpsOrigin } from './services/recap-images/origin.mjs';
import react from '@vitejs/plugin-react';
import { gateway } from './src/recap/platform/eventTransport.ts';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_RECAP_');
  const origin = env.VITE_RECAP_IMAGE_ORIGIN ? httpsOrigin(env.VITE_RECAP_IMAGE_ORIGIN) : '';
  const events = command === 'build' && mode === 'production' && env.VITE_RECAP_EVENTS_URL === gateway
    ? gateway : '';
  return {
    define: {
      __RECAP_IMAGE_ORIGIN__: JSON.stringify(origin),
      __RECAP_EVENTS_URL__: JSON.stringify(events),
    },
    base: '/osu-recap/',
    plugins: [
      react(),
      {
        name: 'recap-image-csp',
        apply: 'build',
        transformIndexHtml(html) {
          const extra = [origin, events].filter(value => value && value !== 'https://www.osu.ru');
          if (!extra.length) return html;
          const directive = 'connect-src https://www.osu.ru;';
          if (!html.includes(directive)) throw new Error('Missing recap connect-src');
          return html.replace(directive, 'connect-src https://www.osu.ru ' + extra.join(' ') + ';');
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
