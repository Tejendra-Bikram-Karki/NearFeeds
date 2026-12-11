import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

// Prisma 7 does not load .env files itself. The repository keeps one .env at the root.
config({ path: ['../.env', '.env'], quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx seeds/seed.ts',
  },
  datasource: {
    // `prisma generate` runs without a database, so an empty URL is allowed here.
    url: process.env['DATABASE_URL'] ?? '',
  },
});
