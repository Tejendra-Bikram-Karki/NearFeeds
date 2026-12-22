import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.int.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // The files share one database, and several switch the same sectors on and
    // off around their tests. Run in parallel, one file closing a sector made
    // another fail at random ("This sector is not open for listings").
    fileParallelism: false,
  },
});
