import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Markdown } from '@/components/markdown';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { apiBase, siteUrl, summary } from '@/lib/seo';

interface CmsPage {
  slug: string;
  title: string;
  body: string;
  metaDescription: string | null;
  updatedAt: string;
}

const load = cache(async (slug: string): Promise<CmsPage | null> => {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const res = await fetch(`${apiBase()}/pages/${slug}`, {
    headers: { accept: 'application/json' },
    next: { revalidate: 300 },
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: CmsPage }).data;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const page = await load((await params).slug);
  if (!page) return { title: 'Page not found' };
  return {
    title: page.title,
    description: page.metaDescription ?? summary(page.body.replace(/[#*[\]()]/g, '')),
    alternates: { canonical: `${siteUrl()}/p/${page.slug}` },
  };
}

/** A page an admin wrote: About, Terms, Privacy, Refunds and others. */
export default async function CmsPageView({ params }: { params: Promise<{ slug: string }> }) {
  const page = await load((await params).slug);
  if (!page) notFound();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Updated {new Date(page.updatedAt).toLocaleDateString('en-GB', { dateStyle: 'long' })}
        </p>
        <article className="mt-8">
          <Markdown text={page.body} />
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
