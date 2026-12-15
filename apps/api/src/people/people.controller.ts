import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { peopleSuggestSchema, profilePhotoSchema } from '@nearfeeds/validation';
import type { Response } from 'express';
import type { z } from 'zod';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { PeopleService } from './people.service';

@ApiTags('People')
@Controller()
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Put('me/photo')
  async setPhoto(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(profilePhotoSchema)) body: z.output<typeof profilePhotoSchema>,
  ) {
    return { data: await this.people.setPhoto(auth.user.id, body.kind, body.documentId) };
  }

  /** Profile photos and covers: redirects to a short-lived signed image URL. */
  @Get('media/:documentId')
  @Header('cache-control', 'private, max-age=300')
  async media(@Param('documentId', new ParseUUIDPipe()) documentId: string, @Res() res: Response) {
    res.redirect(302, await this.people.imageUrl(documentId));
  }

  @Get('people/suggest')
  async suggest(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(peopleSuggestSchema)) query: z.output<typeof peopleSuggestSchema>,
  ) {
    return { data: await this.people.suggest(auth.user.id, query.q) };
  }

  @Get('people/:userId')
  async profile(@Auth() auth: AuthContext, @Param('userId', new ParseUUIDPipe()) userId: string) {
    return { data: await this.people.profile(auth.user.id, userId) };
  }
}
