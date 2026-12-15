import { SharedReel } from './shared-reel';

export default async function SharedReelPage({ params }: { params: Promise<{ reelId: string }> }) {
  const { reelId } = await params;
  return <SharedReel reelId={reelId} />;
}
