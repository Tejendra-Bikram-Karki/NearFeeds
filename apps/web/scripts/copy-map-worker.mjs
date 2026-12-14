// Copies MapLibre's web worker into public/ so the browser can load it from our own origin.
// MapLibre finds its worker next to its own module file, which bundlers (Turbopack, webpack)
// move, so the map calls setWorkerUrl('/vendor/maplibre-gl-worker.mjs') instead.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const source = join(
  dirname(require.resolve('maplibre-gl/package.json')),
  'dist',
  'maplibre-gl-worker.mjs',
);
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'vendor');
mkdirSync(target, { recursive: true });
copyFileSync(source, join(target, 'maplibre-gl-worker.mjs'));
