'use client';

import { Button } from '@nearfeeds/ui';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api-client';

export function LogoutButton() {
  const router = useRouter();
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.push('/login');
    router.refresh();
  };
  return (
    <Button variant="outline" size="sm" onClick={() => void logout()}>
      Log out
    </Button>
  );
}
