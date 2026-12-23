'use client';

import { cn } from '@nearfeeds/ui';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { api } from '@/lib/api-client';
import { Avatar } from './avatar';

export interface PersonSuggestion {
  id: string;
  name: string;
  headline: string | null;
  avatarId: string | null;
}

/** The people picked while writing, so `@Name` can be saved as a mention. */
export function useMentions() {
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const add = useCallback(
    (p: { id: string; name: string }) =>
      setPicked((prev) => (prev.some((x) => x.id === p.id) ? prev : [...prev, p])),
    [],
  );
  /** Turns each `@Name` still in the text into a saved mention. */
  const encode = useCallback(
    (text: string) =>
      picked.reduce(
        (out, p) =>
          out.replace(
            new RegExp(`@${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'),
            `@[${p.name.replace(/[[\]]/g, '')}](${p.id})`,
          ),
        text,
      ),
    [picked],
  );
  const reset = useCallback(() => setPicked([]), []);
  return { add, encode, reset };
}

/** The `@name` being typed just before the cursor, if any. */
function activeQuery(text: string, caret: number) {
  const before = text.slice(0, caret);
  const m = /(?:^|\s)@([\p{L}\p{N}._-]{0,30}(?: [\p{L}\p{N}._-]{0,30})?)$/u.exec(before);
  return m ? { query: m[1]!, start: caret - m[1]!.length - 1 } : null;
}

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & {
  value: string;
  onChange: (value: string) => void;
  onMention: (person: { id: string; name: string }) => void;
  wrapperClassName?: string;
};

/**
 * A text box that suggests people as you type `@` and a name, like LinkedIn.
 * Arrow keys move through the list; Enter or Tab picks; Escape closes it.
 */
export const MentionTextarea = forwardRef<HTMLTextAreaElement, Props>(function MentionTextarea(
  { value, onChange, onMention, className, wrapperClassName, onKeyDown, ...props },
  ref,
) {
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => inner.current!);
  const listId = useId();
  const [query, setQuery] = useState<{ query: string; start: number } | null>(null);
  const [people, setPeople] = useState<PersonSuggestion[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api<{ data: PersonSuggestion[] }>(
        `/people/suggest?q=${encodeURIComponent(query.query)}`,
      ).then(
        (res) => {
          if (cancelled) return;
          setPeople(res.data);
          setActive(0);
        },
        () => !cancelled && setPeople([]),
      );
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const open = query !== null && people.length > 0;

  const pick = (p: PersonSuggestion) => {
    if (!query) return;
    const el = inner.current;
    const caret = el?.selectionStart ?? value.length;
    const next = `${value.slice(0, query.start)}@${p.name} ${value.slice(caret)}`;
    onChange(next);
    onMention({ id: p.id, name: p.name });
    setQuery(null);
    setPeople([]);
    const pos = query.start + p.name.length + 2;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  const sync = (el: HTMLTextAreaElement) => {
    const q = activeQuery(el.value, el.selectionStart ?? el.value.length);
    setQuery((prev) => (prev?.query === q?.query && prev?.start === q?.start ? prev : q));
    if (!q) setPeople([]);
  };

  return (
    <div className={cn('relative', wrapperClassName)}>
      <textarea
        ref={inner}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          sync(e.target);
        }}
        onClick={(e) => sync(e.currentTarget)}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive((i) => (i + step + people.length) % people.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              pick(people[active]!);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setQuery(null);
              setPeople([]);
              return;
            }
          }
          onKeyDown?.(e);
        }}
        className={className}
        {...props}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="absolute top-full left-0 z-30 mt-1 max-h-72 w-full max-w-sm overflow-y-auto rounded-xl border border-border bg-surface py-1 shadow-sm"
        >
          {people.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 px-3 py-2',
                i === active && 'bg-muted',
              )}
            >
              <Avatar id={p.id} name={p.name} photoId={p.avatarId} className="size-8 text-xs" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                {p.headline ? (
                  <span className="block truncate text-xs text-muted-foreground">{p.headline}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
});
