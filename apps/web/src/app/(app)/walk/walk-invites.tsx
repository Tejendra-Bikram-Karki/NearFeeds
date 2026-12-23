'use client';

import { Icon } from '@/components/icon';
import { Alert, Button, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { timeAgo } from '@/lib/types';
import type { WalkInvite, WalkInvites } from './types';

/** Invites to answer, invites I sent, and people I am connected with. */
export function WalkInvitesPanel({
  invites,
  error,
  onChanged,
}: {
  invites: WalkInvites | null;
  error: string | null;
  onChanged: () => void;
}) {
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (i: WalkInvite, action: 'accept' | 'decline' | 'cancel') => {
    setBusy(i.id);
    setMessage(null);
    try {
      await api(`/walk/invites/${i.id}`, { body: { action } });
      setMessage({
        tone: 'success',
        text:
          action === 'accept'
            ? `You and ${i.walker.firstName} are connected. Plan your walk in Messages.`
            : action === 'decline'
              ? 'Declined. They are not told.'
              : 'Invite withdrawn.',
      });
      onChanged();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not update.' });
    } finally {
      setBusy(null);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!invites) return <p className="text-sm text-muted-foreground">Loading invites…</p>;

  const who = (i: WalkInvite) => (
    <span>
      <span className="font-medium">{i.walker.firstName}</span>
      {i.walker.ageBand ? (
        <span className="text-muted-foreground"> · {i.walker.ageBand}</span>
      ) : null}
      {i.walker.areaLabel ? (
        <span className="block text-xs text-muted-foreground">
          <Icon name="map-pin" /> {i.walker.areaLabel}
        </span>
      ) : null}
    </span>
  );

  return (
    <div className="space-y-4">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <Card title={`Invites for you (${invites.incoming.length})`}>
        {invites.incoming.length ? (
          <ul className="divide-y divide-border">
            {invites.incoming.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  {who(i)}
                  {i.message ? <p className="mt-1 text-sm">“{i.message}”</p> : null}
                  <p className="text-xs text-muted-foreground">{timeAgo(i.createdAt)}</p>
                </div>
                <Button size="sm" disabled={busy === i.id} onClick={() => void act(i, 'accept')}>
                  Say yes
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy === i.id}
                  onClick={() => void act(i, 'decline')}
                >
                  No thanks
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No invites waiting.</p>
        )}
      </Card>

      <Card title={`Connected (${invites.connections.length})`}>
        {invites.connections.length ? (
          <ul className="divide-y divide-border">
            {invites.connections.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">{who(i)}</div>
                {i.conversationId ? (
                  <Link
                    href={`/messages/${i.conversationId}` as Route}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Open chat
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            When someone says yes to your invite (or you to theirs), you can chat here.
          </p>
        )}
      </Card>

      <Card title={`Invites you sent (${invites.outgoing.length})`}>
        {invites.outgoing.length ? (
          <ul className="divide-y divide-border">
            {invites.outgoing.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  {who(i)}
                  <p className="text-xs text-muted-foreground">Sent {timeAgo(i.createdAt)}</p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === i.id}
                  onClick={() => void act(i, 'cancel')}
                >
                  Withdraw
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No invites waiting for an answer.</p>
        )}
      </Card>
    </div>
  );
}
