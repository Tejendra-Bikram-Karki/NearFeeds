import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type { LocationInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { LOCATION_SUMMARY_SELECT, LocationService } from '../geo/location.service';
import { PRISMA } from '../infrastructure/database.module';
import { profileCompleteness } from './completeness';

const PROFILE_INCLUDE = {
  location: { select: LOCATION_SUMMARY_SELECT },
  resume: {
    select: { id: true, fileName: true, sizeBytes: true, contentType: true, uploadedAt: true },
  },
  experiences: { orderBy: [{ startDate: 'desc' }] },
  educations: { orderBy: [{ endYear: { sort: 'desc', nulls: 'first' } }] },
  skills: { include: { skill: { select: { id: true, name: true } } } },
  languages: { include: { language: { select: { code: true, name: true } } } },
  user: { select: { fullName: true, email: true, phone: true } },
  categories: { include: { category: { select: { id: true, name: true } } } },
} as const satisfies Prisma.CandidateProfileInclude;

type FullProfile = Prisma.CandidateProfileGetPayload<{ include: typeof PROFILE_INCLUDE }>;

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function shape(p: FullProfile) {
  const { user, skills, languages, experiences, categories, ...rest } = p;
  return {
    ...rest,
    categories: categories.map((c) => c.category),
    dateOfBirth: isoDay(p.dateOfBirth),
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    experiences: experiences.map((e) => ({
      ...e,
      startDate: isoDay(e.startDate),
      endDate: isoDay(e.endDate),
    })),
    skills: skills
      .map((s) => ({ id: s.skill.id, name: s.skill.name, years: s.years }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    languages: languages.map((l) => ({
      code: l.language.code,
      name: l.language.name,
      proficiency: l.proficiency,
    })),
    completeness: profileCompleteness({
      headline: p.headline,
      summary: p.summary,
      locationId: p.locationId,
      experiences: experiences.length,
      educations: p.educations.length,
      skills: skills.length,
      languages: languages.length,
      employmentTypes: p.employmentTypes,
      expectedSalaryMin: p.expectedSalaryMin,
      expectedSalaryMax: p.expectedSalaryMax,
      resumeDocumentId: p.resumeDocumentId,
    }),
  };
}

/** Months of experience, merging overlapping periods. */
export function totalExperienceMonths(
  periods: { startDate: Date; endDate: Date | null }[],
  now = new Date(),
): number {
  const ranges = periods
    .map((p) => [p.startDate.getTime(), (p.endDate ?? now).getTime()] as const)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let current: [number, number] | null = null;
  for (const [start, end] of ranges) {
    if (!current || start > current[1]) {
      if (current) total += current[1] - current[0];
      current = [start, end];
    } else {
      current[1] = Math.max(current[1], end);
    }
  }
  if (current) total += current[1] - current[0];
  return Math.round(total / (1000 * 60 * 60 * 24 * 30.44));
}

/**
 * The candidate's own profile. One profile per user, never copied per
 * employer. Employers will read it only through the visibility rules (M4).
 */
@Injectable()
export class CandidateService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly locations: LocationService,
    private readonly audit: AuditService,
  ) {}

  private async profileId(userId: string): Promise<string> {
    const existing = await this.prisma.candidateProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (existing) return existing.id;
    const created = await this.prisma.candidateProfile.upsert({
      where: { userId },
      create: { userId },
      update: {},
      select: { id: true },
    });
    return created.id;
  }

  async get(userId: string) {
    await this.profileId(userId);
    const profile = await this.prisma.candidateProfile.findUniqueOrThrow({
      where: { userId },
      include: PROFILE_INCLUDE,
    });
    const result = shape(profile);
    return {
      ...result,
      totalExperienceMonths: totalExperienceMonths(profile.experiences),
    };
  }

  async update(
    userId: string,
    input: {
      headline?: string | undefined;
      summary?: string | undefined;
      expectedSalaryMin?: number | undefined;
      expectedSalaryMax?: number | undefined;
      salaryCurrency?: string | undefined;
      availability: Prisma.CandidateProfileUpdateInput['availability'];
      employmentTypes: Prisma.CandidateProfileUpdateInput['employmentTypes'];
      workModes: Prisma.CandidateProfileUpdateInput['workModes'];
      preferredRadiusKm: number;
      gender?: Prisma.CandidateProfileUpdateInput['gender'] | undefined;
      dateOfBirth?: string | undefined;
    },
  ) {
    await this.profileId(userId);
    await this.prisma.candidateProfile.update({
      where: { userId },
      data: {
        headline: input.headline ?? null,
        summary: input.summary ?? null,
        expectedSalaryMin: input.expectedSalaryMin ?? null,
        expectedSalaryMax: input.expectedSalaryMax ?? null,
        ...(input.salaryCurrency ? { salaryCurrency: input.salaryCurrency } : {}),
        availability: input.availability,
        employmentTypes: input.employmentTypes,
        workModes: input.workModes,
        preferredRadiusKm: input.preferredRadiusKm,
        gender: input.gender ?? null,
        dateOfBirth: input.dateOfBirth ? toDate(input.dateOfBirth) : null,
      },
    });
    return this.get(userId);
  }

  async setVisibility(
    userId: string,
    input: {
      visibility: 'private' | 'employer_discoverable' | 'public';
      isPaused: boolean;
      hideContact: boolean;
    },
    meta: RequestMeta,
  ) {
    await this.profileId(userId);
    const before = await this.prisma.candidateProfile.findUniqueOrThrow({ where: { userId } });
    if (input.visibility !== 'private' && !before.locationId) {
      throw badRequest('Set your discovery location before employers can find you.');
    }
    await this.prisma.candidateProfile.update({ where: { userId }, data: input });
    if (
      before.visibility !== input.visibility ||
      before.isPaused !== input.isPaused ||
      before.hideContact !== input.hideContact
    ) {
      this.audit.recordQuietly(
        {
          action: AUDIT_ACTIONS.CANDIDATE_VISIBILITY_CHANGED,
          actorUserId: userId,
          targetType: 'candidate_profile',
          targetId: before.id,
          metadata: {
            from: {
              visibility: before.visibility,
              isPaused: before.isPaused,
              hideContact: before.hideContact,
            },
            to: input,
          },
        },
        meta,
      );
    }
    return this.get(userId);
  }

  /** The candidate chooses their discovery location; we never track it. */
  async setLocation(userId: string, location: LocationInput) {
    await this.profileId(userId);
    const before = await this.prisma.candidateProfile.findUniqueOrThrow({ where: { userId } });
    await this.prisma.$transaction(async (tx) => {
      const locationId = await this.locations.create(location, { snap: true }, tx);
      await tx.candidateProfile.update({ where: { userId }, data: { locationId } });
      if (before.locationId) await this.locations.remove(before.locationId, tx);
    });
    return this.get(userId);
  }

  async clearLocation(userId: string) {
    const profile = await this.prisma.candidateProfile.findUnique({ where: { userId } });
    if (!profile?.locationId) return this.get(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.candidateProfile.update({
        where: { userId },
        // Without a location nobody can discover the profile.
        data: { locationId: null, visibility: 'private' },
      });
      await this.locations.remove(profile.locationId!, tx);
    });
    return this.get(userId);
  }

  async addExperience(userId: string, input: ExperienceInput) {
    const profileId = await this.profileId(userId);
    await this.prisma.experience.create({ data: { profileId, ...experienceData(input) } });
    return this.get(userId);
  }

  async updateExperience(userId: string, id: string, input: ExperienceInput) {
    const profileId = await this.profileId(userId);
    const updated = await this.prisma.experience.updateMany({
      where: { id, profileId },
      data: experienceData(input),
    });
    if (updated.count === 0) throw notFound('Experience not found.');
    return this.get(userId);
  }

  async removeExperience(userId: string, id: string) {
    const profileId = await this.profileId(userId);
    const removed = await this.prisma.experience.deleteMany({ where: { id, profileId } });
    if (removed.count === 0) throw notFound('Experience not found.');
    return this.get(userId);
  }

  async addEducation(userId: string, input: EducationInput) {
    const profileId = await this.profileId(userId);
    await this.prisma.education.create({ data: { profileId, ...educationData(input) } });
    return this.get(userId);
  }

  async updateEducation(userId: string, id: string, input: EducationInput) {
    const profileId = await this.profileId(userId);
    const updated = await this.prisma.education.updateMany({
      where: { id, profileId },
      data: educationData(input),
    });
    if (updated.count === 0) throw notFound('Education not found.');
    return this.get(userId);
  }

  async removeEducation(userId: string, id: string) {
    const profileId = await this.profileId(userId);
    const removed = await this.prisma.education.deleteMany({ where: { id, profileId } });
    if (removed.count === 0) throw notFound('Education not found.');
    return this.get(userId);
  }

  /** Replaces the skill list. Unknown skills are added to the taxonomy, unapproved. */
  async setSkills(userId: string, skills: { name: string; years?: number | undefined }[]) {
    const profileId = await this.profileId(userId);
    const byName = new Map<string, { name: string; years?: number | undefined }>();
    for (const s of skills) byName.set(s.name.toLowerCase(), s);
    await this.prisma.$transaction(async (tx) => {
      const rows: { skillId: string; years: number | null }[] = [];
      for (const s of byName.values()) {
        const skill = await tx.skill.upsert({
          where: { name: s.name },
          create: { name: s.name, isApproved: false },
          update: {},
          select: { id: true },
        });
        rows.push({ skillId: skill.id, years: s.years ?? null });
      }
      await tx.candidateSkill.deleteMany({ where: { profileId } });
      await tx.candidateSkill.createMany({ data: rows.map((r) => ({ profileId, ...r })) });
    });
    return this.get(userId);
  }

  async setCategories(userId: string, categoryIds: string[]) {
    const profileId = await this.profileId(userId);
    const unique = [...new Set(categoryIds)];
    const known = await this.prisma.category.count({
      where: { id: { in: unique }, isActive: true, sector: { slug: 'jobs' } },
    });
    if (known !== unique.length) throw badRequest('Choose categories from the list.');
    await this.prisma.$transaction([
      this.prisma.candidateCategory.deleteMany({ where: { profileId } }),
      this.prisma.candidateCategory.createMany({
        data: unique.map((categoryId) => ({ profileId, categoryId })),
      }),
    ]);
    return this.get(userId);
  }

  async setLanguages(
    userId: string,
    languages: { code: string; proficiency: 'basic' | 'conversational' | 'fluent' | 'native' }[],
  ) {
    const profileId = await this.profileId(userId);
    const unique = [...new Map(languages.map((l) => [l.code, l])).values()];
    const known = await this.prisma.language.count({
      where: { code: { in: unique.map((l) => l.code) } },
    });
    if (known !== unique.length) throw badRequest('Choose languages from the list.');
    await this.prisma.$transaction([
      this.prisma.candidateLanguage.deleteMany({ where: { profileId } }),
      this.prisma.candidateLanguage.createMany({
        data: unique.map((l) => ({ profileId, languageCode: l.code, proficiency: l.proficiency })),
      }),
    ]);
    return this.get(userId);
  }

  async setResume(userId: string, documentId: string | null) {
    await this.profileId(userId);
    if (documentId) {
      const doc = await this.prisma.document.findFirst({
        where: { id: documentId, ownerUserId: userId, kind: 'resume', status: 'ready' },
      });
      if (!doc) throw notFound('Resume not found. Upload it first.');
    }
    await this.prisma.candidateProfile.update({
      where: { userId },
      data: { resumeDocumentId: documentId },
    });
    return this.get(userId);
  }

  /**
   * The profile as an employer would see it: no date of birth or gender,
   * contact details only if not hidden, and the area (never coordinates).
   */
  async employerPreview(userId: string) {
    const p = await this.get(userId);
    return {
      fullName: p.fullName,
      headline: p.headline,
      summary: p.summary,
      area: p.location
        ? [p.location.municipality, p.location.district].filter(Boolean).join(', ') || null
        : null,
      availability: p.availability,
      employmentTypes: p.employmentTypes,
      workModes: p.workModes,
      expectedSalaryMin: p.expectedSalaryMin,
      expectedSalaryMax: p.expectedSalaryMax,
      salaryCurrency: p.salaryCurrency,
      totalExperienceMonths: p.totalExperienceMonths,
      experiences: p.experiences.map(({ profileId: _p, ...e }) => e),
      educations: p.educations.map(({ profileId: _p, ...e }) => e),
      skills: p.skills,
      languages: p.languages,
      hasResume: Boolean(p.resumeDocumentId),
      contact: p.hideContact ? null : { email: p.email, phone: p.phone },
      contactNote: p.hideContact
        ? 'Contact details are shared only after you apply or accept an invitation.'
        : null,
    };
  }

  /**
   * What an employer receives with an application: the employer view plus contact
   * details, which the candidate agrees to share by applying (Q5). Frozen on the
   * application so later profile edits do not change what was sent.
   */
  async applicationSnapshot(userId: string) {
    const p = await this.get(userId);
    const { contactNote: _note, ...preview } = await this.employerPreview(userId);
    return {
      ...preview,
      contact: { email: p.email, phone: p.phone },
      resume: p.resume ? { fileName: p.resume.fileName } : null,
      snapshotAt: new Date().toISOString(),
    };
  }

  /**
   * A public profile (visibility "public", not paused), for signed-in users.
   * Reduced: no contact details, salary or resume.
   */
  async publicProfile(profileId: string) {
    const p = await this.prisma.candidateProfile.findFirst({
      where: {
        id: profileId,
        visibility: 'public',
        isPaused: false,
        user: { status: 'active' },
      },
      include: PROFILE_INCLUDE,
    });
    if (!p) throw notFound('Profile not found.');
    const s = shape(p);
    return {
      id: s.id,
      fullName: s.fullName,
      headline: s.headline,
      summary: s.summary,
      area: s.location
        ? [s.location.municipality, s.location.district].filter(Boolean).join(', ')
        : null,
      experiences: s.experiences.map((e) => ({
        title: e.title,
        companyName: e.companyName,
        startDate: e.startDate,
        endDate: e.endDate,
      })),
      educations: s.educations.map((e) => ({
        level: e.level,
        institution: e.institution,
        fieldOfStudy: e.fieldOfStudy,
        endYear: e.endYear,
      })),
      skills: s.skills.map((k) => k.name),
      languages: s.languages.map((l) => l.name),
    };
  }

  async listBlocks(userId: string) {
    const profileId = await this.profileId(userId);
    const blocks = await this.prisma.employerBlock.findMany({
      where: { profileId },
      select: {
        createdAt: true,
        organization: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return blocks.map((b) => ({ ...b.organization, blockedAt: b.createdAt }));
  }

  async block(userId: string, organizationId: string) {
    const profileId = await this.profileId(userId);
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw notFound('Organization not found.');
    await this.prisma.employerBlock.upsert({
      where: { profileId_organizationId: { profileId, organizationId } },
      create: { profileId, organizationId },
      update: {},
    });
    return this.listBlocks(userId);
  }

  async unblock(userId: string, organizationId: string) {
    const profileId = await this.profileId(userId);
    await this.prisma.employerBlock.deleteMany({ where: { profileId, organizationId } });
    return this.listBlocks(userId);
  }
}

type ExperienceInput = {
  title: string;
  companyName: string;
  employmentType?:
    'full_time' | 'part_time' | 'contract' | 'temporary' | 'internship' | 'freelance' | undefined;
  location?: string | undefined;
  startDate: string;
  endDate?: string | undefined;
  description?: string | undefined;
};

function experienceData(input: ExperienceInput) {
  return {
    title: input.title,
    companyName: input.companyName,
    employmentType: input.employmentType ?? null,
    location: input.location ?? null,
    startDate: toDate(input.startDate),
    endDate: input.endDate ? toDate(input.endDate) : null,
    description: input.description ?? null,
  };
}

type EducationInput = {
  level:
    'below_see' | 'see' | 'plus_two' | 'diploma' | 'bachelor' | 'master' | 'doctorate' | 'other';
  institution: string;
  fieldOfStudy?: string | undefined;
  startYear?: number | undefined;
  endYear?: number | undefined;
  grade?: string | undefined;
};

function educationData(input: EducationInput) {
  return {
    level: input.level,
    institution: input.institution,
    fieldOfStudy: input.fieldOfStudy ?? null,
    startYear: input.startYear ?? null,
    endYear: input.endYear ?? null,
    grade: input.grade ?? null,
  };
}
