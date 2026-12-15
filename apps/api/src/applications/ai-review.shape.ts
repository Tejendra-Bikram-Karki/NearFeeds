import type { Prisma } from '@nearfeeds/database';

/** The stored AI evaluation, as the employer sees it. */
export function shapeAiReview(row: {
  aiReview: Prisma.JsonValue | null;
  aiScore: number | null;
  aiReviewedAt: Date | null;
}) {
  if (!row.aiReview || row.aiScore === null || !row.aiReviewedAt) return null;
  return {
    ...(row.aiReview as Record<string, unknown>),
    score: row.aiScore,
    reviewedAt: row.aiReviewedAt,
  };
}
