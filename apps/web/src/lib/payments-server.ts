import type { PublicPlatformConfig } from '@nearfeeds/constants';
import { serverData } from './server-api';

/**
 * Whether NearFeeds takes payments right now (charging and collection both on
 * in Admin > Settings). While it does not, prices and pricing pages stay hidden.
 */
export async function paymentsOpen(): Promise<boolean> {
  const config = await serverData<PublicPlatformConfig>('/platform/config', { revalidate: 60 });
  return config?.payments === true;
}
