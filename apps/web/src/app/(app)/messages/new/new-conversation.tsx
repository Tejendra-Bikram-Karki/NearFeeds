'use client';

import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api } from '@/lib/api-client';
import type { ChatPerson } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { refreshConversations } from '../refresh';
import { MessageComposer, ThreadHeader } from '../thread';

interface Target {
  conversationId: string | null;
  person: ChatPerson;
  canMessage: boolean;
}

/** Writing to someone for the first time. Opens the existing conversation if there is one. */
export function NewConversation({ to }: { to: string }) {
  const router = useRouter();
  const valid = /^[0-9a-f-]{36}$/i.test(to);
  const target = useApi<Target>(valid ? `/me/conversations/with/${to}` : null);

  useEffect(() => {
    if (target.data?.conversationId) {
      router.replace(`/messages/${target.data.conversationId}` as Route);
    }
  }, [target.data, router]);

  if (!valid || target.error) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
        {target.error?.message ?? 'Choose someone to message from the feed.'}
      </div>
    );
  }

  const t = target.data;
  return (
    <>
      <ThreadHeader person={t?.person ?? null} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        {t ? (
          t.canMessage ? (
            <>
              <p className="font-semibold">Start a conversation with {t.person.name}</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Your first message arrives as a request. Introduce yourself and say why you are
                writing.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">You cannot message this person.</p>
          )
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </div>
      <MessageComposer
        disabled={!t?.canMessage}
        placeholder={t ? `Write to ${t.person.name.split(' ')[0]}…` : 'Write a message…'}
        onSend={async (body) => {
          const r = await api<{ data: { conversationId: string } }>('/me/conversations', {
            body: { userId: to, body },
          });
          refreshConversations();
          router.replace(`/messages/${r.data.conversationId}` as Route);
        }}
      />
    </>
  );
}
