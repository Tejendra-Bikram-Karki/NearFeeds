'use client';

import { OTP_RESEND_COOLDOWN_SECONDS } from '@nearfeeds/constants';
import { Button } from '@nearfeeds/ui';
import { useEffect, useState } from 'react';

/**
 * "Send a new code" with the same wait the API enforces, counted down on the
 * button so nobody is told off for pressing it too soon.
 */
export function ResendCode({
  justSent,
  onSend,
}: {
  /** A code went out right before this screen opened. */
  justSent: boolean;
  /** Asks for a new code; resolves to whether it was accepted. */
  onSend: () => Promise<boolean>;
}) {
  const [left, setLeft] = useState(justSent ? OTP_RESEND_COOLDOWN_SECONDS : 0);
  const [sending, setSending] = useState(false);
  const waiting = left > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const send = async () => {
    setSending(true);
    if (await onSend()) setLeft(OTP_RESEND_COOLDOWN_SECONDS);
    setSending(false);
  };

  return (
    <div>
      <Button
        variant="ghost"
        className="w-full"
        disabled={waiting || sending}
        onClick={() => void send()}
      >
        {waiting ? `Send a new code in ${left} s` : 'Send a new code'}
      </Button>
      <p className="mt-1 text-center text-xs text-muted-foreground">
        No code after a minute? Check your spam folder.
      </p>
    </div>
  );
}
