'use client';

import { LABELS, RADIUS_STOPS_KM } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Select } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '../../../../../lib/api-client';
import type { Branch, EmployerJob } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';

interface CandidateCard {
  id: string;
  fullName: string;
  headline: string | null;
  area: string | null;
  distanceKm: number;
  totalExperienceMonths: number;
  availability: keyof typeof LABELS.availability;
  skills: string[];
  match: { score: number; reasons: string[] } | null;
}

export function CandidateSearch() {
  const { org } = useOrg();
  const branches = useApi<Branch[]>(`/orgs/${org.id}/branches`);
  const jobs = useApi<EmployerJob[]>(`/orgs/${org.id}/jobs`);
  const [branchId, setBranchId] = useState('');
  const [jobId, setJobId] = useState('');
  const [radiusKm, setRadiusKm] = useState(10);
  const [skills, setSkills] = useState('');
  const [results, setResults] = useState<{ data: CandidateCard[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const chosenBranch =
    branchId || branches.data?.find((b) => b.isHeadquarters)?.id || branches.data?.[0]?.id || '';

  const search = async () => {
    setError(null);
    setPending(true);
    try {
      const res = await api<{ data: CandidateCard[]; meta: { total: number } }>(
        `/orgs/${org.id}/discovery/candidates`,
        {
          body: {
            branchId: chosenBranch,
            radiusKm,
            jobId: jobId || undefined,
            skills: skills
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            limit: 50,
          },
        },
      );
      setResults({ data: res.data, total: res.meta.total });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setPending(false);
    }
  };

  if (branches.data && branches.data.length === 0) {
    return (
      <Card title="Find candidates near you">
        <p className="text-sm">
          Add a branch first: candidates are found around one of your workplaces.{' '}
          <Link href={`/employer/${org.id}/branches` as Route} className="underline">
            Add a branch
          </Link>
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card
        title="Find candidates near you"
        description="Only people who chose to be discoverable appear. Distances are approximate and rounded to the kilometre."
      >
        <div className="space-y-4">
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="cand-branch" label="Around branch">
              <Select
                id="cand-branch"
                value={chosenBranch}
                onChange={(e) => setBranchId(e.target.value)}
              >
                {branches.data?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="cand-radius" label="Within">
              <Select
                id="cand-radius"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
              >
                {RADIUS_STOPS_KM.map((km) => (
                  <option key={km} value={km}>
                    {km} km
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="cand-job" label="Rank against a job (optional)">
              <Select id="cand-job" value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">No job</option>
                {jobs.data
                  ?.filter((j) => j.status !== 'closed')
                  .map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <Field id="cand-skills" label="Must have one of these skills (optional, comma-separated)">
            <Input id="cand-skills" value={skills} onChange={(e) => setSkills(e.target.value)} />
          </Field>
          <Button onClick={() => void search()} disabled={pending || !chosenBranch}>
            Search
          </Button>
        </div>
      </Card>

      {results ? (
        <Card
          title={`${results.total} ${results.total === 1 ? 'candidate' : 'candidates'} within ${radiusKm} km`}
        >
          {results.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nobody matches yet. Try a larger distance.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {results.data.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 text-sm">
                    <Link
                      href={`/employer/${org.id}/candidates/${c.id}` as Route}
                      className="font-medium hover:underline"
                    >
                      {c.fullName}
                    </Link>
                    {c.headline ? <p>{c.headline}</p> : null}
                    <p className="text-muted-foreground">
                      {[
                        c.area,
                        c.distanceKm < 1 ? 'under 1 km' : `about ${c.distanceKm} km`,
                        c.totalExperienceMonths
                          ? `${Math.floor(c.totalExperienceMonths / 12)}+ yrs experience`
                          : null,
                        LABELS.availability[c.availability],
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {c.skills.map((s) => (
                        <Badge key={s}>{s}</Badge>
                      ))}
                    </div>
                  </div>
                  {c.match ? (
                    <div className="text-right">
                      <p className="text-lg font-semibold text-primary">{c.match.score}%</p>
                      <p className="text-xs text-muted-foreground">match</p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}
