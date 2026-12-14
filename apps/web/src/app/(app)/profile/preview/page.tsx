import type { Metadata } from 'next';
import { ProfilePreview } from './profile-preview';

export const metadata: Metadata = { title: 'Profile preview' };

export default function ProfilePreviewPage() {
  return <ProfilePreview />;
}
