import { BUSINESS_KIND_LABELS } from '@nearfeeds/constants';
import { Badge, buttonVariants } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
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
  if (!l) notFound();
  if (l.sector.slug !== sector) permanentRedirect(`/explore/${l.sector.slug}/${l.id}`);
  const price = formatPrice(l.priceMin, l.priceMax, l.priceUnit, l.currency);
  // The listing's own pin when it has one, else its branch.
  const here = l.spot ?? l.branch?.location ?? null;
  const [cover, ...more] = l.imageIds;
  const imported = l.source === 'osm';

  const facts: [string, string][] = [];
  if (price) facts.push(['Price', price]);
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
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
            <Link href="/explore" className="hover:text-foreground">
              Explore
            </Link>{' '}
            /{' '}
            <Link href={`/explore/${l.sector.slug}` as Route} className="hover:text-foreground">
              {l.sector.name}
            </Link>
          </nav>

          {cover ? (
            <div
              className={`grid gap-2 overflow-hidden rounded-2xl ${more.length ? 'sm:grid-cols-[2fr_1fr]' : ''}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs */}
              <img
                src={listingImageUrl(cover)}
                alt={l.title}
                className={`size-full object-cover ${more.length ? 'aspect-[4/3]' : 'aspect-[16/9]'}`}
              />
              {more.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-1">
                  {more.slice(0, 2).map((img) => (
                    // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs
                    <img
                      key={img}
                      src={listingImageUrl(img)}
                      alt=""
                      loading="lazy"
                      className="aspect-[4/3] size-full object-cover"
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <header className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="info">{BUSINESS_KIND_LABELS[l.kind]}</Badge>
              {l.category ? <Badge tone="neutral">{l.category.name}</Badge> : null}
              {l.kind === 'offer' && l.discountPercent ? (
                <Badge tone="danger">{l.discountPercent}% off</Badge>
              ) : null}
            </div>
            <h1 className="text-3xl font-bold tracking-tight">{l.title}</h1>
            {here?.municipality || here?.district ? (
              <p className="text-muted-foreground">{areaName(here)}</p>
            ) : null}
          </header>

          {facts.length ? (
            <dl className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {k}
                  </dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <section aria-labelledby="about">
            <h2 id="about" className="text-lg font-semibold">
              About
            </h2>
            <p className="mt-2 whitespace-pre-line text-foreground/90">{l.description}</p>
          </section>

          {l.details?.length ? (
            <section aria-labelledby="details">
              <h2 id="details" className="text-lg font-semibold">
                Details
              </h2>
              <dl className="mt-2 grid gap-x-6 gap-y-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2">
                {l.details.map((d) => (
                  <div key={d.key} className={d.type === 'long_text' ? 'sm:col-span-2' : undefined}>
                    <dt className="text-xs font-medium text-muted-foreground">{d.label}</dt>
                    <dd className="mt-0.5 whitespace-pre-line text-sm">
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
            <section aria-labelledby="features">
              <h2 id="features" className="text-lg font-semibold">
                What you get
              </h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {l.features.map((f) => (
                  <li key={f} className="rounded-full bg-primary-soft px-3 py-1 text-sm">
                    {f}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface p-5">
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
                <a href={`tel:${l.phone}`} className={buttonVariants()}>
                  Call {l.phone}
                </a>
              ) : null}
              {l.place ? (
                <a
                  // Opens turn-by-turn directions in the phone's maps app, or Google Maps on the web.
                  href={`https://www.google.com/maps/dir/?api=1&destination=${l.place.lat},${l.place.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline' })}
                >
                  Get directions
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
