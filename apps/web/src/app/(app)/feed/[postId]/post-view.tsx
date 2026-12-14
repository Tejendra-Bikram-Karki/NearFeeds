'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApi } from '@/lib/use-api';
import type { FeedPost } from '@/lib/types';
import { PostCard } from '../post-card';

/** One post with its comments open, as opened from a notification or a shared link. */
export function PostView({ postId }: { postId: string }) {
  const router = useRouter();
  const post = useApi<FeedPost>(/^[0-9a-f-]{36}$/i.test(postId) ? `/feed/posts/${postId}` : null);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={'/feed' as Route} className="text-sm text-muted-foreground hover:text-primary">
        ← Back to the feed
      </Link>
      {post.data ? (
        <PostCard post={post.data} expanded onDeleted={() => router.push('/feed' as Route)} />
      ) : post.error || !/^[0-9a-f-]{36}$/i.test(postId) ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
          <p className="font-semibold">This post is no longer available</p>
          <p className="mt-1 text-sm text-muted-foreground">
            It may have been deleted by its author.
          </p>
        </div>
      ) : (
        <div className="h-48 animate-pulse rounded-2xl border border-border bg-surface" />
      )}
    </div>
  );
}
