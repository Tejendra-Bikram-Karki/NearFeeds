'use client';

import { Alert, Button, Card } from '@nearfeeds/ui';
import { useState } from 'react';
import { api } from '../../../lib/api-client';
import type { CandidateProfile, Category } from '../../../lib/types';
import { useApi } from '../../../lib/use-api';
import type { OnProfile } from './profile-editor';

/** Up to 5 job categories; jobs in them score higher in your matches. */
export function CategoriesCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const catalog = useApi<Category[]>('/taxonomy/job-categories');
  const [chosen, setChosen] = useState<string[]>(() => profile.categories.map((c) => c.id));
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const toggle = (id: string) =>
    setChosen((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : list.length < 5 ? [...list, id] : list,
    );

  const save = async () => {
    setMessage(null);
    try {
      const res = await api<{ data: CandidateProfile }>('/candidates/me/categories', {
        method: 'PUT',
        body: { categoryIds: chosen },
      });
      onSaved(res.data);
      setMessage({ tone: 'success', text: 'Saved.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save.' });
    }
  };

  return (
    <Card
      title="Kinds of work you want"
      description="Choose up to 5. Jobs in these categories match you better."
    >
      <div className="space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Job categories</legend>
          {catalog.data?.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={chosen.includes(c.id)}
                disabled={!chosen.includes(c.id) && chosen.length >= 5}
                onChange={() => toggle(c.id)}
              />
              {c.name}
            </label>
          ))}
        </fieldset>
        <Button onClick={() => void save()}>Save categories</Button>
      </div>
    </Card>
  );
}
