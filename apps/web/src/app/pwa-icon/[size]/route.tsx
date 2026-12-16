import { ImageResponse } from 'next/og';

const SIZES = new Set(['180', '192', '512', 'maskable']);

/** PNG app icons for home screens (the manifest and Apple touch icon). */
export function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  return ctx.params.then(({ size }) => {
    if (!SIZES.has(size)) return new Response('Not found', { status: 404 });
    const maskable = size === 'maskable';
    const px = maskable ? 512 : Number(size);
    // Maskable icons are cropped to a circle or squircle, so the pin sits in the safe middle.
    const pin = Math.round(px * (maskable ? 0.42 : 0.56));
    return new ImageResponse(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #7c4dff 0%, #5419e0 100%)',
          borderRadius: maskable || size === '180' ? 0 : Math.round(px * 0.22),
        }}
      >
        <svg width={pin} height={pin} viewBox="0 0 34 40" fill="none">
          <path
            d="M17 1C8.2 1 1 7.9 1 16.4 1 27.9 17 39 17 39s16-11.1 16-22.6C33 7.9 25.8 1 17 1Z"
            fill="#fff"
          />
          <circle cx="17" cy="16" r="6" fill="#6629fa" />
        </svg>
      </div>,
      {
        width: px,
        height: px,
        headers: { 'cache-control': 'public, max-age=604800, immutable' },
      },
    );
  });
}
