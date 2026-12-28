import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/osu-recap/',
  plugins: [
    react(),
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
});
