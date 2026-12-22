import { ImageResponse } from 'next/og';
import { BADGE_SVG, FULL_BLEED_SVG } from '@/lib/brand-icon';

const SIZES = new Set(['180', '192', '512', 'maskable']);

/** PNG app icons for home screens (the manifest and Apple touch icon). */
export function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  return ctx.params.then(({ size }) => {
    if (!SIZES.has(size)) return new Response('Not found', { status: 404 });
    const maskable = size === 'maskable';
    const px = maskable ? 512 : Number(size);
    // Android (maskable) and Apple (180) cut the icon to their own shape, so it fills the square.
    const svg = maskable || size === '180' ? FULL_BLEED_SVG : BADGE_SVG;
    return new ImageResponse(
      // eslint-disable-next-line @next/next/no-img-element -- drawn into a PNG, not a page
      <img alt="" width={px} height={px} src={`data:image/svg+xml,${encodeURIComponent(svg)}`} />,
      {
        width: px,
        height: px,
        headers: { 'cache-control': 'public, max-age=604800, immutable' },
      },
    );
  });
}
