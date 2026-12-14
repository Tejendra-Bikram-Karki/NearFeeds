import type { Request } from 'express';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

/** Client IP (Express honours `trust proxy`), user agent and request ID. */
export function requestMeta(req: Request & { id?: unknown }): RequestMeta {
  const ua = req.headers['user-agent'];
  const ip = req.ip ?? req.socket.remoteAddress ?? null;
  return {
    ip: ip ? ip.replace(/^::ffff:/, '') : null,
    userAgent: ua ? ua.slice(0, 512) : null,
    requestId: req.id ? String(req.id) : null,
  };
}
