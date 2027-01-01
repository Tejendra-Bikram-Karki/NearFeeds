import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  BILLING_RULES,
  countryName,
  DISCOVERY_ELIGIBLE_LIMIT,
  RADIUS_EXPANSION_THRESHOLD,
  RADIUS_STOPS_KM,
  RATE_LIMITS,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type {
  candidateDiscoverySchema,
  jobDiscoverySchema,
  mapBoundsSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { badRequest, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { SettingsService } from '../platform/settings.service';
import {
  bandOf,
  type CandidateFacts,
  highestEducation,
  type JobFacts,
  roundedKm,
  scoreMatch,
} from '../matching/scorer';
import { totalExperienceMonths } from '../talent/candidate.service';

type JobQuery = z.output<typeof jobDiscoverySchema>;
type CandidateQuery = z.output<typeof candidateDiscoverySchema>;
const REMOTE_JOBS_SHOWN = 20;
type Point = { lat: number; lng: number };

const point = (p: Point) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography`;

export const JOB_CARD_SELECT = {
  id: true,
  title: true,
  publishedAt: true,
  expiresAt: true,
  promotionTier: true,
  promotedUntil: true,
  categoryId: true,
  category: { select: { id: true, name: true } },
  organization: { select: { id: true, name: true, slug: true, verification: true } },
  branch: {
    select: { name: true, location: { select: { municipality: true, district: true } } },
  },
  imported: { select: { companyName: true, sourceName: true } },
  job: {
    select: {
      employmentType: true,
      workMode: true,
      salaryMin: true,
      salaryMax: true,
      currency: true,
      salaryVisible: true,
      minExperienceYears: true,
      educationLevel: true,
      remoteCountryCode: true,
      remoteDistrict: true,
      remoteProvince: true,
      skills: { select: { skillId: true, isRequired: true } },
    },
  },
} as const satisfies Prisma.ListingSelect;
export type JobCardRow = Prisma.ListingGetPayload<{ select: typeof JOB_CARD_SELECT }>;

function jobFacts(row: JobCardRow): JobFacts {
  const j = row.job!;
  return {
    requiredSkillIds: j.skills.filter((s) => s.isRequired).map((s) => s.skillId),
    preferredSkillIds: j.skills.filter((s) => !s.isRequired).map((s) => s.skillId),
    minExperienceYears: j.minExperienceYears,
    salaryMin: j.salaryMin,
    salaryMax: j.salaryMax,
    currency: j.currency,
    categoryId: row.categoryId,
    educationLevel: j.educationLevel,
    isRemote: j.workMode === 'remote',
  };
}

/** Imported jobs show the real employer, not the organization that holds them. */
export function withImportedEmployer<T extends { name: string }>(
  organization: T,
  imported: { companyName: string } | null,
): T {
  return imported ? { ...organization, name: imported.companyName } : organization;
}

export function jobCard(
  row: JobCardRow,
  meters: number | null,
  match: ReturnType<typeof scoreMatch> | null,
) {
  const j = row.job!;
  return {
    id: row.id,
    title: row.title,
    publishedAt: row.publishedAt,
    expiresAt: row.expiresAt,
    category: row.category,
    organization: withImportedEmployer(row.organization, row.imported),
    /** Where an imported job came from, credited on the card. */
    sourceName: row.imported?.sourceName ?? null,
    area: row.branch
      ? [...new Set([row.branch.location.municipality, row.branch.location.district])]
          .filter(Boolean)
          .join(', ') || null
      : remoteArea(j.remoteDistrict, j.remoteProvince, j.remoteCountryCode),
    employmentType: j.employmentType,
    workMode: j.workMode,
    salaryMin: j.salaryVisible ? j.salaryMin : null,
    salaryMax: j.salaryVisible ? j.salaryMax : null,
    currency: j.currency,
    // Workplaces are business addresses, so job distances keep one decimal.
    distanceKm: meters === null ? null : Math.round(meters / 100) / 10,
    match: match ? { score: match.score, reasons: match.reasons, missing: match.missing } : null,
    /** A paid or staff boost that is running now. */
    boost:
      row.promotedUntil && row.promotedUntil > new Date()
        ? (row.promotionTier ?? 'featured')
        : null,
  };
}

/** "Anywhere", "Anywhere in Germany", "Bavaria, Germany"... for remote jobs. */
export function remoteArea(
  district: string | null,
  province: string | null,
  countryCode: string | null,
): string {
  const country = countryCode ? countryName(countryCode) : null;
  const parts = [district, province].filter(Boolean);
  if (!parts.length) return country ? `Anywhere in ${country}` : 'Anywhere';
  return [...parts, country].filter(Boolean).join(', ');
}

/** Search origin and radius stops beyond the current one. */
function nextStops(radiusKm: number): number[] {
  return RADIUS_STOPS_KM.filter((s) => s > radiusKm).slice(0, 2);
}

/**
 * Location discovery (architecture section 8): PostGIS picks the nearest
 * eligible rows inside the radius, then the scorer ranks and explains them.
 */
@Injectable()
export class DiscoveryService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly rateLimits: RateLimitService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** A requested radius, no farther than the admin's search limit. */
  private async withinLimit(radiusKm: number): Promise<number> {
    return Math.min(radiusKm, await this.settings.maxSearchRadiusKm());
  }

  /** What matching knows about a user's profile, or null without one. */
  async candidateFacts(userId: string): Promise<
    | (CandidateFacts & {
        profileId: string;
        locationId: string | null;
        district: string | null;
        countryCode: string | null;
      })
    | null
  > {
    const p = await this.prisma.candidateProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        locationId: true,
        location: { select: { district: true, countryCode: true } },
        expectedSalaryMin: true,
        expectedSalaryMax: true,
        salaryCurrency: true,
        availability: true,
        skills: { select: { skillId: true } },
        categories: { select: { categoryId: true } },
        experiences: { select: { startDate: true, endDate: true } },
        educations: { select: { level: true } },
      },
    });
    if (!p) return null;
    return {
      profileId: p.id,
      locationId: p.locationId,
      district: p.location?.district ?? null,
      countryCode: p.location?.countryCode ?? null,
      skillIds: new Set(p.skills.map((s) => s.skillId)),
      totalExperienceMonths: totalExperienceMonths(p.experiences),
      hasExperienceEntries: p.experiences.length > 0,
      expectedSalaryMin: p.expectedSalaryMin,
      expectedSalaryMax: p.expectedSalaryMax,
      salaryCurrency: p.salaryCurrency,
      categoryIds: new Set(p.categories.map((c) => c.categoryId)),
      highestEducation: highestEducation(p.educations.map((e) => e.level)),
      availability: p.availability,
    };
  }

  private async locationPoint(locationId: string, display = false): Promise<Point> {
    const rows = await this.prisma.$queryRaw<Point[]>`
      SELECT ST_Y(p::geometry) AS lat, ST_X(p::geometry) AS lng
      FROM (SELECT CASE WHEN ${display} THEN display_point ELSE point END AS p
            FROM geo.locations WHERE id = ${locationId}::uuid) x`;
    if (!rows[0]) throw notFound('Location not found.');
    return rows[0];
  }

  // --- Jobs near a place ----------------------------------------------------

  async discoverJobs(input: JobQuery, userId: string | null, meta: RequestMeta) {
    // Custom distances stop at the limit an admin set.
    const query = { ...input, radiusKm: await this.withinLimit(input.radiusKm) };
    await this.rateLimits.consume(
      'discovery:ip',
      meta.ip ?? 'unknown',
      RATE_LIMITS.DISCOVERY_PER_IP,
    );
    const facts = userId ? await this.candidateFacts(userId) : null;

    let origin: Point;
    if (query.origin === 'profile') {
      if (!facts?.locationId)
        throw badRequest('Set your location on your profile first, or pick a place.');
      origin = await this.locationPoint(facts.locationId);
    } else {
      origin = query.origin;
    }

    const radiusM = query.radiusKm * 1000;
    const filters: Prisma.Sql[] = [
      Prisma.sql`l.status = 'published'`,
      Prisma.sql`l.expires_at > now()`,
      Prisma.sql`o.status = 'active'`,
    ];
    if (query.q) {
      filters.push(
        Prisma.sql`(l.search @@ plainto_tsquery('simple', ${query.q}) OR l.title ILIKE ${`%${query.q}%`})`,
      );
    }
    if (query.categoryId) filters.push(Prisma.sql`l.category_id = ${query.categoryId}::uuid`);
    if (query.employmentTypes.length) {
      filters.push(Prisma.sql`j.employment_type::text IN (${Prisma.join(query.employmentTypes)})`);
    }
    if (query.minSalary !== undefined) {
      filters.push(
        Prisma.sql`j.salary_visible AND COALESCE(j.salary_max, j.salary_min) >= ${query.minSalary}`,
      );
    }
    if (facts) {
      filters.push(Prisma.sql`NOT EXISTS (
        SELECT 1 FROM talent.employer_blocks eb
        WHERE eb.profile_id = ${facts.profileId}::uuid AND eb.organization_id = l.organization_id)`);
    }
    const modes = query.workModes.length ? query.workModes : ['on_site', 'hybrid'];
    // Premium jobs (a paid boost) reach people farther away than the chosen radius.
    const premium = await this.settings.premiumEnabled();
    const reachM = premium ? radiusM * BILLING_RULES.premiumReachMultiplier : radiusM;
    // Kept out of `where`, which the radius-expansion counts reuse over a wider ring.
    const inReach = premium
      ? Prisma.sql`(near.m <= ${radiusM} OR (l.promotion_tier = 'premium' AND l.promoted_until > now()))`
      : Prisma.sql`TRUE`;
    const where = Prisma.join(filters, ' AND ');

    // Start from the places in range (GiST index), then their branches and open
    // jobs. Measured on 120k jobs: ~60 ms instead of ~500 ms for the planner's
    // default of scanning every job and checking distance last.
    const eligible = await this.prisma.$queryRaw<
      { id: string; m: number; lat: number; lng: number }[]
    >`
      WITH near AS MATERIALIZED (
        SELECT id, point, ST_Distance(point, ${point(origin)}) AS m
        FROM geo.locations
        WHERE ST_DWithin(point, ${point(origin)}, ${reachM})
      )
      SELECT l.id::text AS id, near.m,
             ST_Y(near.point::geometry) AS lat, ST_X(near.point::geometry) AS lng
      FROM near
      JOIN org.branches b ON b.location_id = near.id AND b.is_active
      JOIN market.listings l ON l.branch_id = b.id
      JOIN jobs.job_postings j ON j.listing_id = l.id
      JOIN org.organizations o ON o.id = l.organization_id
      WHERE ${where}
        AND ${inReach}
        AND j.work_mode::text IN (${Prisma.join(modes)})
      ORDER BY near.m, l.id
      LIMIT ${DISCOVERY_ELIGIBLE_LIMIT}`;

    const rows = await this.prisma.listing.findMany({
      where: { id: { in: eligible.map((e) => e.id) } },
      select: JOB_CARD_SELECT,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const scored = eligible.flatMap(({ id, m, lat, lng }) => {
      const row = byId.get(id);
      if (!row) return [];
      const match = facts
        ? scoreMatch(facts, jobFacts(row), { meters: Number(m), radiusMeters: radiusM })
        : null;
      return [{ row, meters: Number(m), match, workplace: { lat, lng } }];
    });

    if (query.sort === 'newest' || query.sort === 'oldest') {
      const dir = query.sort === 'newest' ? -1 : 1;
      scored.sort(
        (a, b) =>
          dir * ((a.row.publishedAt?.getTime() ?? 0) - (b.row.publishedAt?.getTime() ?? 0)) ||
          a.meters - b.meters,
      );
    } else if (query.sort === 'best' && facts) {
      scored.sort(
        (a, b) =>
          bandOf(a.match!.score, a.meters, radiusM) - bandOf(b.match!.score, b.meters, radiusM) ||
          b.match!.score - a.match!.score ||
          a.meters - b.meters,
      );
    } // "nearest" and anonymous "best" keep distance order.
    if (premium) {
      // Boosted jobs go first, keeping the chosen order within each group (stable sort).
      const now = Date.now();
      const rank = (r: { promotionTier: string | null; promotedUntil: Date | null }) =>
        r.promotedUntil && r.promotedUntil.getTime() > now
          ? r.promotionTier === 'premium'
            ? 0
            : 1
          : 2;
      scored.sort((a, b) => rank(a.row) - rank(b.row));
    }

    const start = query.cursor ?? 0;
    const page = scored.slice(start, start + query.limit);
    const next = start + query.limit < scored.length ? start + query.limit : null;

    // Smart radius expansion: count what the next stops would add, never expand on our own.
    let expansion: { radiusKm: number; count: number }[] = [];
    const stops = nextStops(query.radiusKm);
    if (scored.length < RADIUS_EXPANSION_THRESHOLD && stops.length) {
      // One pass over the widest ring, counted per stop.
      const counts = await this.prisma.$queryRaw<{ km: number; n: bigint }[]>`
        WITH near AS MATERIALIZED (
          SELECT id, ST_Distance(point, ${point(origin)}) AS m
          FROM geo.locations
          WHERE ST_DWithin(point, ${point(origin)}, ${stops.at(-1)! * 1000})
        ), hits AS (
          SELECT near.m
          FROM near
          JOIN org.branches b ON b.location_id = near.id AND b.is_active
          JOIN market.listings l ON l.branch_id = b.id
          JOIN jobs.job_postings j ON j.listing_id = l.id
          JOIN org.organizations o ON o.id = l.organization_id
          WHERE ${where}
            AND j.work_mode::text IN (${Prisma.join(modes)})
        )
        SELECT s.km, (SELECT count(*) FROM hits WHERE hits.m <= s.km * 1000) AS n
        FROM unnest(${stops}::int[]) AS s(km)
        ORDER BY s.km`;
      expansion = stops.map((km) => ({
        radiusKm: km,
        count: Number(counts.find((c) => Number(c.km) === km)?.n ?? 0),
      }));
    }

    const remote = start === 0 ? await this.remoteJobs(query, facts) : [];

    return {
      data: page.map((s) => ({ ...jobCard(s.row, s.meters, s.match), workplace: s.workplace })),
      meta: {
        total: scored.length,
        nextCursor: next,
        radiusKm: query.radiusKm,
        expansion,
        remote,
        signedIn: Boolean(userId),
        hasProfile: Boolean(facts),
      },
    };
  }

  /** Remote jobs open to the searcher's area, shown in their own section. */
  private async remoteJobs(
    query: JobQuery,
    facts:
      | (CandidateFacts & {
          profileId: string;
          district: string | null;
          countryCode: string | null;
        })
      | null,
  ) {
    const where: Prisma.ListingWhereInput = {
      status: 'published',
      expiresAt: { gt: new Date() },
      organization: {
        status: 'active',
        ...(facts ? { blockedBy: { none: { profileId: facts.profileId } } } : {}),
      },
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' as const } } : {}),
      job: {
        workMode: 'remote',
        ...(query.employmentTypes.length ? { employmentType: { in: query.employmentTypes } } : {}),
        // Open to everyone, or to the searcher's country (and district, if narrowed).
        ...(facts
          ? {
              AND: [
                facts.countryCode
                  ? {
                      OR: [{ remoteCountryCode: null }, { remoteCountryCode: facts.countryCode }],
                    }
                  : { remoteCountryCode: null },
                facts.district
                  ? { OR: [{ remoteDistrict: null }, { remoteDistrict: facts.district }] }
                  : { remoteDistrict: null },
              ],
            }
          : {}),
      },
    };
    // Employers on NearFeeds come first; imported jobs fill what is left.
    const pick = (extra: Prisma.ListingWhereInput, take: number) =>
      this.prisma.listing.findMany({
        where: { ...where, ...extra },
        select: JOB_CARD_SELECT,
        orderBy: { publishedAt: 'desc' },
        take,
      });
    const own = await pick({ imported: null }, REMOTE_JOBS_SHOWN);
    const rest = REMOTE_JOBS_SHOWN - own.length;
    const rows = rest > 0 ? [...own, ...(await pick({ imported: { isNot: null } }, rest))] : own;
    return rows.map((r) => jobCard(r, null, facts ? scoreMatch(facts, jobFacts(r), null) : null));
  }

  /** An organization's live jobs, newest first (public company page). */
  async organizationJobs(slug: string) {
    const rows = await this.prisma.listing.findMany({
      where: {
        status: 'published',
        expiresAt: { gt: new Date() },
        organization: { slug, status: 'active' },
        job: { isNot: null },
      },
      select: JOB_CARD_SELECT,
      orderBy: { publishedAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => jobCard(r, null, null));
  }

  /** Live job pins inside the map's view. */
  async mapJobs(bounds: z.output<typeof mapBoundsSchema>, meta: RequestMeta) {
    await this.rateLimits.consume(
      'discovery:ip',
      meta.ip ?? 'unknown',
      RATE_LIMITS.DISCOVERY_PER_IP,
    );
    return this.prisma.$queryRaw<
      { id: string; title: string; organization: string; lat: number; lng: number }[]
    >`
      SELECT l.id::text AS id, l.title, COALESCE(ij.company_name, o.name) AS organization,
             ST_Y(loc.point::geometry) AS lat, ST_X(loc.point::geometry) AS lng
      FROM market.listings l
      JOIN jobs.job_postings j ON j.listing_id = l.id
      JOIN org.organizations o ON o.id = l.organization_id AND o.status = 'active'
      JOIN org.branches b ON b.id = l.branch_id AND b.is_active
      JOIN geo.locations loc ON loc.id = b.location_id
      LEFT JOIN jobs.imported_jobs ij ON ij.listing_id = l.id
      WHERE l.status = 'published' AND l.expires_at > now()
        AND ST_Intersects(loc.point,
          ST_MakeEnvelope(${bounds.west}, ${bounds.south}, ${bounds.east}, ${bounds.north}, 4326)::geography)
      ORDER BY l.published_at DESC
      LIMIT 500`;
  }

  /** The signed-in candidate's match for one job. */
  async matchForJob(jobId: string, userId: string) {
    const facts = await this.candidateFacts(userId);
    if (!facts) return null;
    const row = await this.prisma.listing.findFirst({
      where: { id: jobId, status: 'published', job: { isNot: null } },
      select: {
        ...JOB_CARD_SELECT,
        branchId: true,
        branch: {
          select: {
            name: true,
            locationId: true,
            location: { select: { municipality: true, district: true } },
          },
        },
      },
    });
    if (!row) throw notFound('This job is not available.');
    let distance: { meters: number; radiusMeters: number } | null = null;
    if (row.branch && facts.locationId) {
      const rows = await this.prisma.$queryRaw<{ m: number }[]>`
        SELECT ST_Distance(a.point, b.point) AS m FROM geo.locations a, geo.locations b
        WHERE a.id = ${facts.locationId}::uuid AND b.id = ${row.branch.locationId}::uuid`;
      const profile = await this.prisma.candidateProfile.findUnique({
        where: { id: facts.profileId },
        select: { preferredRadiusKm: true },
      });
      distance = {
        meters: Number(rows[0]?.m ?? 0),
        radiusMeters: (profile?.preferredRadiusKm ?? 10) * 1000,
      };
    }
    const result = scoreMatch(facts, jobFacts(row), distance);
    return {
      ...result,
      distanceKm: distance ? Math.round(distance.meters / 100) / 10 : null,
      missingLocation: !facts.locationId,
    };
  }

  // --- Candidates near a branch (employers) ----------------------------------

  async discoverCandidates(
    orgId: string,
    input: CandidateQuery,
    userId: string,
    meta: RequestMeta,
  ) {
    const query = { ...input, radiusKm: await this.withinLimit(input.radiusKm) };
    await this.rateLimits.consume(
      'discovery:candidates',
      orgId,
      RATE_LIMITS.CANDIDATE_DISCOVERY_PER_ORG,
    );
    const branch = await this.prisma.branch.findFirst({
      where: { id: query.branchId, organizationId: orgId },
      select: { locationId: true },
    });
    if (!branch) throw badRequest('Choose a branch of this organization.');
    const origin = await this.locationPoint(branch.locationId);

    let jobRow: JobCardRow | null = null;
    if (query.jobId) {
      jobRow = await this.prisma.listing.findFirst({
        where: { id: query.jobId, organizationId: orgId, job: { isNot: null } },
        select: JOB_CARD_SELECT,
      });
      if (!jobRow) throw badRequest('Choose a job of this organization.');
    }

    const radiusM = query.radiusKm * 1000;
    const skillFilter = query.skills.length
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM talent.candidate_skills cs JOIN taxonomy.skills s ON s.id = cs.skill_id
          WHERE cs.profile_id = p.id AND s.name IN (${Prisma.join(query.skills)}))`
      : Prisma.empty;

    // Distances use the ~500 m snapped display point, never the exact one.
    // Places in range first (GiST index), then the profiles there.
    const eligible = await this.prisma.$queryRaw<{ id: string; m: number }[]>`
      WITH near AS MATERIALIZED (
        SELECT id, ST_Distance(display_point, ${point(origin)}) AS m
        FROM geo.locations
        WHERE display_point IS NOT NULL
          AND ST_DWithin(display_point, ${point(origin)}, ${radiusM})
      )
      SELECT p.id::text AS id, near.m
      FROM near
      JOIN talent.candidate_profiles p ON p.location_id = near.id
      JOIN identity.users u ON u.id = p.user_id AND u.status = 'active'
      WHERE p.visibility IN ('employer_discoverable', 'public')
        AND NOT p.is_paused
        AND NOT EXISTS (SELECT 1 FROM talent.employer_blocks eb
                        WHERE eb.profile_id = p.id AND eb.organization_id = ${orgId}::uuid)
        ${skillFilter}
      ORDER BY near.m, p.id
      LIMIT ${DISCOVERY_ELIGIBLE_LIMIT}`;

    const profiles = await this.prisma.candidateProfile.findMany({
      where: { id: { in: eligible.map((e) => e.id) } },
      select: {
        id: true,
        headline: true,
        availability: true,
        expectedSalaryMin: true,
        expectedSalaryMax: true,
        salaryCurrency: true,
        user: { select: { fullName: true } },
        location: { select: { municipality: true, district: true } },
        skills: { select: { skillId: true, skill: { select: { name: true } } } },
        categories: { select: { categoryId: true } },
        experiences: { select: { startDate: true, endDate: true } },
        educations: { select: { level: true } },
      },
    });
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const results = eligible.flatMap(({ id, m }) => {
      const p = byId.get(id);
      if (!p) return [];
      const months = totalExperienceMonths(p.experiences);
      const match = jobRow
        ? scoreMatch(
            {
              skillIds: new Set(p.skills.map((s) => s.skillId)),
              totalExperienceMonths: months,
              hasExperienceEntries: p.experiences.length > 0,
              expectedSalaryMin: p.expectedSalaryMin,
              expectedSalaryMax: p.expectedSalaryMax,
              salaryCurrency: p.salaryCurrency,
              categoryIds: new Set(p.categories.map((c) => c.categoryId)),
              highestEducation: highestEducation(p.educations.map((e) => e.level)),
              availability: p.availability,
            },
            jobFacts(jobRow),
            { meters: Number(m), radiusMeters: radiusM },
          )
        : null;
      return [
        {
          meters: Number(m),
          match,
          card: {
            id: p.id,
            fullName: p.user.fullName,
            headline: p.headline,
            area:
              [p.location?.municipality, p.location?.district].filter(Boolean).join(', ') || null,
            distanceKm: roundedKm(Number(m)),
            totalExperienceMonths: months,
            availability: p.availability,
            skills: p.skills
              .map((s) => s.skill.name)
              .sort()
              .slice(0, 8),
            match: match ? { score: match.score, reasons: match.reasons } : null,
          },
        },
      ];
    });
    if (jobRow) {
      results.sort(
        (a, b) =>
          bandOf(a.match!.score, a.meters, radiusM) - bandOf(b.match!.score, b.meters, radiusM) ||
          b.match!.score - a.match!.score ||
          a.meters - b.meters,
      );
    }

    await this.audit.record(
      {
        action: AUDIT_ACTIONS.ORG_CANDIDATE_SEARCHED,
        actorUserId: userId,
        organizationId: orgId,
        targetType: 'branch',
        targetId: query.branchId,
        metadata: {
          radiusKm: query.radiusKm,
          jobId: query.jobId,
          skills: query.skills,
          results: results.length,
        },
      },
      meta,
    );

    const start = query.cursor ?? 0;
    return {
      data: results.slice(start, start + query.limit).map((r) => r.card),
      meta: {
        total: results.length,
        nextCursor: start + query.limit < results.length ? start + query.limit : null,
      },
    };
  }

  /** A discoverable candidate's profile for an employer. Contact details stay hidden (Q5). */
  async candidateForOrg(orgId: string, profileId: string, userId: string, meta: RequestMeta) {
    await this.rateLimits.consume('candidate:view', orgId, RATE_LIMITS.CANDIDATE_VIEW_PER_ORG);
    const p = await this.prisma.candidateProfile.findFirst({
      where: {
        id: profileId,
        visibility: { in: ['employer_discoverable', 'public'] },
        isPaused: false,
        user: { status: 'active' },
        blocks: { none: { organizationId: orgId } },
      },
      select: {
        id: true,
        headline: true,
        summary: true,
        availability: true,
        employmentTypes: true,
        workModes: true,
        expectedSalaryMin: true,
        expectedSalaryMax: true,
        salaryCurrency: true,
        user: { select: { fullName: true } },
        location: { select: { municipality: true, district: true } },
        experiences: {
          select: {
            id: true,
            title: true,
            companyName: true,
            startDate: true,
            endDate: true,
            description: true,
          },
          orderBy: { startDate: 'desc' },
        },
        educations: {
          select: { id: true, level: true, institution: true, fieldOfStudy: true, endYear: true },
        },
        skills: { select: { years: true, skill: { select: { id: true, name: true } } } },
        languages: {
          select: { proficiency: true, language: { select: { code: true, name: true } } },
        },
      },
    });
    if (!p) throw notFound('This candidate is not available.');
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.ORG_CANDIDATE_VIEWED,
        actorUserId: userId,
        organizationId: orgId,
        targetType: 'candidate_profile',
        targetId: p.id,
      },
      meta,
    );
    const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
    return {
      id: p.id,
      fullName: p.user.fullName,
      headline: p.headline,
      summary: p.summary,
      area: [p.location?.municipality, p.location?.district].filter(Boolean).join(', ') || null,
      availability: p.availability,
      employmentTypes: p.employmentTypes,
      workModes: p.workModes,
      expectedSalaryMin: p.expectedSalaryMin,
      expectedSalaryMax: p.expectedSalaryMax,
      salaryCurrency: p.salaryCurrency,
      totalExperienceMonths: totalExperienceMonths(p.experiences),
      experiences: p.experiences.map((e) => ({
        ...e,
        startDate: day(e.startDate),
        endDate: day(e.endDate),
      })),
      educations: p.educations,
      skills: p.skills.map((s) => ({ ...s.skill, years: s.years })),
      languages: p.languages.map((l) => ({ ...l.language, proficiency: l.proficiency })),
      contactNote: 'Contact details are shared when the candidate applies to one of your jobs.',
    };
  }
}
