import { missingOrOffline } from '@/components/missing-or-offline';
import { serverData } from '@/lib/server-api';
import type { Metadata } from 'next';
import { cache } from 'react';
import { Markdown } from '@/components/markdown';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { siteUrl, summary } from '@/lib/seo';

interface CmsPage {
  slug: string;
  title: string;
  body: string;
  metaDescription: string | null;
  updatedAt: string;
}

const load = cache(async (slug: string): Promise<CmsPage | null> => {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  return serverData<CmsPage>(`/pages/${slug}`, { revalidate: 300 });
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
  if (!page) return missingOrOffline();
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
