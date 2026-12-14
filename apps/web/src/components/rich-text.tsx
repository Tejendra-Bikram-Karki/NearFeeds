import { MENTION_PATTERN } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';

/** Post and comment text, with @mentions shown as links to the person's profile. */
export function RichText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(new RegExp(MENTION_PATTERN))) {
    const at = m.index ?? 0;
    if (at > last) parts.push(<Fragment key={`t${last}`}>{text.slice(last, at)}</Fragment>);
    parts.push(
      <Link
        key={`m${at}`}
        href={`/people/${m[2]}` as Route}
        className="rounded font-semibold text-primary hover:underline"
      >
        {m[1]}
      </Link>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(<Fragment key={`t${last}`}>{text.slice(last)}</Fragment>);
  return <>{parts}</>;
}

/**
 * Cuts text to about `max` visible characters without breaking a mention in
 * half. Returns the text unchanged when it is short enough.
 */
export function clampText(text: string, max: number): { text: string; cut: boolean } {
  let visible = 0;
  let last = 0;
  for (const m of text.matchAll(new RegExp(MENTION_PATTERN))) {
    const at = m.index ?? 0;
    if (visible + (at - last) >= max) break;
    visible += at - last + m[1]!.length;
    last = at + m[0].length;
    if (visible >= max) return { text: text.slice(0, last), cut: last < text.length };
  }
  const end = last + Math.max(0, max - visible);
  return end >= text.length ? { text, cut: false } : { text: text.slice(0, end), cut: true };
}
