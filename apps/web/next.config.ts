import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// The monorepo keeps one .env at the root. Next.js only reads its own folder,
// so load the root file too. Variables already set (CI, hosting) always win.
const rootEnv = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Shared workspace packages ship TypeScript source.
  transpilePackages: ['@nearfeeds/ui'],
  typedRoutes: true,
};

export default nextConfig;
