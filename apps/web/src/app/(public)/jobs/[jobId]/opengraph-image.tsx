import { LABELS } from '@nearfeeds/constants';
import { OG_SIZE, ogCard } from '../../../og-card';
import { formatSalary } from '@/lib/types';
import { loadPublicJob } from './load';

export const alt = 'Job on NearFeeds';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ jobId: string }> }) {
  const job = await loadPublicJob((await params).jobId);
  if (!job) return ogCard({ eyebrow: 'Jobs', title: 'Find jobs near you', lines: [] });
  const place = job.branch?.location?.municipality ?? job.branch?.location?.district ?? null;
  const facts = [
    LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType],
    place ?? (job.workMode === 'remote' ? 'Remote' : null),
    formatSalary(job.salaryMin, job.salaryMax, job.currency),
  ].filter(Boolean) as string[];
  return ogCard({
    eyebrow: `Hiring at ${job.organization.name}`,
    title: job.title.length > 70 ? `${job.title.slice(0, 69)}…` : job.title,
    lines: [facts.join(' · ')],
  });
}
