import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  // The generated client is bundled; the Prisma runtime stays a dependency.
  external: ['@prisma/client', '@prisma/adapter-pg', 'pg'],
});
