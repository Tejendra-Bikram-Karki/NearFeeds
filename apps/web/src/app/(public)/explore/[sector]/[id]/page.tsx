import { missingOrOffline } from '@/components/missing-or-offline';
import { BUSINESS_KIND_LABELS } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { CompanyMark } from '@/components/job-card';
import { JobMapStatic } from '@/components/map/job-map-static';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { ReportButton } from '@/components/report-button';
import { VerificationBadge } from '@/components/verification-badge';
import { jsonLdString, listingJsonLd, siteUrl, summary } from '@/lib/seo';
import { formatFieldValue } from '@/lib/field-format';
import { publicListing } from '@/lib/sectors';
import { areaName, formatPrice, listingImageUrl } from '@/lib/types';

export const revalidate = 60;

type Props = { params: Promise<{ sector: string; id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const load = cache((id: string) => (UUID.test(id) ? publicListing(id) : Promise.resolve(null)));

const FACT_ICON: Record<string, string> = {
  Price: '💰',
  Discount: '🏷️',
  Code: '🎟️',
  'Next departure': '🚌',
  Starts: '📅',
  Returns: '🏁',
  Ends: '⏳',
  Duration: '🕒',
  Open: '🕘',
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const l = await load(id);
  if (!l) return { title: 'Not found', robots: { index: false } };
  const loc = l.spot ?? l.branch?.location;
  const where = loc?.municipality || loc?.district ? ` in ${areaName(loc)}` : '';
  const title = `${l.title}${where}`;
  const description = summary(l.description);
  return {
    title,
    description,
    alternates: { canonical: `/explore/${l.sector.slug}/${l.id}` },
    openGraph: {
      title,
      description,
      url: `${siteUrl()}/explore/${l.sector.slug}/${l.id}`,
      ...(l.imageIds[0] ? { images: [`${siteUrl()}${listingImageUrl(l.imageIds[0])}`] } : {}),
    },
  };
}

export default async function ListingPage({ params }: Props) {
  const { sector, id } = await params;
  const l = await load(id);
  if (!l) return missingOrOffline();
  if (l.sector.slug !== sector) permanentRedirect(`/explore/${l.sector.slug}/${l.id}`);
  const price = formatPrice(l.priceMin, l.priceMax, l.priceUnit, l.currency);
  // The listing's own pin when it has one, else its branch.
  const here = l.spot ?? l.branch?.location ?? null;
  const [cover, ...more] = l.imageIds;
  const imported = l.source === 'osm';

  const facts: [string, string][] = [];
  // The price sits in the side panel, so it is not repeated here.
  if (l.kind === 'offer' && l.discountPercent)
    facts.push(['Discount', `${l.discountPercent}% off`]);
  if (l.kind === 'offer' && l.offerCode) facts.push(['Code', l.offerCode]);
  if (l.startsAt) facts.push([l.kind === 'tour' ? 'Next departure' : 'Starts', day(l.startsAt)]);
  if (l.endsAt) facts.push([l.kind === 'tour' ? 'Returns' : 'Ends', day(l.endsAt)]);
  if (l.durationDays)
    facts.push(['Duration', `${l.durationDays} ${l.durationDays === 1 ? 'day' : 'days'}`]);
  if (l.openingHours) facts.push(['Open', l.openingHours]);

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="explore" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(listingJsonLd(l)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Explore', item: `${siteUrl()}/explore` },
              {
                '@type': 'ListItem',
                position: 2,
                name: l.sector.name,
                item: `${siteUrl()}/explore/${l.sector.slug}`,
              },
              { '@type': 'ListItem', position: 3, name: l.title },
            ],
          }),
        }}
      />
      {/* Hero: the cover photo under a soft violet shade, with the name on it */}
      <section className="nf-hero relative overflow-hidden">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs
          <img
            src={listingImageUrl(cover)}
            alt=""
            className="absolute inset-0 size-full scale-105 object-cover opacity-60 blur-[2px]"
          />
        ) : null}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-[#120a2e] via-[#120a2e]/70 to-[#120a2e]/30"
        />
        <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
        <div className="relative mx-auto grid max-w-6xl gap-8 px-4 pt-8 pb-12 sm:px-6 lg:grid-cols-[1fr_340px] lg:items-end">
          <div className="min-w-0 animate-nf-fade-up">
            <nav aria-label="Breadcrumb" className="text-sm text-white/70">
              <Link href="/explore" className="hover:text-white">
                Explore
              </Link>{' '}
              /{' '}
              <Link href={`/explore/${l.sector.slug}` as Route} className="hover:text-white">
                {l.sector.name}
              </Link>
            </nav>
            <div className="mt-24 flex flex-wrap items-center gap-2 sm:mt-32">
              <span className="nf-glass rounded-full px-3 py-1 text-xs font-semibold">
                {BUSINESS_KIND_LABELS[l.kind]}
              </span>
              {l.category ? (
                <span className="nf-glass rounded-full px-3 py-1 text-xs">{l.category.name}</span>
              ) : null}
              {l.kind === 'offer' && l.discountPercent ? (
                <span className="rounded-full bg-danger px-3 py-1 text-xs font-bold">
                  {l.discountPercent}% off
                </span>
              ) : null}
              {l.organization.verification === 'verified' ? (
                <span className="rounded-full bg-emerald-500/90 px-3 py-1 text-xs font-semibold">
                  ✓ Verified business
                </span>
              ) : null}
            </div>
            <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              {l.title}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-white/80">
              {here?.municipality || here?.district ? <span>📍 {areaName(here)}</span> : null}
              {!imported ? <span>🏢 {l.organization.name}</span> : null}
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          {more.length ? (
            <div className="-mt-16 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {[cover!, ...more].slice(0, 4).map((img, i) => (
                <a
                  key={img}
                  href={listingImageUrl(img)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative block overflow-hidden rounded-xl ring-4 ring-background"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs */}
                  <img
                    src={listingImageUrl(img)}
                    alt={i === 0 ? l.title : ''}
                    loading="lazy"
                    className="aspect-[4/3] size-full object-cover transition duration-500 group-hover:scale-110"
                  />
                </a>
              ))}
            </div>
          ) : null}

          {facts.length ? (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {facts.map(([k, v]) => (
                <div key={k} className="nf-card nf-card-hover flex items-start gap-3 p-4">
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-soft to-white text-lg ring-1 ring-primary/10"
                  >
                    {FACT_ICON[k] ?? '✨'}
                  </span>
                  <div className="min-w-0">
                    <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {k}
                    </dt>
                    <dd className="font-semibold break-words">{v}</dd>
                  </div>
                </div>
              ))}
            </dl>
          ) : null}

          <section aria-labelledby="about" className="nf-card p-6">
            <h2 id="about" className="text-lg font-semibold">
              About
            </h2>
            <p className="mt-2 leading-7 whitespace-pre-line text-foreground/90">{l.description}</p>
          </section>

          {l.details?.length ? (
            <section aria-labelledby="details" className="nf-card p-6">
              <h2 id="details" className="text-lg font-semibold">
                Details
              </h2>
              <dl className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {l.details.map((d) => (
                  <div key={d.key} className={d.type === 'long_text' ? 'sm:col-span-2' : undefined}>
                    <dt className="text-xs font-medium text-muted-foreground">{d.label}</dt>
                    <dd className="mt-0.5 text-sm whitespace-pre-line">
                      {d.type === 'email' || d.type === 'phone' ? (
                        <a
                          href={`${d.type === 'email' ? 'mailto:' : 'tel:'}${String(d.value).replace(/[^\w@.+-]/g, '')}`}
                          className="text-primary hover:underline"
                        >
                          {String(d.value)}
                        </a>
                      ) : d.type === 'link' && /^https?:\/\//i.test(String(d.value)) ? (
                        <a
                          href={String(d.value)}
                          rel="nofollow noopener noreferrer"
                          target="_blank"
                          className="break-all text-primary hover:underline"
                        >
                          {String(d.value)}
                        </a>
                      ) : (
                        formatFieldValue(d.type, d.value)
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {l.features.length ? (
            <section aria-labelledby="features" className="nf-card p-6">
              <h2 id="features" className="text-lg font-semibold">
                What you get
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {l.features.map((f) => (
                  <li
                    key={f}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-sm font-medium text-primary"
                  >
                    <span aria-hidden>✓</span>
                    {f}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:-mt-24 lg:self-start">
          <div className="nf-card relative overflow-hidden p-5 shadow-xl shadow-primary/10">
            <span
              aria-hidden
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-[#a78bfa] to-accent"
            />
            {price ? (
              <div className="mb-4 rounded-xl bg-primary-soft px-4 py-3">
                <p className="text-xs tracking-wide text-primary/80 uppercase">Price</p>
                <p className="text-lg font-semibold text-primary">{price}</p>
              </div>
            ) : null}
            {imported ? (
              <div>
                <p className="font-semibold">{l.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Listed from OpenStreetMap open data. Is this your business? Create a free business
                  account to post your own listing with photos and offers.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <CompanyMark name={l.organization.name} />
                <div className="min-w-0">
                  <p className="font-semibold">{l.organization.name}</p>
                  <VerificationBadge
                    status={
                      l.organization.verification as
                        'unverified' | 'pending' | 'verified' | 'rejected'
                    }
                  />
                </div>
              </div>
            )}
            <div className="mt-4 grid gap-2">
              {l.phone ? (
                <a
                  href={`tel:${l.phone}`}
                  className={cn(
                    buttonVariants({ size: 'lg' }),
                    'bg-gradient-to-r from-primary to-[#8b5cf6] shadow-lg shadow-primary/25',
                  )}
                >
                  📞 Call {l.phone}
                </a>
              ) : null}
              {l.place ? (
                <a
                  // Opens turn-by-turn directions in the phone's maps app, or Google Maps on the web.
                  href={`https://www.google.com/maps/dir/?api=1&destination=${l.place.lat},${l.place.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline', size: 'lg' })}
                >
                  🧭 Get directions
                </a>
              ) : null}
              {l.website ? (
                <a
                  href={l.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className={buttonVariants({ variant: 'outline' })}
                >
                  Visit website
                </a>
              ) : null}
              {imported ? (
                <Link href="/employer/new" className={buttonVariants({ variant: 'ghost' })}>
                  List your business
                </Link>
              ) : (
                <Link
                  href={`/companies/${l.organization.slug}` as Route}
                  className={buttonVariants({ variant: 'ghost' })}
                >
                  More from this business
                </Link>
              )}
            </div>
          </div>
          {l.place ? <JobMapStatic point={l.place} title={l.title} /> : null}
          <p className="text-xs text-muted-foreground">
            {imported ? (
              <>
                Map data ©{' '}
                <a
                  href={`https://www.openstreetmap.org/${l.externalId ?? ''}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  OpenStreetMap contributors
                </a>
                , available under the{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  ODbL
                </a>
                . Details may be out of date. Check with the business before you go.
              </>
            ) : (
              <>
                {l.publishedAt ? `Listed on ${day(l.publishedAt)}. ` : ''}Prices and times come from
                the business. Check with them before you go.
              </>
            )}
          </p>
          <ReportButton targetType="listing" targetId={l.id} label="Report this listing" />
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}
