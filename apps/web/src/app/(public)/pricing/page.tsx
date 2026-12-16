import {
  APP_NAME,
  PRODUCT_KIND_HINTS,
  PRODUCT_KIND_LABELS,
  formatMinor,
  toMajor,
  type ProductKind,
} from '@nearfeeds/constants';
import { Badge, buttonVariants, cn } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { apiBase, jsonLdString, siteUrl } from '@/lib/seo';

interface Package {
  id: string;
  code: string;
  kind: ProductKind;
  name: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  quantity: number;
  durationDays: number | null;
  adViews: number | null;
  perks: string[];
  highlight: boolean;
}

interface Config {
  paymentsOpen: boolean;
  required: Record<string, boolean>;
  taxPercent: number;
  taxLabel: string;
  methods: { method: string; displayName: string }[];
}

export const metadata: Metadata = {
  title: 'Pricing for employers and businesses',
  description: `${APP_NAME} prices for job posts, Premium jobs that reach more nearby job seekers, business listings, Featured listings, verification and sponsored ads. Pay with eSewa, Khalti, card or bank transfer.`,
  alternates: { canonical: `${siteUrl()}/pricing` },
};

export const revalidate = 300;

async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(`${apiBase()}${path}`, {
    headers: { accept: 'application/json' },
    next: { revalidate: 300 },
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: T }).data;
}

const ORDER: ProductKind[] = [
  'job_post',
  'premium_job',
  'org_verification',
  'listing_post',
  'featured_listing',
  'sponsored_ad',
];

/** Public prices, straight from the packages admins manage. */
export default async function PricingPage() {
  const [packages, config] = await Promise.all([
    get<Package[]>('/billing/packages'),
    get<Config>('/billing/config'),
  ]);
  const groups = ORDER.map((kind) => ({
    kind,
    items: (packages ?? []).filter((p) => p.kind === kind),
  })).filter((g) => g.items.length);
  const free = !config?.paymentsOpen;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'OfferCatalog',
    name: `${APP_NAME} pricing`,
    url: `${siteUrl()}/pricing`,
    itemListElement: (packages ?? []).map((p) => ({
      '@type': 'Offer',
      name: p.name,
      description: p.description ?? PRODUCT_KIND_HINTS[p.kind],
      price: toMajor(p.priceMinor, p.currency),
      priceCurrency: p.currency,
      category: PRODUCT_KIND_LABELS[p.kind],
    })),
  };

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
        />
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-primary">Pricing</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Reach the people near you
          </h1>
          <p className="mt-3 text-muted-foreground">
            Post jobs and list your business where people search nearby. Premium jobs show first,
            reach job seekers twice as far away and are sent to matching candidates.
          </p>
          {free ? (
            <p className="mt-4 rounded-lg bg-success-soft p-3 text-sm text-success">
              {APP_NAME} is free while we grow: post jobs and listings at no cost. The prices below
              apply once paid plans start, and we will tell you before anything is charged.
            </p>
          ) : null}
        </div>

        {groups.length === 0 ? (
          <p className="mt-10 text-muted-foreground">Prices will appear here soon.</p>
        ) : null}

        {groups.map((g) => (
          <section key={g.kind} className="mt-12" aria-labelledby={`kind-${g.kind}`}>
            <h2 id={`kind-${g.kind}`} className="text-xl font-semibold">
              {PRODUCT_KIND_LABELS[g.kind]}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{PRODUCT_KIND_HINTS[g.kind]}</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {g.items.map((p) => (
                <div
                  key={p.id}
                  className={cn(
                    'flex flex-col rounded-xl border bg-surface p-6',
                    p.highlight ? 'border-primary ring-1 ring-primary/30' : 'border-border',
                  )}
                >
                  {p.highlight ? (
                    <Badge tone="info" className="self-start">
                      Best value
                    </Badge>
                  ) : null}
                  <h3 className="mt-2 font-semibold">{p.name}</h3>
                  <p className="mt-2 text-3xl font-semibold">
                    {p.priceMinor === 0 ? 'Free' : formatMinor(p.priceMinor, p.currency)}
                  </p>
                  {config?.taxPercent ? (
                    <p className="text-xs text-muted-foreground">
                      plus {config.taxPercent}% {config.taxLabel}
                    </p>
                  ) : null}
                  {p.description ? <p className="mt-3 text-sm">{p.description}</p> : null}
                  <ul className="mt-3 flex-1 space-y-1 text-sm">
                    {p.quantity > 1 ? <li>✓ {p.quantity} included</li> : null}
                    {p.durationDays ? <li>✓ {p.durationDays} days</li> : null}
                    {p.adViews ? <li>✓ {p.adViews.toLocaleString()} rewarded views</li> : null}
                    {p.perks.map((perk) => (
                      <li key={perk}>✓ {perk}</li>
                    ))}
                  </ul>
                  <Link
                    href={'/employer' as Route}
                    className={cn(
                      buttonVariants({ variant: p.highlight ? 'primary' : 'outline' }),
                      'mt-5',
                    )}
                  >
                    {free ? 'Start free' : 'Get started'}
                  </Link>
                </div>
              ))}
            </div>
          </section>
        ))}

        <section className="mt-14 rounded-xl bg-muted p-6 text-sm">
          <h2 className="font-semibold">How paying works</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              Pay with{' '}
              {config?.methods.length
                ? config.methods.map((m) => m.displayName).join(', ')
                : 'eSewa, Khalti, card or bank transfer'}
              . Every payment is confirmed with the provider before anything is activated.
            </li>
            <li>
              Keep money in your NearFeeds wallet to pay instantly, and get receipts for every
              order.
            </li>
            <li>Bank transfers are checked by our team, usually within a working day.</li>
            <li>
              Read our{' '}
              <Link href={'/p/refunds' as Route} className="underline">
                refund policy
              </Link>{' '}
              and{' '}
              <Link href={'/p/terms' as Route} className="underline">
                terms
              </Link>
              .
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
