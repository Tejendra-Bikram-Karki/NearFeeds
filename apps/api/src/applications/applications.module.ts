import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { LocationService } from '../geo/location.service';
import { DiscoveryService } from '../jobs/discovery.service';
import { CandidateService } from '../talent/candidate.service';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

/** Candidates applying to jobs and following their applications. */
@Module({
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    CandidateService,
    LocationService,
    DiscoveryService,
    RateLimitService,
  ],
})
export class ApplicationsModule {}
