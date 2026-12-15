import { Inject, Injectable } from '@nestjs/common';
import { PEOPLE_SUGGEST_LIMIT } from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import { badRequest, notFound } from '../common/errors';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';

type PhotoKind = 'avatar' | 'cover';

/**
 * Member profiles as other people see them (like a LinkedIn profile page), plus
 * profile photos and cover images. Work history is shown to other members only
 * when the owner made their profile public.
 */
@Injectable()
export class PeopleService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
  ) {}

  /** Sets or clears my profile photo or cover. The old image is deleted. */
  async setPhoto(userId: string, kind: PhotoKind, documentId: string | null) {
    const column = kind === 'avatar' ? 'avatarDocumentId' : 'coverDocumentId';
    if (documentId) {
      const doc = await this.prisma.document.findFirst({
        where: { id: documentId, ownerUserId: userId, kind, status: 'ready' },
      });
      if (!doc) throw badRequest('Upload the image first, then save it.');
    }
    const before = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { avatarDocumentId: true, coverDocumentId: true },
    });
    const old = before[column];
    await this.prisma.user.update({ where: { id: userId }, data: { [column]: documentId } });
    if (old && old !== documentId) {
      const doc = await this.prisma.document.update({
        where: { id: old },
        data: { status: 'deleted', deletedAt: new Date() },
      });
      await this.storage.delete(doc.storageKey).catch(() => undefined);
    }
    return { [kind]: documentId };
  }

  /** Where the browser can load a profile image from. */
  async imageUrl(documentId: string) {
    const doc = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        status: 'ready',
        OR: [
          { kind: { in: ['avatar', 'cover'] } },
          // Post photos only while the post is up.
          { kind: 'post_image', postImage: { post: { status: 'published' } } },
        ],
      },
      select: { storageKey: true },
    });
    if (!doc) throw notFound('Image not found.');
    return this.storage.imageUrl(doc.storageKey);
  }

  async profile(viewerId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: { not: 'disabled' } },
      select: {
        id: true,
        fullName: true,
        createdAt: true,
        avatarDocumentId: true,
        coverDocumentId: true,
        candidateProfile: {
          select: {
            headline: true,
            summary: true,
            visibility: true,
            isPaused: true,
            location: { select: { municipality: true, district: true } },
            experiences: {
              orderBy: [{ endDate: { sort: 'desc', nulls: 'first' } }, { startDate: 'desc' }],
              select: {
                id: true,
                title: true,
                companyName: true,
                employmentType: true,
                location: true,
                startDate: true,
                endDate: true,
                description: true,
              },
            },
            educations: {
              orderBy: [{ endYear: { sort: 'desc', nulls: 'first' } }],
              select: {
                id: true,
                level: true,
                institution: true,
                fieldOfStudy: true,
                startYear: true,
                endYear: true,
              },
            },
            skills: { select: { skill: { select: { id: true, name: true } } } },
            languages: {
              select: { proficiency: true, language: { select: { code: true, name: true } } },
            },
          },
        },
        memberships: {
          where: { status: 'active', organization: { status: 'active' } },
          select: {
            title: true,
            organization: { select: { name: true, slug: true, verification: true } },
          },
          take: 5,
        },
        _count: { select: { posts: { where: { status: 'published' } } } },
      },
    });
    if (!user) throw notFound('This profile is not available.');
    const isMe = user.id === viewerId;
    const p = user.candidateProfile;
    const showWork = isMe || (p?.visibility === 'public' && !p.isPaused);
    const blocked =
      !isMe &&
      (await this.prisma.userBlock.count({
        where: {
          OR: [
            { blockerUserId: viewerId, blockedUserId: userId },
            { blockerUserId: userId, blockedUserId: viewerId },
          ],
        },
      })) > 0;
    return {
      id: user.id,
      name: user.fullName,
      headline: p?.headline ?? null,
      avatarId: user.avatarDocumentId,
      coverId: user.coverDocumentId,
      area: p?.location
        ? [p.location.municipality, p.location.district].filter(Boolean).join(', ') || null
        : null,
      memberSince: user.createdAt,
      isMe,
      canMessage: !isMe && !blocked,
      visibility: isMe ? (p?.visibility ?? 'private') : undefined,
      workVisible: showWork,
      about: showWork ? (p?.summary ?? null) : null,
      experiences: showWork ? (p?.experiences ?? []) : [],
      educations: showWork ? (p?.educations ?? []) : [],
      skills: showWork ? (p?.skills.map((s) => s.skill) ?? []) : [],
      languages: showWork
        ? (p?.languages.map((l) => ({ ...l.language, proficiency: l.proficiency })) ?? [])
        : [],
      organizations: user.memberships.map((m) => ({ title: m.title, ...m.organization })),
      postCount: user._count.posts,
    };
  }

  /**
   * People to @mention or message, as I type their name. People I already talk
   * to come first. With no text: the people I talked to most recently.
   */
  async suggest(viewerId: string, q: string) {
    const term = q.replace(/[\\%_]/g, (c) => `\\${c}`);
    const hits = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT u.id::text AS id
      FROM identity.users u
      LEFT JOIN LATERAL (
        SELECT max(c.last_message_at) AS at
        FROM social.conversation_members mine
        JOIN social.conversation_members theirs
          ON theirs.conversation_id = mine.conversation_id AND theirs.user_id = u.id
        JOIN social.conversations c ON c.id = mine.conversation_id
        WHERE mine.user_id = ${viewerId}::uuid
      ) talked ON true
      WHERE u.status = 'active'
        AND u.id <> ${viewerId}::uuid
        AND NOT EXISTS (
          SELECT 1 FROM social.user_blocks b
          WHERE (b.blocker_user_id = ${viewerId}::uuid AND b.blocked_user_id = u.id)
             OR (b.blocker_user_id = u.id AND b.blocked_user_id = ${viewerId}::uuid)
        )
        ${
          term
            ? Prisma.sql`AND u.full_name ILIKE ${`%${term}%`}`
            : Prisma.sql`AND talked.at IS NOT NULL`
        }
      ORDER BY
        ${
          term
            ? Prisma.sql`(u.full_name ILIKE ${`${term}%`} OR u.full_name ILIKE ${`% ${term}%`}) DESC,`
            : Prisma.empty
        }
        talked.at DESC NULLS LAST,
        u.full_name
      LIMIT ${PEOPLE_SUGGEST_LIMIT}`;
    if (!hits.length) return [];
    const rows = await this.prisma.user.findMany({
      where: { id: { in: hits.map((h) => h.id) } },
      select: {
        id: true,
        fullName: true,
        avatarDocumentId: true,
        candidateProfile: { select: { headline: true } },
      },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return hits.flatMap((h) => {
      const r = byId.get(h.id);
      return r
        ? [
            {
              id: r.id,
              name: r.fullName,
              headline: r.candidateProfile?.headline ?? null,
              avatarId: r.avatarDocumentId,
            },
          ]
        : [];
    });
  }
}
