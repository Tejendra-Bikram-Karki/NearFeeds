'use client';

import { Alert, Card, Progress, buttonVariants } from '@nearfeeds/ui';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '../../../lib/use-api';
import { MISSING_LABEL, type CandidateProfile } from '../../../lib/types';
import { BasicsForm } from './basics-form';
import { CategoriesCard } from './categories-card';
import { EducationCard } from './education-card';
import { ExperienceCard } from './experience-card';
import { LanguagesCard } from './languages-card';
import { LocationCard } from './location-card';
import { PhotosCard } from './photos-card';
import { ResumeCard } from './resume-card';
import { SkillsCard } from './skills-card';
import { VisibilityCard } from './visibility-card';

export type OnProfile = (profile: CandidateProfile) => void;

export function ProfileEditor() {
  const loaded = useApi<CandidateProfile>('/candidates/me');
  const [updated, setUpdated] = useState<CandidateProfile | null>(null);
  const profile = updated ?? loaded.data;

  if (loaded.error) return <Alert tone="danger">{loaded.error.message}</Alert>;
  if (!profile) return <p className="text-sm text-muted-foreground">Loading your profile...</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My profile</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            One profile for every employer. You decide who can find it.
          </p>
        </div>
        <Link
          href="/profile/preview"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Preview as an employer
        </Link>
      </div>

      <PhotosCard />

      <Card title={`Profile ${profile.completeness.percent}% complete`}>
        <Progress value={profile.completeness.percent} label="Profile completeness" />
        {profile.completeness.missing.length ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Next:{' '}
            {profile.completeness.missing
              .map((m) => MISSING_LABEL[m] ?? m)
              .slice(0, 3)
              .join(' · ')}
          </p>
        ) : null}
      </Card>

      <BasicsForm profile={profile} onSaved={setUpdated} />
      <CategoriesCard profile={profile} onSaved={setUpdated} />
      <LocationCard profile={profile} onSaved={setUpdated} />
      <VisibilityCard profile={profile} onSaved={setUpdated} />
      <ExperienceCard profile={profile} onSaved={setUpdated} />
      <EducationCard profile={profile} onSaved={setUpdated} />
      <SkillsCard profile={profile} onSaved={setUpdated} />
      <LanguagesCard profile={profile} onSaved={setUpdated} />
      <ResumeCard profile={profile} onSaved={setUpdated} />
    </div>
  );
}
