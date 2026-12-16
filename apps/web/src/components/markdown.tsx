import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Renders the small Markdown subset used by admin-written pages: headings,
 * lists, paragraphs, **bold**, *italic* and [links](url). It builds React
 * elements (never raw HTML), and only http(s), mailto and site links are kept.
 */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (para.length) {
      blocks.push(
        <p key={blocks.length} className="leading-7">
          {inline(para.join(' '))}
        </p>,
      );
      para = [];
    }
    if (list) {
      const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
      blocks.push(
        list.ordered ? (
          <ol key={blocks.length} className="list-decimal space-y-1 pl-6">
            {items}
          </ol>
        ) : (
          <ul key={blocks.length} className="list-disc space-y-1 pl-6">
            {items}
          </ul>
        ),
      );
      list = null;
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (!line.trim()) {
      flush();
    } else if (heading) {
      flush();
      const level = heading[1]!.length;
      const cls =
        level === 1
          ? 'text-2xl font-semibold'
          : level === 2
            ? 'text-xl font-semibold'
            : 'text-lg font-semibold';
      const content = inline(heading[2]!);
      blocks.push(
        level === 1 ? (
          <h2 key={blocks.length} className={`${cls} mt-6`}>
            {content}
          </h2>
        ) : level === 2 ? (
          <h2 key={blocks.length} className={`${cls} mt-6`}>
            {content}
          </h2>
        ) : (
          <h3 key={blocks.length} className={`${cls} mt-4`}>
            {content}
          </h3>
        ),
      );
    } else if (bullet || numbered) {
      if (para.length) flush();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]!);
    } else {
      if (list) flush();
      para.push(line.trim());
    }
  }
  flush();
  return <div className="space-y-4">{blocks}</div>;
}

const SAFE_HREF = /^(https?:\/\/|mailto:|\/(?!\/))/i;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (m[1] !== undefined) {
      const href = m[2]!;
      if (!SAFE_HREF.test(href)) out.push(m[1]);
      else if (href.startsWith('/'))
        out.push(
          <Link key={at} href={href as Route} className="text-primary underline">
            {m[1]}
          </Link>,
        );
      else
        out.push(
          <a
            key={at}
            href={href}
            className="text-primary underline"
            rel="noopener noreferrer nofollow"
          >
            {m[1]}
          </a>,
        );
    } else if (m[3] !== undefined) out.push(<strong key={at}>{m[3]}</strong>);
    else out.push(<em key={at}>{m[4]}</em>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
