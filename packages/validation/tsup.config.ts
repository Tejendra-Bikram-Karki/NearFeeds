import { defineConfig } from 'tsup';

export default defineConfig({
  // One file per module (with "sideEffects": false in package.json), so a web page
  // only downloads the parts it imports instead of the whole package.
  entry: ['src/*.ts'],
  format: ['esm', 'cjs'],
  dts: { entry: 'src/index.ts' },
  clean: true,
  sourcemap: true,
});
