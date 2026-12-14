'use client';

import { Alert, Button, Card } from '@nearfeeds/ui';
import type { LocationInput } from '@nearfeeds/validation';
import { useState } from 'react';
import { LocationPicker } from '../../../components/location-picker';
import { api } from '../../../lib/api-client';
import { areaName, type CandidateProfile } from '../../../lib/types';
import type { OnProfile } from './profile-editor';

export function LocationCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const [editing, setEditing] = useState(!profile.location);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const save = async (location: LocationInput) => {
    setPending(true);
    setError(null);
    try {
      const res = await api<{ data: CandidateProfile }>('/candidates/me/location', {
        method: 'PUT',
        body: { location },
      });
      onSaved(res.data);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the location.');
    } finally {
      setPending(false);
    }
  };

  const clear = async () => {
    const res = await api<{ data: CandidateProfile }>('/candidates/me/location', {
      method: 'DELETE',
    });
    onSaved(res.data);
    setEditing(true);
  };

  return (
    <Card
      title="Discovery location"
      description="Where you want to find work. We never track you; employers only see the area and a rounded distance."
    >
      {error ? (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      ) : null}
      {editing ? (
        <LocationPicker
          idPrefix="cand-loc"
          submitLabel="Save location"
          onSubmit={save}
          pending={pending}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <span className="font-medium">{areaName(profile.location)}</span>
            {profile.location?.source === 'gps_consented' ? ' (from your device)' : ''}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              Change
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void clear()}>
              Remove
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
