import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  currencyForCountry,
  JOB_IMPORT_KEEP_DAYS,
  JOB_IMPORT_KEYS,
  JOB_IMPORT_ORG_SLUG,
  jobImportState,
  type JobImportSourceResult,
  type JobImportStatus,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import { type JobImportConfig, readJobImportConfig } from '@nearfeeds/validation';
import { WORKER_PRISMA } from '../notifications/database.provider';
import {
  enabledSources,
  type Fetch,
  fitJob,
  type JobSource,
  SourceError,
  type SourceJob,
} from './sources';

export const JOB_IMPORT_FETCH = Symbol('JOB_IMPORT_FETCH');

const DAY_MS = 86_400_000;
/** Started a little early, so a daily run does not drift later by a minute each day. */
const SLACK_MS = 90_000;

interface Target {
  organizationId: string;
  createdById: string;
  sectorId: string;
  categories: Map<string, string>;
}

/** Whether a run should start now. */
export function importDue(
  config: JobImportConfig,
  lastStartedAt: string | null,
  requestedAt: string | null,
  now = new Date(),
): boolean {
  if (jobImportState(config, now) !== 'on') return false;
  if (!lastStartedAt) return true;
  const last = new Date(lastStartedAt).getTime();
  if (requestedAt && new Date(requestedAt).getTime() > last) return true;
  return now.getTime() - last >= config.everyHours * 3_600_000 - SLACK_MS;
}

/**
 * Brings open jobs in from other sites. Each job is matched on its id at the
 * source, so running again refreshes it. A job stays live only while its source
 * keeps listing it: it lapses JOB_IMPORT_KEEP_DAYS after it was last seen.
 */
@Injectable()
export class JobImporter {
  private readonly logger = new Logger(JobImporter.name);

  constructor(
    @Inject(WORKER_PRISMA) private readonly prisma: PrismaClient,
    @Inject(JOB_IMPORT_FETCH) private readonly doFetch: Fetch,
  ) {}

  private async setting(key: string): Promise<unknown> {
    return (await this.prisma.systemSetting.findUnique({ where: { key } }))?.value;
  }

  /** Runs if one is due; returns null when there is nothing to do. */
  async runIfDue(now = new Date()): Promise<JobImportStatus | null> {
    const config = readJobImportConfig(await this.setting(JOB_IMPORT_KEYS.CONFIG));
    if (jobImportState(config, now) !== 'on') return null;
    const status = (await this.setting(JOB_IMPORT_KEYS.STATUS)) as JobImportStatus | undefined;
    const requested = (await this.setting(JOB_IMPORT_KEYS.REQUESTED_AT)) as string | undefined;
    if (!importDue(config, status?.startedAt ?? null, requested ?? null, now)) return null;
    return this.run(config, now);
  }

  private async run(config: JobImportConfig, startedAt: Date): Promise<JobImportStatus> {
    const target = await this.target();
    const results: JobImportSourceResult[] = [];
    for (const source of enabledSources(config, this.doFetch)) {
      // An admin may have pressed Stop while an earlier source was loading.
      const latest = readJobImportConfig(await this.setting(JOB_IMPORT_KEYS.CONFIG));
      if (jobImportState(latest) !== 'on') break;
      results.push(await this.runSource(source, target, startedAt));
    }
    const status: JobImportStatus = {
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      results,
    };
    const value = status as unknown as Prisma.InputJsonObject;
    await this.prisma.systemSetting.upsert({
      where: { key: JOB_IMPORT_KEYS.STATUS },
      create: { key: JOB_IMPORT_KEYS.STATUS, value },
      update: { value },
    });
    this.logger.log({ results }, 'Job import finished');
    return status;
  }

