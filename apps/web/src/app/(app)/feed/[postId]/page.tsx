import type { Metadata } from 'next';
import { PostView } from './post-view';

export const metadata: Metadata = { title: 'Post' };

export default async function PostPage({ params }: { params: Promise<{ postId: string }> }) {
  return <PostView postId={(await params).postId} />;
}
