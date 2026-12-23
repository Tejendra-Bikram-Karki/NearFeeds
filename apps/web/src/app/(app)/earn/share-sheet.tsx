'use client';

import { Icon } from '@/components/icon';
import { copyText } from '@/lib/clipboard';
import { EARN_RULES } from '@nearfeeds/constants';
import { Alert, Button, cn } from '@nearfeeds/ui';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api } from '@/lib/api-client';
import { Sheet } from '@/components/sheet';
import type { Reel } from './types';

interface Person {
  id: string;
  name: string;
  headline: string | null;
  avatarId: string | null;
}

/** Send a reel to people in direct messages, copy its link, or use the phone's share menu. */
export function ShareSheet({
  reel,
  onClose,
  onShared,
  toast,
}: {
  reel: Reel;
  onClose: () => void;
  onShared: (sent: number) => void;
  toast: (m: string) => void;
}) {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Map<string, Person>>(new Map());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}/earn/r/${reel.id}`;

  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      api<{ data: Person[] }>(`/people/suggest?q=${encodeURIComponent(q)}`).then(
        (res) => live && setPeople(res.data),
        () => live && setPeople([]),
      );
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q]);

  const toggle = (p: Person) =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(p.id)) next.delete(p.id);
      else if (next.size < EARN_RULES.shareMaxRecipients) next.set(p.id, p);
      return next;
    });

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: { sent: number; failed: string[] } }>(
        `/earn/reels/${reel.id}/share`,
        { body: { userIds: [...picked.keys()], note: note.trim() || undefined } },
      );
      if (res.data.sent) onShared(res.data.sent);
      if (res.data.failed.length) {
        const names = res.data.failed.map((id) => picked.get(id)?.name ?? 'Someone').join(', ');
        setError(`Could not send to ${names}. They may not accept messages.`);
        setPicked(new Map([...picked].filter(([id]) => res.data.failed.includes(id))));
      } else {
        onClose();
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not share the reel.');
    } finally {
      setBusy(false);
    }
  };

  const native = async () => {
    try {
      await navigator.share({ title: reel.caption ?? 'A reel on NearFeeds', url: link });
    } catch {
      /* cancelled */
    }
  };

  return (
    <Sheet title="Share reel" onClose={onClose}>
      <div className="flex gap-2 px-5 pt-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void copyText(link).then((ok) => toast(ok ? 'Link copied' : 'Could not copy the link'))
          }
        >
          <Icon name="link" /> Copy link
        </Button>
        {typeof navigator !== 'undefined' && 'share' in navigator ? (
          <Button variant="outline" size="sm" onClick={() => void native()}>
            <Icon name="smartphone" /> More apps
          </Button>
        ) : null}
      </div>
      <div className="px-5 pt-4">
        <label htmlFor="share-search" className="text-sm font-medium">
          Send in a message
        </label>
        <input
          id="share-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search people"
          className="mt-1.5 h-10 w-full rounded-full border border-border bg-background px-4 text-sm focus:ring-2 focus:ring-primary/40 focus:outline-none"
        />
      </div>
      <ul className="min-h-32 flex-1 overflow-y-auto px-3 py-2" aria-label="People">
        {people.length === 0 ? (
          <li className="px-2 py-6 text-center text-sm text-muted-foreground">
            {q ? 'No one found.' : 'Type a name to find people.'}
          </li>
        ) : null}
        {people.map((p) => {
          const on = picked.has(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(p)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted',
                  on && 'bg-primary-soft',
                )}
              >
                <Avatar id={p.id} name={p.name} photoId={p.avatarId} className="size-9 text-sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  {p.headline ? (
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.headline}
                    </span>
                  ) : null}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full border text-xs',
                    on ? 'border-primary bg-primary text-white' : 'border-border',
                  )}
                >
                  {on ? '✓' : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="space-y-2 border-t border-border p-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <label htmlFor="share-note" className="sr-only">
          Add a note
        </label>
        <input
          id="share-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={EARN_RULES.shareNoteMax}
          placeholder="Add a note (optional)"
          className="h-10 w-full rounded-full border border-border bg-background px-4 text-sm focus:ring-2 focus:ring-primary/40 focus:outline-none"
        />
        <Button className="w-full" disabled={!picked.size || busy} onClick={() => void send()}>
          {picked.size ? `Send to ${picked.size}` : 'Pick people to send to'}
        </Button>
      </div>
    </Sheet>
  );
}
