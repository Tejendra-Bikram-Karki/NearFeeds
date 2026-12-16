'use client';

import { Alert, Badge, Button, Card, Field, Input, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { dateTime } from '../admin-ui';

interface CmsPage {
  slug: string;
  title: string;
  body: string;
  metaDescription: string | null;
  isPublished: boolean;
  showInFooter: boolean;
  sortOrder: number;
  updatedAt: string;
}

/** About, terms, privacy, refunds and any other page, written here and shown at /p/<slug>. */
export function PagesAdmin() {
  const pages = useApi<CmsPage[]>('/admin/pages');
  const [editing, setEditing] = useState<CmsPage | 'new' | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Pages use simple formatting: # for headings, - for lists, **bold**, and
          [links](https://…).
        </p>
        <Button size="sm" onClick={() => setEditing('new')}>
          New page
        </Button>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {editing ? (
        <PageEditor
          page={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            setMessage({ tone: 'success', text });
            pages.reload();
          }}
          onError={(text) => setMessage({ tone: 'danger', text })}
        />
      ) : null}
      <Card>
        <ul className="divide-y divide-border">
          {pages.data?.map((p) => (
            <li
              key={p.slug}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {p.title}{' '}
                  {p.isPublished ? <Badge tone="success">Published</Badge> : <Badge>Draft</Badge>}{' '}
                  {p.showInFooter ? <Badge>In footer</Badge> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  /p/{p.slug} · changed {dateTime(p.updatedAt)}
                </p>
              </div>
              <div className="flex gap-2">
                {p.isPublished ? (
                  <Link
                    href={`/p/${p.slug}` as Route}
                    target="_blank"
                    className="text-primary hover:underline"
                  >
                    View
                  </Link>
                ) : null}
                <Button size="sm" variant="outline" onClick={() => setEditing(p)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  onClick={async () => {
                    try {
                      await api(`/admin/pages/${p.slug}`, { method: 'DELETE' });
                      setMessage({ tone: 'success', text: `${p.title} deleted.` });
                      pages.reload();
                    } catch (e) {
                      setMessage({
                        tone: 'danger',
                        text: e instanceof ApiError ? e.message : 'Could not delete.',
                      });
                    }
                  }}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function PageEditor({
  page,
  onCancel,
  onSaved,
  onError,
}: {
  page: CmsPage | null;
  onCancel: () => void;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [slug, setSlug] = useState(page?.slug ?? '');
  const [title, setTitle] = useState(page?.title ?? '');
  const [body, setBody] = useState(page?.body ?? '');
  const [meta, setMeta] = useState(page?.metaDescription ?? '');
  const [published, setPublished] = useState(page?.isPublished ?? false);
  const [footer, setFooter] = useState(page?.showInFooter ?? true);
  const [sortOrder, setSortOrder] = useState(String(page?.sortOrder ?? 100));

  const save = async () => {
    const payload = {
      slug,
      title,
      body,
      metaDescription: meta.trim() || undefined,
      isPublished: published,
      showInFooter: footer,
      sortOrder: Number(sortOrder),
    };
    try {
      if (page) await api(`/admin/pages/${page.slug}`, { method: 'PUT', body: payload });
      else await api('/admin/pages', { body: payload });
      onSaved(`${title} saved.`);
    } catch (e) {
      onError(
        e instanceof ApiError
          ? [e.message, ...e.fieldErrors.map((f) => f.message)].join(' ')
          : 'Could not save.',
      );
    }
  };

  return (
    <Card title={page ? `Edit ${page.title}` : 'New page'}>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <Field id="pg-title" label="Title">
          <Input
            id="pg-title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!page)
                setSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, ''),
                );
            }}
          />
        </Field>
        <Field id="pg-slug" label="Address" hint={`Shown at /p/${slug || '…'}`}>
          <Input id="pg-slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </Field>
        <Field id="pg-meta" label="Search engine description" className="sm:col-span-2">
          <Input
            id="pg-meta"
            maxLength={300}
            value={meta}
            onChange={(e) => setMeta(e.target.value)}
          />
        </Field>
        <Field id="pg-body" label="Text" className="sm:col-span-2">
          <Textarea id="pg-body" rows={16} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
          />
          Published
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={footer} onChange={(e) => setFooter(e.target.checked)} />
          Link it in the site footer
        </label>
        <Field id="pg-sort" label="Footer order">
          <Input
            id="pg-sort"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </Field>
      </div>
      <div className="mt-4 flex gap-2">
        <Button disabled={!title || !slug} onClick={() => void save()}>
          Save page
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}
