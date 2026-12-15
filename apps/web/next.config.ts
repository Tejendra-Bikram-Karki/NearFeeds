import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// The monorepo keeps one .env at the root. Next.js only reads its own folder,
// so load the root file too. Variables already set (CI, hosting) always win.
const rootEnv = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The production image (see the Dockerfile) runs a self-contained server, traced
  // from the whole monorepo so workspace packages are included. `next start` keeps
  // working everywhere else.
  ...(process.env['NEXT_OUTPUT_STANDALONE'] === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: resolve(process.cwd(), '../..') }
    : {}),
  poweredByHeader: false,
  // Shared workspace packages ship TypeScript source.
  transpilePackages: ['@nearfeeds/ui'],
  typedRoutes: true,
  experimental: {
    // Some API calls wait on outside services (an OpenStreetMap import can take
    // up to a minute), so the dev and self-hosted proxy waits longer than 30 s.
    proxyTimeout: 120_000,
  },
  // The browser talks to the API on the same origin, so session cookies are
  // first-party and CORS is not involved.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
          ...(process.env['NODE_ENV'] === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
            : []),
        ],
      },
    ];
  },
  async rewrites() {
    const api = (process.env['API_INTERNAL_URL'] ?? 'http://localhost:4000/api/v1').replace(
      /\/$/,
      '',
    );
    return [{ source: '/api/v1/:path*', destination: `${api}/:path*` }];
  },
};

export default nextConfig;
