import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../identity/decorators';
import { HealthService, type ReadinessReport } from './health.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness: the process is running. Used by the container orchestrator. */
  @Get('live')
  @ApiOkResponse({ description: 'The API process is running.' })
  live(): { data: { status: 'ok' } } {
    return { data: { status: 'ok' } };
  }

  /** Readiness: the API can serve traffic (database and Redis reachable). */
  @Get('ready')
  @ApiOkResponse({ description: 'Database and Redis are reachable.' })
  @ApiServiceUnavailableResponse({ description: 'A required dependency is down.' })
  async ready(@Res({ passthrough: true }) res: Response): Promise<{ data: ReadinessReport }> {
    const report = await this.health.readiness();
    if (report.status === 'down') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { data: report };
  }
}
