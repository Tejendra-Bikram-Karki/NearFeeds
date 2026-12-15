import { SectorSettings } from './sector-settings';

export default async function AdminSectorSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <SectorSettings slug={slug} />;
}
