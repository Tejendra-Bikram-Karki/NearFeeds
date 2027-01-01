import { readJobImportConfig } from '@nearfeeds/validation';
import { describe, expect, it } from 'vitest';
import { importDue } from './job-importer';
import {
  enabledSources,
  type Fetch,
  feedEntries,
  MAX_PER_COMPANY,
  parseFeedJob,
  parseHimalayasJob,
  parseReliefWebJob,
} from './sources';
import { categorySlug, employmentType, htmlToText, monthlyPay, toDate, webUrl } from './text';

describe('text helpers', () => {
  it('turns HTML into readable text without running or keeping markup', () => {
    expect(
      htmlToText(
        '<h2>Role</h2><p>Build &amp; ship</p><ul><li><p>React</p></li><li>Node</li></ul><script>alert(1)</script>',
      ),
    ).toBe('Role\n\nBuild & ship\n\n• React\n\n• Node');
    expect(htmlToText('5 < 6 &#8217; &#x1F600; &bogus;')).toBe('5 < 6 ’ 😀 &bogus;');
  });

  it('sorts jobs into categories, letting the title win', () => {
    expect(categorySlug('Senior React Developer', ['Marketing'])).toBe('it-software');
    expect(categorySlug('Staff Nurse', [])).toBe('healthcare');
    expect(categorySlug('Ninja', ['Customer-Support'])).toBe('customer-service');
    expect(categorySlug('Ninja', [])).toBe('other');
  });

  it('reads job types, pay, dates and links', () => {
    expect(employmentType('Full Time')).toBe('full_time');
    expect(employmentType('Contractor')).toBe('contract');
    expect(employmentType('International')).toBe('full_time');
    expect(monthlyPay(120_000, 'annual')).toBe(10_000);
    expect(monthlyPay('45000', 'monthly')).toBe(45_000);
    expect(monthlyPay(60, 'hourly')).toBeNull();
    expect(monthlyPay('', 'monthly')).toBeNull();
    expect(toDate(1_769_817_600)?.toISOString()).toBe(toDate(1_769_817_600_000)?.toISOString());
    expect(toDate('soon')).toBeNull();
    expect(webUrl('javascript:alert(1)')).toBeNull();
    expect(webUrl('https://a.example/job?id=1')).toBe('https://a.example/job?id=1');
  });
});

const himalayasJob = (n: number, extra: object = {}) => ({
  guid: `https://himalayas.app/companies/c${n}/jobs/${n}`,
  applicationLink: `https://himalayas.app/companies/c${n}/jobs/${n}`,
  title: `Support Agent ${n}`,
  companyName: `Company ${n}`,
  employmentType: 'Full Time',
  minSalary: 24_000,
  maxSalary: 36_000,
  currency: 'USD',
  locationRestrictions: [],
  description: '<p>Help customers.</p>',
  pubDate: Math.floor(Date.now() / 1000) - 3600,
  expiryDate: Date.now() + 30 * 86_400_000,
  ...extra,
});

describe('Himalayas', () => {
  it('keeps jobs open to the country and drops the rest', () => {
    const anywhere = parseHimalayasJob(himalayasJob(1), 'NP')!;
    expect(anywhere).toMatchObject({
      remote: true,
      remoteCountry: null,
      salaryMin: 2000,
      salaryMax: 3000,
      category: 'customer-service',
    });
    const nepal = [{ alpha2: 'NP', name: 'Nepal', slug: 'nepal' }];
    expect(
      parseHimalayasJob(himalayasJob(2, { locationRestrictions: nepal }), 'NP')!.remoteCountry,
    ).toBe('NP');
    expect(
      parseHimalayasJob(himalayasJob(3, { locationRestrictions: ['United States'] }), 'NP'),
    ).toBeNull();
  });

  it('says hourly pay in words instead of inventing a monthly figure', () => {
    const job = parseHimalayasJob(
      himalayasJob(1, { salaryPeriod: 'hourly', minSalary: 63, maxSalary: 122 }),
      'NP',
    )!;
    expect(job.salaryMin).toBeNull();
    expect(job.description).toMatch(/^Pay: USD 63 to 122 an hour\./);
  });

  it('reads pages until it has enough, with few jobs from any one employer', async () => {
    const urls: string[] = [];
    const doFetch = ((url: string) => {
      urls.push(url);
      const page = Number(new URL(url).searchParams.get('page'));
      const jobs = Array.from({ length: 20 }, (_, i) =>
        himalayasJob(page * 100 + i, page === 1 ? { companyName: 'Flood Inc' } : {}),
      );
      return Promise.resolve(new Response(JSON.stringify({ jobs })));
    }) as unknown as Fetch;
    const config = readJobImportConfig({ maxPerSource: 10 });
    const { jobs } = await enabledSources(config, doFetch)[0]!.load();
    expect(jobs).toHaveLength(10);
    expect(jobs.filter((j) => j.company === 'Flood Inc')).toHaveLength(MAX_PER_COMPANY);
    expect(urls).toHaveLength(2);
  });
});

