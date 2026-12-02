import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';

const prepareDeps = {
  name: 'hamzah-prepare-deps',
  configEnvironment(name) {
    if (name !== 'client') {
      return { optimizeDeps: { include: ['xlsx'] } };
    }
  },
};

export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  vite: {
    plugins: [tailwindcss(), prepareDeps],
    build: { minify: false },
  },
});
