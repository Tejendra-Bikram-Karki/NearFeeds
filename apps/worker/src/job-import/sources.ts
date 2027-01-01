import { countryName, isCountryCode, type EMPLOYMENT_TYPES } from '@nearfeeds/constants';
import type { JobImportConfig } from '@nearfeeds/validation';
import { XMLParser } from 'fast-xml-parser';
import { categorySlug, clip, employmentType, htmlToText, monthlyPay, toDate, webUrl } from './text';

/** A job from another site, ready to store. */
export interface SourceJob {
  externalId: string;
  title: string;
  company: string;
  description: string;
  applyUrl: string;
  category: string;
  employmentType: (typeof EMPLOYMENT_TYPES)[number];
  remote: boolean;
  /** Remote jobs: the only country they are open to, or null for anywhere. */
  remoteCountry: string | null;
  /** On-site jobs: words naming the town, and the exact point when the source has it. */
  place: string;
  country: string;
  point: { lat: number; lng: number } | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  publishedAt: Date | null;
  expiresAt: Date | null;
}

export interface SourceResult {
  jobs: SourceJob[];
  /** Entries that could not be used (no title, no link, already closed). */
  unusable: number;
  /** The source's whole list was read, so a job missing from it has closed. */
  complete: boolean;
}

export type Fetch = typeof fetch;

export interface JobSource {
  key: string;
  name: string;
  load(): Promise<SourceResult>;
}

/** A failure the admin can read on the Job import page. */
export class SourceError extends Error {}

const TIMEOUT_MS = 30_000;
const MAX_BYTES = 8_000_000;
/** One employer can flood a board with near-identical posts. */
export const MAX_PER_COMPANY = 3;
const HIMALAYAS_MAX_PAGES = 20;

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v ? [v] : []);

