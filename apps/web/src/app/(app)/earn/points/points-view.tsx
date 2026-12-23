'use client';

import { EARN_RULES } from '@nearfeeds/constants';
import { Alert, Card, Progress } from '@nearfeeds/ui';
import { useEffect } from 'react';
import { useApi } from '@/lib/use-api';
import { POINTS_CHANGED, type Points } from '../types';
import { MyReels } from './my-reels';

/** Points balance, today's progress, history and how points work. */
export function PointsView() {
  const { data, error, reload } = useApi<Points>('/earn/points');
  useEffect(() => {
    window.addEventListener(POINTS_CHANGED, reload);
    return () => window.removeEventListener(POINTS_CHANGED, reload);
  }, [reload]);

  if (error) return <Alert tone="danger">{error.message}</Alert>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-violet-500 p-6 text-white shadow-lg shadow-primary/20">
          <p className="text-sm text-white/80">Your balance</p>
          <p className="mt-1 text-5xl font-bold tracking-tight">
            {data.balance.toLocaleString()}
            <span className="ml-2 text-xl font-semibold text-white/80">points</span>
          </p>
          <div className="mt-5 space-y-1.5">
            <div className="flex justify-between text-xs text-white/80">
              <span>Today</span>
              <span>
                {data.today} / {data.dailyCap}
              </span>
            </div>
            <Progress
              value={Math.min(100, Math.round((data.today / data.dailyCap) * 100))}
              label="Points collected today"
            />
          </div>
        </section>

        <Card title="History">
          {data.entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No points yet. Watch a sponsored reel on the For you tab to collect your first.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.entries.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {e.reason === 'ad_view'
                        ? `Watched ${e.sponsor ? `${e.sponsor}'s` : 'a'} sponsored reel`
                        : 'Adjustment by NearFeeds'}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {new Date(e.createdAt).toLocaleString()}
                      {e.note ? ` · ${e.note}` : ''}
                    </span>
                  </span>
                  <span
                    className={
                      e.delta >= 0 ? 'font-semibold text-emerald-600' : 'font-semibold text-danger'
                    }
                  >
                    {e.delta >= 0 ? '+' : ''}
                    {e.delta}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <MyReels />
      </div>

      <Card title="How points work" className="self-start">
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Watch a sponsored reel for {EARN_RULES.adMinWatchMs / 1000} seconds to collect its
            points. Each ad pays once.
          </li>
          <li>You can collect up to {EARN_RULES.dailyPointsCap} points a day (UTC).</li>
          <li>Ads from organizations you belong to do not pay you.</li>
          <li>
            Points are in-app rewards with no cash value for now. We will announce ways to use them.
          </li>
          <li>Accounts that try to game rewards lose their points.</li>
        </ul>
      </Card>
    </div>
  );
}
