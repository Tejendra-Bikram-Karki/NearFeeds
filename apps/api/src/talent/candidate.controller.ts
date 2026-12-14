import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PrismaClient } from '@nearfeeds/database';
import {
  blockOrganizationSchema,
  candidateCategoriesSchema,
  candidateLocationSchema,
  candidateProfileSchema,
  educationSchema,
  experienceSchema,
  languagesSchema,
  resumeSchema,
  skillSearchSchema,
  skillsSchema,
  visibilitySchema,
} from '@nearfeeds/validation';
import { Inject } from '@nestjs/common';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { PRISMA } from '../infrastructure/database.module';
import { CandidateService } from './candidate.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Candidate profile')
@Controller()
export class CandidateController {
  constructor(
    private readonly candidates: CandidateService,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
  ) {}

  /** My profile (created empty on first visit), with completeness. */
  @Get('candidates/me')
  async me(@Auth() auth: AuthContext) {
    return { data: await this.candidates.get(auth.user.id) };
  }

  @Put('candidates/me')
  async update(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(candidateProfileSchema)) body: z.output<typeof candidateProfileSchema>,
  ) {
    return { data: await this.candidates.update(auth.user.id, body) };
  }

  @Put('candidates/me/visibility')
  async visibility(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(visibilitySchema)) body: z.output<typeof visibilitySchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.candidates.setVisibility(auth.user.id, body, requestMeta(req)) };
  }

  @Put('candidates/me/location')
  async location(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(candidateLocationSchema)) body: z.output<typeof candidateLocationSchema>,
  ) {
    return { data: await this.candidates.setLocation(auth.user.id, body.location) };
  }

  @Delete('candidates/me/location')
  async clearLocation(@Auth() auth: AuthContext) {
    return { data: await this.candidates.clearLocation(auth.user.id) };
  }

  @Post('candidates/me/experiences')
  @HttpCode(HttpStatus.CREATED)
  async addExperience(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(experienceSchema)) body: z.output<typeof experienceSchema>,
  ) {
    return { data: await this.candidates.addExperience(auth.user.id, body) };
  }

  @Put('candidates/me/experiences/:id')
  async updateExperience(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(experienceSchema)) body: z.output<typeof experienceSchema>,
  ) {
    return { data: await this.candidates.updateExperience(auth.user.id, id, body) };
  }

  @Delete('candidates/me/experiences/:id')
  async removeExperience(@Auth() auth: AuthContext, @Param('id', uuid) id: string) {
    return { data: await this.candidates.removeExperience(auth.user.id, id) };
  }

  @Post('candidates/me/educations')
  @HttpCode(HttpStatus.CREATED)
  async addEducation(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(educationSchema)) body: z.output<typeof educationSchema>,
  ) {
    return { data: await this.candidates.addEducation(auth.user.id, body) };
  }

  @Put('candidates/me/educations/:id')
  async updateEducation(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(educationSchema)) body: z.output<typeof educationSchema>,
  ) {
    return { data: await this.candidates.updateEducation(auth.user.id, id, body) };
  }

  @Delete('candidates/me/educations/:id')
  async removeEducation(@Auth() auth: AuthContext, @Param('id', uuid) id: string) {
    return { data: await this.candidates.removeEducation(auth.user.id, id) };
  }

  @Put('candidates/me/skills')
  async skills(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(skillsSchema)) body: z.output<typeof skillsSchema>,
  ) {
    return { data: await this.candidates.setSkills(auth.user.id, body.skills) };
  }

  @Put('candidates/me/categories')
  async setCategories(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(candidateCategoriesSchema)) body: z.output<typeof candidateCategoriesSchema>,
  ) {
    return { data: await this.candidates.setCategories(auth.user.id, body.categoryIds) };
  }

  @Put('candidates/me/languages')
  async languages(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(languagesSchema)) body: z.output<typeof languagesSchema>,
  ) {
    return { data: await this.candidates.setLanguages(auth.user.id, body.languages) };
  }

  @Put('candidates/me/resume')
  async resume(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(resumeSchema)) body: z.output<typeof resumeSchema>,
  ) {
    return { data: await this.candidates.setResume(auth.user.id, body.documentId) };
  }

  /** Exactly what an employer would see. */
  @Get('candidates/me/preview')
  async preview(@Auth() auth: AuthContext) {
    return { data: await this.candidates.employerPreview(auth.user.id) };
  }

  @Get('candidates/me/blocked-organizations')
  async blocks(@Auth() auth: AuthContext) {
    return { data: await this.candidates.listBlocks(auth.user.id) };
  }

  @Post('candidates/me/blocked-organizations')
  @HttpCode(HttpStatus.OK)
  async block(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(blockOrganizationSchema)) body: z.output<typeof blockOrganizationSchema>,
  ) {
    return { data: await this.candidates.block(auth.user.id, body.organizationId) };
  }

  @Delete('candidates/me/blocked-organizations/:organizationId')
  async unblock(@Auth() auth: AuthContext, @Param('organizationId', uuid) organizationId: string) {
    return { data: await this.candidates.unblock(auth.user.id, organizationId) };
  }

  /** A public profile, for signed-in users only; never indexed (Q4 working assumption). */
  @Get('candidates/:id')
  async publicProfile(@Param('id', uuid) id: string) {
    return { data: await this.candidates.publicProfile(id) };
  }

  @Public()
  @Get('taxonomy/skills')
  async searchSkills(
    @Query(new ZodPipe(skillSearchSchema)) query: z.output<typeof skillSearchSchema>,
  ) {
    const skills = await this.prisma.skill.findMany({
      where: { isApproved: true, name: { contains: query.q, mode: 'insensitive' } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 10,
    });
    return { data: skills };
  }

  @Public()
  @Get('taxonomy/languages')
  async listLanguages() {
    const languages = await this.prisma.language.findMany({
      select: { code: true, name: true },
      orderBy: { sortOrder: 'asc' },
    });
    return { data: languages };
  }
}
