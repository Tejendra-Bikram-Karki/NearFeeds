import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };

/** The share card shown when a NearFeeds link is posted on social media or in chat. */
export function ogCard({
  eyebrow,
  title,
  lines,
}: {
  eyebrow: string;
  title: string;
  lines: string[];
}): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        color: '#fff',
        background: 'linear-gradient(135deg, #7c4dff 0%, #5419e0 60%, #2a0b7a 100%)',
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 34, fontWeight: 700 }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 14,
            background: '#fff',
            color: '#6629fa',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 30,
          }}
        >
          N
        </div>
        NearFeeds
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ fontSize: 28, opacity: 0.8, textTransform: 'uppercase', letterSpacing: 2 }}>
          {eyebrow}
        </div>
        <div style={{ fontSize: title.length > 40 ? 60 : 76, fontWeight: 800, lineHeight: 1.05 }}>
          {title}
        </div>
        {lines.map((l) => (
          <div key={l} style={{ fontSize: 32, opacity: 0.9 }}>
            {l}
          </div>
        ))}
      </div>
      <div style={{ fontSize: 26, opacity: 0.75 }}>Opportunities around you · Worldwide</div>
    </div>,
    OG_SIZE,
  );
}
