'use client';

import { Alert, Badge, Button, Card, Input } from '@nearfeeds/ui';
import { useEffect, useId, useState } from 'react';
import { api } from '../../../lib/api-client';
import type { CandidateProfile } from '../../../lib/types';
import type { OnProfile } from './profile-editor';

interface Draft {
  name: string;
  years: number | null;
}

export function SkillsCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const listId = useId();
  const [skills, setSkills] = useState<Draft[]>(() =>
    profile.skills.map((s) => ({ name: s.name, years: s.years })),
  );
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<{ id: string; name: string }[]>([]);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const timer = setTimeout(() => {
      api<{ data: { id: string; name: string }[] }>(
        `/taxonomy/skills?q=${encodeURIComponent(q)}`,
      ).then(
        (res) => setSuggestions(res.data),
        () => setSuggestions([]),
      );
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const add = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setSkills((list) =>
      list.some((s) => s.name.toLowerCase() === clean.toLowerCase())
        ? list
        : [...list, { name: clean, years: null }],
    );
    setQuery('');
  };

  const save = async () => {
    setMessage(null);
    setSaving(true);
    try {
      const res = await api<{ data: CandidateProfile }>('/candidates/me/skills', {
        method: 'PUT',
        body: { skills: skills.map((s) => ({ name: s.name, years: s.years ?? '' })) },
      });
      onSaved(res.data);
      setSkills(res.data.skills.map((s) => ({ name: s.name, years: s.years })));
      setMessage({ tone: 'success', text: 'Skills saved.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      id="skills"
      className="scroll-mt-32"
      title="Skills"
      description="Add at least 3. Years of experience are optional."
    >
      <div className="space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <div className="flex gap-2">
          <label htmlFor="skill-input" className="sr-only">
            Add a skill
          </label>
          <Input
            id="skill-input"
            list={listId}
            value={query}
            placeholder="Type a skill, for example Tally or Customer service"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add(query);
              }
            }}
          />
          <datalist id={listId}>
            {(query.trim() ? suggestions : []).map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <Button variant="outline" onClick={() => add(query)}>
            Add
          </Button>
        </div>
        {skills.length ? (
          <ul className="space-y-2">
            {skills.map((s, i) => (
              <li key={s.name} className="flex items-center gap-3 text-sm">
                <Badge>{s.name}</Badge>
                <label className="flex items-center gap-2 text-muted-foreground">
                  Years
                  <Input
                    className="h-9 w-20"
                    inputMode="numeric"
                    aria-label={`Years of ${s.name}`}
                    value={s.years ?? ''}
                    onChange={(e) => {
                      const n = e.target.value === '' ? null : Number(e.target.value);
                      setSkills((list) =>
                        list.map((x, j) =>
                          j === i ? { ...x, years: Number.isNaN(n) ? x.years : n } : x,
                        ),
                      );
                    }}
                  />
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${s.name}`}
                  onClick={() => setSkills((list) => list.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No skills added yet.</p>
        )}
        <Button onClick={() => void save()} disabled={saving}>
          Save skills
        </Button>
      </div>
    </Card>
  );
}
