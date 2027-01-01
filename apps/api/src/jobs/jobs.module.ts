import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { GeocoderService } from '../geo/geocoder.service';
import { BrowseService } from './browse.service';
import { DiscoveryService } from './discovery.service';
import { HomeStatsService } from './home-stats.service';
import { JobImportController } from './job-import.controller';
import { JobImportService } from './job-import.service';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { SavedJobsController } from './saved-jobs.controller';
import { SavedJobsService } from './saved-jobs.service';

/** Job postings, their moderation, and location discovery for jobs and candidates. */
@Module({
  controllers: [JobsController, JobImportController, SavedJobsController],
  providers: [
    JobsService,
    JobImportService,
    DiscoveryService,
    SavedJobsService,
    RateLimitService,
    HomeStatsService,
    BrowseService,
    GeocoderService,
  ],
})
export class JobsModule {}
