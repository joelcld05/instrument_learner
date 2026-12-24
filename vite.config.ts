import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import basicSsl from '@vitejs/plugin-basic-ssl';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { APP_NAME } from './src/config.ts';

/** Hace la app instalable y utilizable sin conexión: genera el manifiesto y el service worker. */
function offline(): Plugin {
  const manifest = JSON.stringify({
    name: APP_NAME,
    short_name: APP_NAME,
    lang: 'es',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#fbfaf7',
    theme_color: '#fbfaf7',
    icons: [192, 512].map((size) => ({
      src: `icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose: 'any maskable',
    })),
  });
  return {
    name: 'offline',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
    ],
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest });
        const icons = readdirSync('public');
        const hash = createHash('sha256').update(manifest);
        for (const name of icons) hash.update(readFileSync(`public/${name}`));
        for (const file of Object.values(bundle)) {
          hash.update(file.fileName).update(file.type === 'chunk' ? file.code : file.source);
        }
        const built = Object.keys(bundle).filter((name) => name !== 'index.html');
        const files = ['./', ...new Set([...built, 'manifest.webmanifest', ...icons])];
        const source = readFileSync('src/sw.js', 'utf8')
          .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
          .replace("['__FILES__']", JSON.stringify(files));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}

// `npm run dev:https` sirve con certificado autofirmado: el micrófono exige HTTPS fuera de localhost.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [offline(), ...(mode === 'https' ? [basicSsl()] : [])],
  build: { chunkSizeWarningLimit: 2000 },
}));
