/** The hero picture: a radar sweeping around "you" with nearby openings as pins. */
export function Radar({ pins }: { pins: { title: string; area: string | null }[] }) {
  const spots = [
    { top: '18%', left: '62%' },
    { top: '58%', left: '76%' },
    { top: '70%', left: '24%' },
    { top: '30%', left: '14%' },
  ];
  const shown = pins.slice(0, 3);
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-md">
      <div className="absolute inset-0 rounded-full border border-primary/15 bg-gradient-to-br from-primary-soft/80 to-surface" />
      <div className="absolute inset-[16%] rounded-full border border-primary/15" />
      <div className="absolute inset-[32%] rounded-full border border-primary/20" />
      <div className="animate-nf-sweep absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,transparent_300deg,color-mix(in_oklab,var(--color-primary)_30%,transparent)_360deg)]" />
      <div className="animate-nf-ping absolute inset-[30%] rounded-full bg-primary/20" />
      <div className="absolute top-1/2 left-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-lg shadow-primary/40 ring-4 ring-surface">
        You
      </div>
      {spots.map((s, i) => (
        <span
          key={i}
          style={s}
          className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-4 ring-accent/25"
        />
      ))}
      {shown.map((p, i) => (
        <div
          key={`${p.title}-${i}`}
          style={{
            ...[
              { top: '6%', right: '-2%' },
              { bottom: '18%', right: '-6%' },
              { bottom: '4%', left: '-4%' },
            ][i],
            animationDelay: `${i * 0.8}s`,
          }}
          className="animate-nf-float absolute max-w-[13rem] rounded-xl border border-border bg-surface/95 px-3 py-2 shadow-lg backdrop-blur"
        >
          <p className="truncate text-sm font-semibold">{p.title}</p>
          <p className="truncate text-xs text-muted-foreground">{p.area ?? 'Nearby'}</p>
        </div>
      ))}
    </div>
  );
}
