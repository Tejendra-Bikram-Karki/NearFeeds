import { Icon } from '@/components/icon';
import type { Route } from 'next';
import Link from 'next/link';

export default function MessagesHome() {
  return (
    <div className="nf-chat-bg flex flex-1 flex-col items-center justify-center p-8 text-center">
      <span
        aria-hidden
        className="grid size-16 place-items-center rounded-2xl bg-primary text-3xl text-white shadow-sm"
      >
        <Icon name="message-circle" />
      </span>
      <p className="mt-4 text-lg font-semibold">Your messages</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Choose a conversation, or message someone from their post in the feed. Your phone number and
        email stay private.
      </p>
      <Link
        href={'/messages/new' as Route}
        className="mt-5 rounded-full border border-primary/40 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary-soft"
      >
        Start a conversation
      </Link>
    </div>
  );
}
