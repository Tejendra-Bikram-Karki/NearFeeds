/** Query settings that say where someone is, who they look for or what they typed. */
const PRIVATE_PARAMS = new Set(['q', 'lat', 'lng', 'north', 'south', 'east', 'west']);

/**
 * A request address that is safe to keep in logs: invitation links lose their
 * token (it works like a password) and searches lose places and typed text.
 */
export function loggableUrl(url: string): string {
  const [path = '', query] = url.split('?', 2);
  const safePath = path.replace(/(\/invitations\/)[^/]+/, '$1[redacted]');
  if (!query) return safePath;
  const params = new URLSearchParams(query);
  for (const key of new Set(params.keys())) {
    if (PRIVATE_PARAMS.has(key)) params.set(key, '-');
  }
  return `${safePath}?${params.toString()}`;
}
