import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vitest/config';

// `npm run dev:https` sirve con certificado autofirmado: el micrófono exige HTTPS fuera de localhost.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'https' ? [basicSsl()] : [],
  build: { chunkSizeWarningLimit: 2000 },
}));
