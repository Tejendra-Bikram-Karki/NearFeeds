import type { Metadata } from 'next';
import { ApplicantView } from './applicant-view';

export const metadata: Metadata = { title: 'Applicant' };

export default async function Page({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  return <ApplicantView applicationId={applicationId} />;
}
