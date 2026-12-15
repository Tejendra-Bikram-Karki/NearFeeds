'use client';

import { LABELS, PROFILE_VISIBILITY } from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import { useState } from 'react';
import { api } from '../../../lib/api-client';
import type { CandidateProfile } from '../../../lib/types';
import type { OnProfile } from './profile-editor';

const HELP = {
  private: 'Nobody can find you. You can still apply to jobs.',
  employer_discoverable: 'Employers searching nearby can find your profile.',
  public: 'Any signed-in NearFeeds user can view a reduced profile. Never shown to search engines.',
} as const;

export function VisibilityCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const [draft, setDraft] = useState({
    visibility: profile.visibility,
    isPaused: profile.isPaused,
    hideContact: profile.hideContact,
  });
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const save = async () => {
    setMessage(null);
    try {
      const res = await api<{ data: CandidateProfile }>('/candidates/me/visibility', {
        method: 'PUT',
        body: draft,
      });
      onSaved(res.data);
      setMessage({ tone: 'success', text: 'Saved.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save.' });
    }
  };

  return (
    <Card id="visibility" className="scroll-mt-32" title="Who can find you">
      <div className="space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <fieldset className="space-y-2">
          <legend className="sr-only">Visibility</legend>
          {PROFILE_VISIBILITY.map((v) => (
            <label
              key={v}
              className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm"
            >
              <input
                type="radio"
                name="visibility"
                value={v}
                checked={draft.visibility === v}
                onChange={() => setDraft((d) => ({ ...d, visibility: v }))}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="font-medium">{LABELS.visibility[v]}</span>
                <span className="block text-muted-foreground">{HELP[v]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.isPaused}
            onChange={(e) => setDraft((d) => ({ ...d, isPaused: e.target.checked }))}
            className="size-4 accent-primary"
          />
          Pause my profile for now
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.hideContact}
            onChange={(e) => setDraft((d) => ({ ...d, hideContact: e.target.checked }))}
            className="size-4 accent-primary"
          />
          Hide my phone and email until I apply or accept an invitation
        </label>
        <Button onClick={() => void save()}>Save visibility</Button>
      </div>
    </Card>
  );
}
