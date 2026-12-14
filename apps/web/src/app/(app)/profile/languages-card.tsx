'use client';

import { LABELS, LANGUAGE_PROFICIENCY } from '@nearfeeds/constants';
import { Alert, Button, Card, Select } from '@nearfeeds/ui';
import { useState } from 'react';
import { api } from '../../../lib/api-client';
import type { CandidateProfile } from '../../../lib/types';
import { useApi } from '../../../lib/use-api';
import type { OnProfile } from './profile-editor';

type Proficiency = (typeof LANGUAGE_PROFICIENCY)[number];

export function LanguagesCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const catalog = useApi<{ code: string; name: string }[]>('/taxonomy/languages');
  const [languages, setLanguages] = useState(() =>
    profile.languages.map((l) => ({ code: l.code, proficiency: l.proficiency as Proficiency })),
  );
  const [adding, setAdding] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const nameOf = (code: string) => catalog.data?.find((l) => l.code === code)?.name ?? code;
  const available = (catalog.data ?? []).filter((l) => !languages.some((x) => x.code === l.code));

  const save = async () => {
    setMessage(null);
    try {
      const res = await api<{ data: CandidateProfile }>('/candidates/me/languages', {
        method: 'PUT',
        body: { languages },
      });
      onSaved(res.data);
      setMessage({ tone: 'success', text: 'Languages saved.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save.' });
    }
  };

  return (
    <Card title="Languages">
      <div className="space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        {languages.length ? (
          <ul className="space-y-2">
            {languages.map((l, i) => (
              <li key={l.code} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="w-32 font-medium">{nameOf(l.code)}</span>
                <Select
                  className="h-9 w-44"
                  aria-label={`${nameOf(l.code)} proficiency`}
                  value={l.proficiency}
                  onChange={(e) =>
                    setLanguages((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, proficiency: e.target.value as Proficiency } : x,
                      ),
                    )
                  }
                >
                  {LANGUAGE_PROFICIENCY.map((p) => (
                    <option key={p} value={p}>
                      {LABELS.proficiency[p]}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setLanguages((list) => list.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No languages added yet.</p>
        )}
        <div className="flex gap-2">
          <label htmlFor="language-add" className="sr-only">
            Add a language
          </label>
          <Select
            id="language-add"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            className="sm:w-64"
          >
            <option value="">Choose a language</option>
            {available.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            disabled={!adding}
            onClick={() => {
              setLanguages((list) => [...list, { code: adding, proficiency: 'conversational' }]);
              setAdding('');
            }}
          >
            Add
          </Button>
        </div>
        <Button onClick={() => void save()}>Save languages</Button>
      </div>
    </Card>
  );
}