  /** The API creates the organization when an admin saves the page. */
  private async target(): Promise<Target> {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { slug: JOB_IMPORT_ORG_SLUG },
      select: { id: true, createdById: true },
    });
    const sector = await this.prisma.sector.findUniqueOrThrow({
      where: { slug: 'jobs' },
      select: { id: true, categories: { select: { id: true, slug: true } } },
    });
    return {
      organizationId: org.id,
      createdById: org.createdById,
      sectorId: sector.id,
      categories: new Map(sector.categories.map((c) => [c.slug, c.id])),
    };
  }

  private async runSource(
    source: JobSource,
    target: Target,
    now: Date,
  ): Promise<JobImportSourceResult> {
    const result: JobImportSourceResult = {
      source: source.key,
      name: source.name,
      ok: true,
      message: null,
      found: 0,
      added: 0,
      refreshed: 0,
      closed: 0,
      skipped: 0,
    };
    try {
      const { jobs, unusable, complete } = await source.load();
      result.found = jobs.length + unusable;
      result.skipped = unusable;
      let noPlace = 0;
      for (const raw of jobs) {
        const outcome = await this.store(source, target, fitJob(raw, source.name), now);
        if (outcome === 'no_place') noPlace++;
        if (outcome === 'added' || outcome === 'refreshed') result[outcome]++;
        else result.skipped++;
      }
      if (noPlace) {
        result.message = `${noPlace} ${noPlace === 1 ? 'job names' : 'jobs name'} a place NearFeeds does not know.`;
      }
      if (complete && jobs.length) {
        const gone = await this.prisma.listing.updateMany({
          where: {
            status: 'published',
            expiresAt: { gt: now },
            imported: {
              source: source.key,
              externalId: { notIn: jobs.map((j) => j.externalId.slice(0, 300)) },
            },
          },
          data: { status: 'closed', closedAt: now },
        });
        result.closed = gone.count;
      }
    } catch (error) {
      result.ok = false;
      result.message =
        error instanceof SourceError ? error.message : 'Something went wrong while importing.';
      if (!(error instanceof SourceError)) {
        this.logger.error({ err: error, source: source.key }, 'Job import source failed');
      }
    }
    return result;
  }

  private async store(
    source: JobSource,
    target: Target,
    job: SourceJob,
    now: Date,
  ): Promise<'added' | 'refreshed' | 'skipped' | 'no_place'> {
    const keepUntil = new Date(now.getTime() + JOB_IMPORT_KEEP_DAYS * DAY_MS);
    const expiresAt = job.expiresAt && job.expiresAt < keepUntil ? job.expiresAt : keepUntil;
    const existing = await this.prisma.importedJob.findUnique({
      where: { source_externalId: { source: source.key, externalId: job.externalId } },
      select: { listingId: true, listing: { select: { status: true } } },
    });
    // A job a moderator paused, declined or removed stays that way.
    if (existing && !['published', 'closed'].includes(existing.listing.status)) return 'skipped';

    const branchId = job.remote ? null : await this.branchFor(target.organizationId, job);
    if (!job.remote && !branchId) return 'no_place';

    const listing = {
      title: job.title,
      description: job.description,
      branchId,
      categoryId: target.categories.get(job.category) ?? target.categories.get('other') ?? null,
      status: 'published' as const,
      closedAt: null,
      publishedAt: job.publishedAt && job.publishedAt < now ? job.publishedAt : now,
      expiresAt,
    };
    const posting = {
      employmentType: job.employmentType,
      workMode: job.remote ? ('remote' as const) : ('on_site' as const),
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      currency: job.currency ?? currencyForCountry(job.country),
      remoteCountryCode: job.remote ? job.remoteCountry : null,
    };
    const origin = {
      sourceName: source.name,
      companyName: job.company,
      applyUrl: job.applyUrl,
      lastSeenAt: now,
    };
    if (existing) {
      // Without a date from the source, keep the day it first appeared here.
      const { publishedAt, ...rest } = listing;
      await this.prisma.listing.update({
        where: { id: existing.listingId },
        data: {
          ...rest,
          ...(job.publishedAt ? { publishedAt } : {}),
          job: { update: posting },
          imported: { update: origin },
        },
      });
      return 'refreshed';
    }
    await this.prisma.listing.create({
      data: {
        ...listing,
        sectorId: target.sectorId,
        organizationId: target.organizationId,
        createdById: target.createdById,
        job: { create: posting },
        imported: { create: { source: source.key, externalId: job.externalId, ...origin } },
      },
    });
    return 'added';
  }

  /** The workplace: the exact point if the source gave one, else the centre of the town it names. */
  private async branchFor(organizationId: string, job: SourceJob): Promise<string | null> {
    const town = await this.findTown(job);
    if (!town && !job.point) return null;
    const at = job.point ?? town!;
    const name = job.point
      ? `${town?.name ?? 'Workplace'} (${at.lat.toFixed(4)}, ${at.lng.toFixed(4)})`
      : `${town!.name}, ${town!.district}, ${job.country}`;
    const found = await this.prisma.branch.findFirst({
      where: { organizationId, name, isActive: true },
      select: { id: true },
    });
    if (found) return found.id;
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO geo.locations (point, municipality, district, province, country_code, source)
        VALUES (ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326)::geography,
                ${town?.name ?? null}, ${town?.district ?? null}, ${town?.province ?? null},
                ${job.country}, 'map_pin'::geo."LocationSource")
        RETURNING id::text`;
      const branch = await tx.branch.create({
        data: { organizationId, name, locationId: rows[0]!.id },
        select: { id: true },
      });
      return branch.id;
    });
  }

  /** "Thamel, Kathmandu, Nepal": the first part that is a known town or district wins. */
  private async findTown(job: SourceJob) {
    const parts = job.place
      .split(/[,;/|()]/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 6);
    for (const part of parts) {
      const rows = await this.prisma.$queryRaw<
        { name: string; district: string; province: string; lat: number; lng: number }[]
      >`
        SELECT name, district, province,
               ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng
        FROM geo.localities
        WHERE country_code = ${job.country}
          AND (lower(name) = ${part} OR lower(district) = ${part}
               OR ${part} = ANY (regexp_split_to_array(lower(name), '\\s*[()]\\s*')))
        ORDER BY (lower(district) = ${part} AND lower(name) <> ${part}), sort_order
        LIMIT 1`;
      if (rows[0]) return rows[0];
    }
    return null;
  }
}