describe('ReliefWeb', () => {
  it('reads a job with its town and closing date', () => {
    expect(
      parseReliefWebJob(
        {
          id: '4100001',
          fields: {
            title: 'Monitoring Officer',
            'body-html': '<p>Track results.</p>',
            'how_to_apply-html': '<p>Email us.</p>',
            url_alias: 'https://reliefweb.int/job/4100001/monitoring-officer',
            source: [{ name: 'Example Relief' }],
            city: [{ name: 'Nepalgunj' }],
            type: [{ name: 'Job' }],
            date: { created: '2026-12-20T00:00:00+00:00', closing: '2027-01-20T00:00:00+00:00' },
          },
        },
        'NP',
      ),
    ).toMatchObject({
      company: 'Example Relief',
      place: 'Nepalgunj',
      remote: false,
      category: 'ngo-development',
      description: 'Track results.\n\nHow to apply\nEmail us.',
    });
  });
});

describe('partner feeds', () => {
  it('reads RSS, job XML and JSON with the field names sites commonly use', () => {
    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Jobs</title>
      <item><title>Cook &amp; Helper</title><link>https://p.example/1</link><guid isPermaLink="false">p1</guid>
      <description><![CDATA[<p>Cook momo</p>]]></description></item></channel></rss>`;
    expect(parseFeedJob(feedEntries(rss)[0], 'Partner', 'NP')).toMatchObject({
      externalId: 'p1',
      title: 'Cook & Helper',
      company: 'Partner',
      description: 'Cook momo',
    });
    const xml = `<source><job><title>Driver</title><url>https://p.example/2</url><referencenumber>007</referencenumber>
      <company>Yeti Cargo</company><city>Pokhara</city><country>NP</country><jobtype>parttime</jobtype></job></source>`;
    expect(parseFeedJob(feedEntries(xml)[0], 'Partner', 'NP')).toMatchObject({
      externalId: '007',
      company: 'Yeti Cargo',
      place: 'Pokhara',
      employmentType: 'part_time',
      category: 'delivery-driving',
    });
    const json = JSON.stringify({
      jobs: [
        {
          id: 3,
          job_title: 'Accountant',
          apply_url: 'https://p.example/3',
          salary_min: 40000,
          lat: 27.7,
          lng: 85.3,
        },
        { id: 4, title: 'Bad link', url: 'javascript:alert(1)' },
      ],
    });
    const [good, bad] = feedEntries(json).map((e) => parseFeedJob(e, 'Partner', 'NP'));
    expect(good).toMatchObject({ salaryMin: 40_000, point: { lat: 27.7, lng: 85.3 } });
    expect(bad).toBeNull();
  });

  it('does not take a missing position for a point', () => {
    expect(
      parseFeedJob({ title: 'Cook', url: 'https://p.example/1' }, 'Partner', 'NP')!.point,
    ).toBeNull();
  });

  it('explains addresses that are not feeds', () => {
    expect(() => feedEntries('<!DOCTYPE html><html></html>')).toThrow(/web page, not a feed/);
    expect(() => feedEntries('{"ok":true}')).toThrow(/no list of jobs/);
  });
});

describe('when an import is due', () => {
  const now = new Date('2027-01-10T10:00:00Z');
  const config = readJobImportConfig({ enabled: true });
  it('follows the switch, the start and stop times, and the interval', () => {
    expect(importDue({ ...config, enabled: false }, null, null, now)).toBe(false);
    expect(importDue(config, null, null, now)).toBe(true);
    expect(importDue(config, '2027-01-10T05:00:00Z', null, now)).toBe(false);
    expect(importDue(config, '2027-01-09T10:00:00Z', null, now)).toBe(true);
    expect(importDue(config, '2027-01-10T05:00:00Z', '2027-01-10T09:59:00Z', now)).toBe(true);
    expect(importDue({ ...config, startsAt: '2027-01-11T00:00:00Z' }, null, null, now)).toBe(false);
    expect(importDue({ ...config, endsAt: '2027-01-10T09:00:00Z' }, null, null, now)).toBe(false);
  });
});
