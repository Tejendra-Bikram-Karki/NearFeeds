import { serverData } from '@/lib/server-api';
import {
  APP_NAME,
  PRODUCT_KIND_HINTS,
  PRODUCT_KIND_LABELS,
  toMajor,
  type ProductKind,
} from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { CurrencyPicker, LocalPrice } from '@/lib/currency';
import { jsonLdString, siteUrl } from '@/lib/seo';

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
  description: `${APP_NAME} prices for job posts, Premium jobs that reach more nearby job seekers, business listings, Featured listings, verification and sponsored ads. Pay with eSewa, Khalti, connectIPS, card, PayPal or bank transfer, in your own currency.`,
  alternates: { canonical: `${siteUrl()}/pricing` },
};

export const revalidate = 300;

async function get<T>(path: string): Promise<T | null> {
  return serverData<T>(path, { revalidate: 300 });
}

const ORDER: ProductKind[] = [
  'job_post',
  'premium_job',
  'org_verification',
  'listing_post',
  'featured_listing',
  'sponsored_ad',
  'event_hosting',
];

const KIND_ICON: Record<ProductKind, string> = {
  job_post: '💼',
  premium_job: '🚀',
  org_verification: '✅',
  listing_post: '🏪',
  featured_listing: '⭐',
  sponsored_ad: '📣',
  event_hosting: '📅',
  wallet_topup: '👛',
};

