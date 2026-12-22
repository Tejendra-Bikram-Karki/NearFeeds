import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// The monorepo keeps one .env at the root. Next.js only reads its own folder,
// so load the root file too. Variables already set (CI, hosting) always win.
const rootEnv = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const isProd = process.env['NODE_ENV'] === 'production';

/**
 * Content Security Policy. Scripts and styles come from this site only (inline
 * is allowed for Next's bootstrap and JSON-LD); images, video and map tiles may
 * come from any https host, because the files domain and the tile server are set
 * per deployment. Nothing may frame the site, and plugins are off.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https:${isProd ? '' : ' http:'}`,
  `media-src 'self' blob: https:${isProd ? '' : ' http:'}`,
  `connect-src 'self' https:${isProd ? '' : ' http: ws:'}`,
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  // eSewa and connectIPS take the payer with a signed form post.
  "form-action 'self' https://*.esewa.com.np https://esewa.com.np https://*.connectips.com",
  "object-src 'none'",
  ...(isProd ? ['upgrade-insecure-requests'] : []),
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The production image (see the Dockerfile) runs a self-contained server, traced
  // from the whole monorepo so workspace packages are included. `next start` keeps
  // working everywhere else.
  ...(process.env['NEXT_OUTPUT_STANDALONE'] === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: resolve(process.cwd(), '../..') }
    : {}),
  poweredByHeader: false,
  // In the production image Caddy compresses every answer, faster than Node does.
  compress: process.env['NEXT_OUTPUT_STANDALONE'] !== '1',
  // Smaller production bundles: debug logging is dropped, errors and warnings stay.
  compiler: isProd ? { removeConsole: { exclude: ['error', 'warn'] } } : {},
  // Pages cached with `revalidate` (the sitemap, llms.txt) stay in memory up to
  // this size and go to disk beyond it. Next's default of 50 MB is a lot on a 1 GB server.
  cacheMaxMemorySize: 16 * 1024 * 1024,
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
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
          ...(isProd
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
            : []),
          // A test copy (SEARCH_INDEXING=off) is never indexed.
          ...(process.env['SEARCH_INDEXING'] === 'off'
            ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
            : []),
        ],
      },
      {
        // The service worker must never be served stale, or fixes would not reach phones.
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
      {
        // The map worker (half a megabyte) is loaded with ?v=<MapLibre version>, so
        // phones keep it for a year and download it again only after an upgrade.
        source: '/vendor/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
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
