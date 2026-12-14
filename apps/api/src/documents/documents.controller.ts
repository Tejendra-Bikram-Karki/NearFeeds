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
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { documentUploadSchema } from '@nearfeeds/validation';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { DocumentsService } from './documents.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  /** Step 1: a signed URL to PUT the file to (valid 5 minutes). */
  @Post('upload-url')
  @HttpCode(HttpStatus.CREATED)
  async uploadUrl(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(documentUploadSchema)) body: z.output<typeof documentUploadSchema>,
  ) {
    return { data: await this.documents.requestUpload(auth.user.id, body) };
  }

  /** Step 2: confirms the upload landed and matches. */
  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  async complete(@Auth() auth: AuthContext, @Param('id', uuid) id: string) {
    return { data: await this.documents.complete(auth.user.id, id) };
  }

  @Get(':id/download-url')
  async downloadUrl(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.documents.downloadUrl(auth.user.id, id, requestMeta(req)) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Auth() auth: AuthContext, @Param('id', uuid) id: string): Promise<void> {
    await this.documents.remove(auth.user.id, id);
  }
}
