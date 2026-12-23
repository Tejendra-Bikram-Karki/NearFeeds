import Link from 'next/link';

/** The NearFeeds wordmark with its location-pin mark. */
export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2 text-lg font-bold tracking-tight">
      <span
        aria-hidden
        className="relative flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-[#9b6bff] shadow-md shadow-primary/30 transition group-hover:rotate-6"
      >
        <svg viewBox="0 0 24 24" className="size-4 text-white" fill="none">
          <path
            d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="10" r="2.2" fill="currentColor" />
        </svg>
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-accent" />
      </span>
      <span>
        Near<span className="nf-brand-text">Feeds</span>
      </span>
    </Link>
  );
}