function Perk({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span
        aria-hidden
        className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-primary/15 text-[10px] font-bold text-primary"
      >
        ✓
      </span>
      <span>{children}</span>
    </li>
  );
}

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
  // Prices stay private until an admin turns charging and payments on.
  if (!config?.paymentsOpen) notFound();
  const free = false;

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
      <main className="mx-auto max-w-6xl space-y-14 px-4 py-8 sm:px-6">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
        />
        <section className="nf-hero relative overflow-hidden rounded-3xl px-6 py-12 text-center shadow-xl shadow-primary/10 sm:px-10 sm:py-16">
          <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
          <div className="relative mx-auto max-w-3xl animate-nf-fade-up">
            <p className="text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
              Pricing
            </p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              Reach the people <span className="nf-gradient-text">near you</span>
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base text-white/75 sm:text-lg">
              Post jobs and list your business where people search nearby. Premium jobs show first,
              reach job seekers twice as far away and are sent to matching candidates.
            </p>
            {free ? (
              <p className="nf-glass mx-auto mt-6 flex max-w-2xl items-start gap-3 rounded-2xl p-4 text-left text-sm">
                <span aria-hidden className="text-xl">
                  🎉
                </span>
                <span>
                  <strong className="font-semibold">{APP_NAME} is free while we grow:</strong> post
                  jobs and listings at no cost. The prices below apply once paid plans start, and we
                  will tell you before anything is charged.
                </span>
              </p>
            ) : null}
            <CurrencyPicker className="mt-6 inline-block text-foreground" />
            {groups.length > 1 ? (
              <nav aria-label="Price groups" className="mt-8 flex flex-wrap justify-center gap-2">
                {groups.map((g) => (
                  <a
                    key={g.kind}
                    href={`#kind-${g.kind}`}
                    className="nf-glass rounded-full px-4 py-1.5 text-sm transition hover:bg-white/20"
                  >
                    <span aria-hidden>{KIND_ICON[g.kind]} </span>
                    {PRODUCT_KIND_LABELS[g.kind]}
                  </a>
                ))}
              </nav>
            ) : null}
          </div>
        </section>

        {groups.length === 0 ? (
          <p className="text-center text-muted-foreground">Prices will appear here soon.</p>
        ) : null}

        <div className="grid gap-x-8 gap-y-14 lg:grid-cols-2">
          {groups.map((g) => (
            <section
              key={g.kind}
              className="scroll-mt-24 space-y-5"
              aria-labelledby={`kind-${g.kind}`}
            >
              <div className="flex items-center gap-4">
                <span
                  aria-hidden
                  className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[#9b6bff] text-xl text-white shadow-lg shadow-primary/25"
                >
                  {KIND_ICON[g.kind]}
                </span>
                <div>
                  <h2 id={`kind-${g.kind}`} className="text-2xl font-bold tracking-tight">
                    {PRODUCT_KIND_LABELS[g.kind]}
                  </h2>
                  <p className="text-sm text-muted-foreground">{PRODUCT_KIND_HINTS[g.kind]}</p>
                </div>
              </div>
              <div className={cn('grid gap-5', g.items.length > 1 && 'sm:grid-cols-2')}>
                {g.items.map((p) => (
                  <div
                    key={p.id}
                    className={cn(
                      'nf-card nf-card-hover relative flex flex-col overflow-hidden p-6',
                      p.highlight && 'border-primary/50 shadow-lg shadow-primary/15',
                    )}
                  >
                    <div
                      aria-hidden
                      className={cn(
                        'absolute inset-x-0 top-0 h-1',
                        p.highlight
                          ? 'bg-gradient-to-r from-primary via-[#9b6bff] to-accent'
                          : 'bg-border',
                      )}
                    />
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">{p.name}</h3>
                      {p.highlight ? (
                        <span className="shrink-0 rounded-full bg-gradient-to-r from-primary to-accent px-2.5 py-0.5 text-xs font-semibold text-white">
                          ★ Best value
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-4 text-4xl font-bold tracking-tight">
                      {p.priceMinor === 0 ? (
                        <span className="text-success">Free</span>
                      ) : (
                        <LocalPrice minor={p.priceMinor} currency={p.currency} />
                      )}
                    </p>
                    {config?.taxPercent ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        plus {config.taxPercent}% {config.taxLabel}
                      </p>
                    ) : null}
                    {p.description ? (
                      <p className="mt-3 text-sm text-muted-foreground">{p.description}</p>
                    ) : null}
                    <ul className="mt-4 flex-1 space-y-2 border-t border-border/70 pt-4 text-sm">
                      {p.quantity > 1 ? <Perk>{p.quantity} included</Perk> : null}
                      {p.durationDays ? <Perk>{p.durationDays} days</Perk> : null}
                      {p.adViews ? <Perk>{p.adViews.toLocaleString()} rewarded views</Perk> : null}
                      {p.perks.map((perk) => (
                        <Perk key={perk}>{perk}</Perk>
                      ))}
                    </ul>
                    <Link
                      href={'/employer' as Route}
                      className={cn(
                        buttonVariants({ variant: p.highlight ? 'primary' : 'outline' }),
                        'mt-6 w-full',
                        p.highlight &&
                          'border-0 bg-gradient-to-r from-primary to-[#9b6bff] shadow-md shadow-primary/30',
                      )}
                    >
                      {free ? 'Start free' : 'Get started'}
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <section className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: '💳',
              title: 'Pay your way',
              text: `Pay with ${
                config?.methods.length
                  ? config.methods.map((m) => m.displayName).join(', ')
                  : 'eSewa, Khalti, connectIPS, card, PayPal or bank transfer'
              }. Prices show in your own currency and every payment is confirmed with the provider before anything is activated.`,
            },
            {
              icon: '👛',
              title: 'Wallet and receipts',
              text: 'Keep money in your NearFeeds wallet to pay instantly, and get receipts for every order.',
            },
            {
              icon: '🏦',
              title: 'Bank transfers',
              text: 'Upload your deposit slip or transfer receipt and our team confirms it, usually within a working day.',
            },
          ].map((c) => (
            <div key={c.title} className="nf-card p-6">
              <span
                aria-hidden
                className="grid size-10 place-items-center rounded-xl bg-primary/10 text-lg"
              >
                {c.icon}
              </span>
              <h2 className="mt-3 font-semibold">{c.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{c.text}</p>
            </div>
          ))}
        </section>
        <p className="text-center text-sm text-muted-foreground">
          Read our{' '}
          <Link href={'/p/refunds' as Route} className="text-primary underline">
            refund policy
          </Link>{' '}
          and{' '}
          <Link href={'/p/terms' as Route} className="text-primary underline">
            terms
          </Link>
          .
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
