import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminOrganizationsController } from '../access/admin-organizations.controller';
import { DocumentsController } from '../documents/documents.controller';
import { DocumentsService } from '../documents/documents.service';
import { LocationService } from '../geo/location.service';
import { IdentityModule } from '../identity/identity.module';
import { CandidateController } from '../talent/candidate.controller';
import { CandidateService } from '../talent/candidate.service';
import { OrgAccessService } from './org-access.service';
import { OrgPermissionsGuard } from './org-permissions.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';
import { VerificationService } from './verification.service';

/**
 * Organizations (the tenant), teams, employer verification, candidate
 * profiles and their documents. The OrgPermissionsGuard runs after the
 * identity guards.
 */
@Module({
  imports: [IdentityModule],
  controllers: [
    OrganizationsController,
    TeamController,
    CandidateController,
    DocumentsController,
    AdminOrganizationsController,
  ],
  providers: [
    OrgAccessService,
    OrganizationsService,
    TeamService,
    VerificationService,
    CandidateService,
    DocumentsService,
    LocationService,
    { provide: APP_GUARD, useClass: OrgPermissionsGuard },
  ],
})
export class OrganizationsModule {}
