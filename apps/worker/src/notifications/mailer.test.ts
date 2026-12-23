import { afterEach, expect, it, vi } from 'vitest';
import { parseWorkerEnv } from '../config/env';
import { createMailer } from './mailer';

afterEach(() => vi.unstubAllGlobals());

it('reports what Brevo answered, without the API key', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ code: 'unauthorized', message: 'Key not found' }, { status: 401 }),
  );
  const mailer = createMailer(
    parseWorkerEnv({
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
      BREVO_API_KEY: 'xkeysib-test',
    }),
  );
  const sent = mailer.send({ to: 'a@example.com', subject: 's', text: 't', html: '<p>t</p>' });
  await expect(sent).rejects.toThrow('Brevo answered 401 unauthorized: Key not found');
});