async function readText(doFetch: Fetch, url: string, init: RequestInit = {}): Promise<string> {
  let res: Response;
  try {
    res = await doFetch(url, {
      ...init,
      // Feed addresses are checked when saved; a redirect could lead somewhere else.
      redirect: 'error',
      headers: { 'user-agent': 'NearFeeds/1.0 (job import)', ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new SourceError(
      (error as Error).name === 'TimeoutError'
        ? 'The site took too long to answer.'
        : 'The site could not be reached, or its address redirects. Use the final address.',
    );
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new SourceError(
      res.status === 429
        ? 'The site asked us to slow down (429). The next run tries again.'
        : res.status === 401 || res.status === 403
          ? `The site refused access (${res.status}).`
          : `The site answered with an error (${res.status}).`,
    );
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new SourceError('The site sent too much data (over 8 MB).');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJson(doFetch: Fetch, url: string, init?: RequestInit): Promise<Row> {
  const text = await readText(doFetch, url, init);
  try {
    const body: unknown = JSON.parse(text);
    if (isRow(body)) return body;
  } catch {
    // Falls through to the same message.
  }
  throw new SourceError('The site answered with something that is not job data.');
}

const open = (job: SourceJob) => !job.expiresAt || job.expiresAt > new Date();

// --- Himalayas ----------------------------------------------------------------

/**
 * Remote jobs from himalayas.app. Its API terms allow job boards to show them
 * with a visible credit, its own apply link, and no onward syndication (so no
 * JobPosting markup): https://himalayas.app/docs/remote-jobs-api
 */
export function parseHimalayasJob(raw: unknown, country: string): SourceJob | null {
  if (!isRow(raw)) return null;
  const title = str(raw['title']);
  const company = str(raw['companyName']);
  const applyUrl = webUrl(raw['applicationLink']);
  const externalId = str(raw['guid']) || applyUrl;
  if (!title || !company || !applyUrl || !externalId) return null;
  const allowed = list(raw['locationRestrictions']).map((l) =>
    (isRow(l) ? str(l['alpha2']) || str(l['name']) : str(l)).toLowerCase(),
  );
  const here = [country, countryName(country)].map((s) => s.toLowerCase());
  if (allowed.length && !allowed.some((a) => here.includes(a))) return null;
  const period = str(raw['salaryPeriod']) || 'annual';
  const currency = str(raw['currency']).toUpperCase();
  const pay = [raw['minSalary'], raw['maxSalary']]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  const hourly =
    period === 'hourly' && pay.length
      ? `Pay: ${currency} ${[...new Set(pay)].join(' to ')} an hour.\n\n`
      : '';
  const body = htmlToText(str(raw['description'])) || htmlToText(str(raw['excerpt']));
  return {
    externalId,
    title,
    company,
    description: hourly + body,
    applyUrl,
    category: categorySlug(
      title,
      [...list(raw['parentCategories']), ...list(raw['categories'])].map(str),
    ),
    employmentType: employmentType(str(raw['employmentType'])),
    remote: true,
    remoteCountry: allowed.length ? country : null,
    place: '',
    country,
    point: null,
    salaryMin: monthlyPay(raw['minSalary'], period),
    salaryMax: monthlyPay(raw['maxSalary'], period),
    currency: currency || null,
    publishedAt: toDate(raw['pubDate']),
    expiresAt: toDate(raw['expiryDate']),
  };
}

function himalayas(doFetch: Fetch, config: JobImportConfig): JobSource {
  return {
    key: 'himalayas',
    name: 'Himalayas',
    async load() {
      const jobs = new Map<string, SourceJob>();
      const perCompany = new Map<string, number>();
      let unusable = 0;
      for (let page = 1; page <= HIMALAYAS_MAX_PAGES; page++) {
        const url = `https://himalayas.app/jobs/api/search?country=${config.country}&sort=recent&page=${page}`;
        let rows: unknown[];
        try {
          rows = list((await readJson(doFetch, url))['jobs']);
        } catch (error) {
          // Keep what earlier pages gave; the next run reads the rest.
          if (jobs.size) break;
          throw error;
        }
        for (const raw of rows) {
          const job = parseHimalayasJob(raw, config.country);
          if (!job || !open(job)) {
            unusable++;
            continue;
          }
          const n = perCompany.get(job.company) ?? 0;
          if (jobs.has(job.externalId) || n >= MAX_PER_COMPANY) continue;
          perCompany.set(job.company, n + 1);
          jobs.set(job.externalId, job);
          if (jobs.size >= config.maxPerSource) break;
        }
        if (!rows.length || jobs.size >= config.maxPerSource) break;
      }
      return { jobs: [...jobs.values()], unusable, complete: false };
    },
  };
}

// --- ReliefWeb ------------------------------------------------------------------

/**
 * NGO and UN jobs from ReliefWeb (UN OCHA). Each app needs a name ReliefWeb has
 * approved: https://apidoc.reliefweb.int/
 */
export function parseReliefWebJob(raw: unknown, country: string): SourceJob | null {
  const f = isRow(raw) && isRow(raw['fields']) ? raw['fields'] : null;
  if (!f || !isRow(raw)) return null;
  const names = (v: unknown) => list(v).map((x) => (isRow(x) ? str(x['name']) : str(x)));
  const title = str(f['title']);
  const applyUrl = webUrl(f['url_alias']) ?? webUrl(f['url']);
  const externalId = str(raw['id']);
  if (!title || !applyUrl || !externalId) return null;
  const date = isRow(f['date']) ? f['date'] : {};
  const how = htmlToText(str(f['how_to_apply-html']));
  return {
    externalId,
    title,
    company: names(f['source']).filter(Boolean).join(', ') || 'ReliefWeb employer',
    description: [htmlToText(str(f['body-html'])), how && `How to apply\n${how}`]
      .filter(Boolean)
      .join('\n\n'),
    applyUrl,
    category: (() => {
      const slug = categorySlug(title, names(f['career_categories']));
      return slug === 'other' ? 'ngo-development' : slug;
    })(),
    employmentType: employmentType(names(f['type']).join(' ')),
    remote: false,
    remoteCountry: null,
    place: names(f['city']).join(', '),
    country,
    point: null,
    salaryMin: null,
    salaryMax: null,
    currency: null,
    publishedAt: toDate(date['created']),
    expiresAt: toDate(date['closing']),
  };
}

function reliefweb(doFetch: Fetch, config: JobImportConfig): JobSource {
  return {
    key: 'reliefweb',
    name: 'ReliefWeb',
    async load() {
      const body = await readJson(
        doFetch,
        `https://api.reliefweb.int/v2/jobs?appname=${encodeURIComponent(config.reliefweb.appName)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            preset: 'latest',
            limit: config.maxPerSource,
            filter: { field: 'country.name', value: countryName(config.country), operator: 'AND' },
            fields: {
              include: [
                'title',
                'body-html',
                'how_to_apply-html',
                'url',
                'url_alias',
                'source.name',
                'city.name',
                'type.name',
                'career_categories.name',
                'date.created',
                'date.closing',
              ],
            },
          }),
        },
      );
      if (!Array.isArray(body['data'])) {
        throw new SourceError('ReliefWeb answered without a job list. Check the app name.');
      }
      const rows = body['data'];
      const jobs = rows
        .map((r) => parseReliefWebJob(r, config.country))
        .filter((j): j is SourceJob => j !== null && open(j));
      return {
        jobs,
        unusable: rows.length - jobs.length,
        complete: Number(body['totalCount']) <= rows.length,
      };
    },
  };
}

// --- Partner feeds ----------------------------------------------------------------

/** Names the common job feed formats use for the same thing. */
const FIELDS = {
  title: ['title', 'jobtitle', 'position', 'name'],
  url: ['url', 'link', 'applyurl', 'applicationlink', 'joburl'],
  id: ['id', 'guid', 'referencenumber', 'reference', 'jobid'],
  company: ['company', 'companyname', 'employer', 'organization', 'hiringorganization'],
  description: ['contentencoded', 'description', 'jobdescription', 'content', 'summary'],
  city: ['city', 'location', 'joblocation', 'address', 'district'],
  country: ['country', 'countrycode'],
  lat: ['lat', 'latitude'],
  lng: ['lng', 'lon', 'longitude'],
  type: ['jobtype', 'employmenttype', 'type'],
  category: ['category', 'categories', 'industry'],
  remote: ['remote', 'remotetype', 'workmode'],
  published: ['date', 'pubdate', 'publishedat', 'dateposted', 'posteddate'],
  expires: ['expirationdate', 'expirydate', 'expiresat', 'deadline', 'validthrough'],
  salaryMin: ['salarymin', 'minsalary'],
  salaryMax: ['salarymax', 'maxsalary'],
  period: ['salaryperiod'],
  currency: ['currency', 'salarycurrency'],
} as const;

export function parseFeedJob(
  raw: unknown,
  feedName: string,
  defaultCountry: string,
): SourceJob | null {
  if (!isRow(raw)) return null;
  const flat = new Map(
    Object.entries(raw).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ''), v]),
  );
  const get = (field: keyof typeof FIELDS): unknown => {
    for (const key of FIELDS[field]) {
      const v = flat.get(key);
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  };
  const text = (field: keyof typeof FIELDS): string => {
    const v = get(field);
    return list(v)
      .map((x) => (isRow(x) ? str(x['name']) || str(x['label']) : str(x)))
      .filter(Boolean)
      .join(', ');
  };
  const title = htmlToText(text('title'));
  const applyUrl = webUrl(get('url'));
  if (!title || !applyUrl) return null;
  const [lat, lng] = [Number(text('lat') || NaN), Number(text('lng') || NaN)];
  const code = text('country').toUpperCase();
  const category = text('category');
  const remoteText = `${get('remote') === true ? 'remote' : text('remote')} ${text('city')}`;
  return {
    externalId: text('id') || applyUrl,
    title,
    company: htmlToText(text('company')) || feedName,
    description: htmlToText(text('description')),
    applyUrl,
    category: categorySlug(title, [category]),
    employmentType: employmentType(text('type')),
    remote: /\bremote\b|^(true|yes|1)\b|work from home/i.test(remoteText),
    remoteCountry: null,
    place: text('city'),
    country: isCountryCode(code) ? code : defaultCountry,
    point: Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null,
    salaryMin: monthlyPay(text('salaryMin'), text('period') || 'monthly'),
    salaryMax: monthlyPay(text('salaryMax'), text('period') || 'monthly'),
    currency: text('currency').toUpperCase() || null,
    publishedAt: toDate(get('published')),
    expiresAt: toDate(get('expires')),
  };
}

/** The job entries of a feed: JSON (a list, or one under jobs, items or data), RSS or job XML. */
export function feedEntries(body: string): unknown[] {
  const text = body.replace(/^\uFEFF/, '').trim();
  if (/^[[{]/.test(text)) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new SourceError('The feed is not valid JSON.');
    }
    if (Array.isArray(json)) return json;
    const found = isRow(json)
      ? ['jobs', 'items', 'data', 'results'].map((k) => (json as Row)[k]).find(Array.isArray)
      : undefined;
    if (found) return found;
    throw new SourceError('The feed has no list of jobs.');
  }
  if (!text.startsWith('<') || /^<(!doctype html|html)\b/i.test(text)) {
    throw new SourceError('This address is a web page, not a feed. Ask the site for its job feed.');
  }
  let root: unknown;
  try {
    root = new XMLParser({ ignoreAttributes: true, parseTagValue: false }).parse(text);
  } catch {
    throw new SourceError('The feed is not valid XML.');
  }
  const find = (node: unknown, depth: number): unknown[] | null => {
    if (!isRow(node) || depth > 4) return null;
    for (const key of ['job', 'item']) if (node[key]) return list(node[key]);
    for (const child of Object.values(node)) {
      const hit = find(child, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  const entries = find(root, 0);
  if (!entries) throw new SourceError('The feed has no jobs in it.');
  return entries;
}

function partnerFeed(
  doFetch: Fetch,
  config: JobImportConfig,
  feed: JobImportConfig['feeds'][number],
): JobSource {
  return {
    key: `feed:${feed.id}`,
    name: feed.name,
    async load() {
      const entries = feedEntries(await readText(doFetch, feed.url));
      const jobs = new Map<string, SourceJob>();
      let unusable = 0;
      for (const raw of entries) {
        const job = parseFeedJob(raw, feed.name, config.country);
        if (job && open(job)) jobs.set(job.externalId, job);
        else unusable++;
      }
      return {
        jobs: [...jobs.values()].slice(0, config.maxPerSource),
        unusable,
        complete: jobs.size > 0 && jobs.size <= config.maxPerSource,
      };
    },
  };
}

/** Every source the admin switched on. */
export function enabledSources(config: JobImportConfig, doFetch: Fetch): JobSource[] {
  return [
    ...(config.himalayas.enabled ? [himalayas(doFetch, config)] : []),
    ...(config.reliefweb.enabled ? [reliefweb(doFetch, config)] : []),
    ...config.feeds.filter((f) => f.enabled).map((f) => partnerFeed(doFetch, config, f)),
  ];
}

/** Fits a job into the columns it is stored in. */
export function fitJob(job: SourceJob, sourceName: string): SourceJob {
  const title = clip(job.title.replace(/\s+/g, ' ').trim(), 150);
  const company = clip(job.company.replace(/\s+/g, ' ').trim(), 150);
  return {
    ...job,
    title,
    company,
    externalId: job.externalId.slice(0, 300),
    description: clip(
      job.description || `${title} at ${company}. Read the full details on ${sourceName}.`,
      10_000,
    ),
    currency: job.currency && /^[A-Z]{3}$/.test(job.currency) ? job.currency : null,
  };
}
