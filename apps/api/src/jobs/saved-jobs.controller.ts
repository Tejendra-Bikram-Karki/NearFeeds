import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { SavedJobsService } from './saved-jobs.service';

@ApiTags('Saved jobs')
@Controller('me/saved-jobs')
export class SavedJobsController {
  constructor(private readonly saved: SavedJobsService) {}

  @Get()
  async list(@Auth() auth: AuthContext) {
    return { data: await this.saved.list(auth.user.id) };
  }

  /** Just the ids, so lists can show which jobs are saved. */
  @Get('ids')
  async ids(@Auth() auth: AuthContext) {
    return { data: await this.saved.ids(auth.user.id) };
  }

  @Put(':jobId')
  @HttpCode(204)
  async save(@Auth() auth: AuthContext, @Param('jobId', new ParseUUIDPipe()) jobId: string) {
    await this.saved.save(auth.user.id, jobId);
  }

  @Delete(':jobId')
  @HttpCode(204)
  async remove(@Auth() auth: AuthContext, @Param('jobId', new ParseUUIDPipe()) jobId: string) {
    await this.saved.remove(auth.user.id, jobId);
  }
}
