import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@nearfeeds/database';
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
      where: { id: documentId, kind: { in: ['avatar', 'cover'] }, status: 'ready' },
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
}
