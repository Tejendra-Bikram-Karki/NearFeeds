/**
 * Permission catalogue and seeded system roles (architecture section 6).
 *
 * Permissions are fine-grained strings; roles are named bundles of them.
 * "Full" and "Act" in the matrix both map to the `.manage` / action keys;
 * "Assigned" and "Own" grant the key and are narrowed by record-level
 * checks in the owning module (jobs, applications, interviews).
 */

export const PLATFORM_PERMISSIONS = {
  USERS_READ: 'platform.users.read',
  USERS_MANAGE: 'platform.users.manage',
  ORGANIZATIONS_READ: 'platform.organizations.read',
  ORGANIZATIONS_MANAGE: 'platform.organizations.manage',
  VERIFICATION_READ: 'platform.verification.read',
  VERIFICATION_DECIDE: 'platform.verification.decide',
  LISTINGS_READ: 'platform.listings.read',
  LISTINGS_MODERATE: 'platform.listings.moderate',
  REPORTS_READ: 'platform.reports.read',
  REPORTS_ACT: 'platform.reports.act',
  CANDIDATES_READ: 'platform.candidates.read',
  TAXONOMY_READ: 'platform.taxonomy.read',
  TAXONOMY_MANAGE: 'platform.taxonomy.manage',
  MATCHING_READ: 'platform.matching.read',
  MATCHING_MANAGE: 'platform.matching.manage',
  BILLING_READ: 'platform.billing.read',
  BILLING_MANAGE: 'platform.billing.manage',
  BILLING_ACTIVATE: 'platform.billing.activate',
  BILLING_APPROVE_ACTIVATION: 'platform.billing.approve_activation',
  PAYMENTS_CONFIGURE: 'platform.payments.configure',
  CONTENT_MANAGE: 'platform.content.manage',
  SETTINGS_MANAGE: 'platform.settings.manage',
  ANALYTICS_READ: 'platform.analytics.read',
  AUDIT_READ: 'platform.audit.read',
  SUPPORT_HANDLE: 'platform.support.handle',
  SUPPORT_MANAGE: 'platform.support.manage',
  ROLES_ASSIGN: 'platform.roles.assign',
} as const;

export const ORGANIZATION_PERMISSIONS = {
  PROFILE_READ: 'org.profile.read',
  PROFILE_MANAGE: 'org.profile.manage',
  BRANCHES_READ: 'org.branches.read',
  BRANCHES_MANAGE: 'org.branches.manage',
  MEMBERS_MANAGE: 'org.members.manage',
  OWNERSHIP_TRANSFER: 'org.ownership.transfer',
  JOBS_READ: 'jobs.read',
  JOBS_WRITE: 'jobs.write',
  JOBS_PUBLISH: 'jobs.publish',
  CANDIDATES_SEARCH: 'candidates.search',
  CANDIDATES_PROFILE_VIEW: 'candidates.profile.view',
  CANDIDATES_RESUME_VIEW: 'candidates.resume.view',
  CANDIDATES_EXPORT: 'candidates.export',
  APPLICATIONS_READ: 'applications.read',
  APPLICATIONS_MANAGE: 'applications.manage',
  NOTES_MANAGE: 'notes.manage',
  MESSAGING_SEND: 'messaging.send',
  INTERVIEWS_SCHEDULE: 'interviews.schedule',
  INTERVIEWS_FEEDBACK_READ: 'interviews.feedback.read',
  INTERVIEWS_FEEDBACK_WRITE: 'interviews.feedback.write',
  HIRES_RECORD: 'hires.record',
  ANALYTICS_READ: 'org.analytics.read',
  BILLING_READ: 'org.billing.read',
  BILLING_MANAGE: 'org.billing.manage',
} as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[keyof typeof PLATFORM_PERMISSIONS];
export type OrganizationPermission =
  (typeof ORGANIZATION_PERMISSIONS)[keyof typeof ORGANIZATION_PERMISSIONS];
export type Permission = PlatformPermission | OrganizationPermission;

export const PERMISSION_DESCRIPTIONS: Readonly<Record<Permission, string>> = {
  'platform.users.read': 'View user accounts.',
  'platform.users.manage': 'Suspend, disable and re-enable user accounts.',
  'platform.organizations.read': 'View organizations.',
  'platform.organizations.manage': 'Suspend, edit and close organizations.',
  'platform.verification.read': 'View employer verification requests.',
  'platform.verification.decide': 'Approve or reject employer verification.',
  'platform.listings.read': 'View listings and the moderation queue.',
  'platform.listings.moderate': 'Approve, reject, hide and restore listings.',
  'platform.reports.read': 'View abuse reports.',
  'platform.reports.act': 'Act on abuse reports.',
  'platform.candidates.read': 'View candidate profiles (sensitive; every view is audited).',
  'platform.taxonomy.read': 'View sectors, categories and taxonomy.',
  'platform.taxonomy.manage': 'Edit sectors, categories and taxonomy.',
  'platform.matching.read': 'View matching weights and algorithm versions.',
  'platform.matching.manage': 'Change matching weights and algorithm versions.',
  'platform.billing.read': 'View fee rules, plans and billing records.',
  'platform.billing.manage': 'Edit fee rules and plans.',
  'platform.billing.activate': 'Request activation of charging or payment collection.',
  'platform.billing.approve_activation': 'Second approval for activating charging.',
  'platform.payments.configure': 'Configure payment gateways.',
  'platform.content.manage': 'Edit notification templates and CMS pages.',
  'platform.settings.manage': 'Change feature flags and system settings.',
  'platform.analytics.read': 'View aggregated platform analytics.',
  'platform.audit.read': 'Read the audit log.',
  'platform.support.handle': 'Work on support tickets.',
  'platform.support.manage': 'Manage support queues and settings.',
  'platform.roles.assign': 'Grant and revoke platform roles.',
  'org.profile.read': 'View the company profile and settings.',
  'org.profile.manage': 'Edit the company profile and settings.',
  'org.branches.read': 'View branches.',
  'org.branches.manage': 'Create and edit branches.',
  'org.members.manage': 'Invite, remove and change roles of team members.',
  'org.ownership.transfer': 'Transfer ownership or close the organization.',
  'jobs.read': 'View jobs.',
  'jobs.write': 'Create and edit jobs.',
  'jobs.publish': 'Publish, pause and close jobs.',
  'candidates.search': 'Discover and search candidates.',
  'candidates.profile.view': 'View candidate profiles.',
  'candidates.resume.view': 'View candidate resumes.',
  'candidates.export': 'Export candidate data.',
  'applications.read': 'View applications and the pipeline.',
  'applications.manage': 'Move applications through the pipeline.',
  'notes.manage': 'Write private notes and tags.',
  'messaging.send': 'Invite and message candidates.',
  'interviews.schedule': 'Schedule interviews.',
  'interviews.feedback.read': 'Read interview feedback.',
  'interviews.feedback.write': 'Write interview feedback.',
  'hires.record': 'Record offers and hires.',
  'org.analytics.read': 'View recruitment analytics.',
  'org.billing.read': 'View invoices and plans.',
  'org.billing.manage': 'Manage billing, invoices and plans.',
};

export const PLATFORM_ROLES = {
  SUPER_ADMIN: 'super_admin',
  PLATFORM_ADMIN: 'platform_admin',
  OPERATIONS_MANAGER: 'operations_manager',
  VERIFICATION_OFFICER: 'verification_officer',
  SUPPORT_AGENT: 'support_agent',
  FINANCE_ADMIN: 'finance_admin',
  CONTENT_MODERATOR: 'content_moderator',
  ANALYST: 'analyst',
} as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[keyof typeof PLATFORM_ROLES];

export const ORGANIZATION_ROLES = {
  OWNER: 'owner',
  ORG_ADMIN: 'org_admin',
  HIRING_MANAGER: 'hiring_manager',
  RECRUITER: 'recruiter',
  INTERVIEWER: 'interviewer',
  FINANCE_MANAGER: 'finance_manager',
  VIEWER: 'viewer',
} as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[keyof typeof ORGANIZATION_ROLES];

export interface SystemRoleDefinition<K extends string, P extends Permission> {
  key: K;
  name: string;
  description: string;
  permissions: readonly P[];
}

const P = PLATFORM_PERMISSIONS;
const O = ORGANIZATION_PERMISSIONS;

export const PLATFORM_ROLE_DEFINITIONS: readonly SystemRoleDefinition<
  PlatformRole,
  PlatformPermission
>[] = [
  {
    key: 'super_admin',
    name: 'Super Admin',
    description: 'Full platform control. Activating charging needs a second approver.',
    permissions: Object.values(P).filter((p) => p !== P.BILLING_APPROVE_ACTIVATION),
  },
  {
    key: 'platform_admin',
    name: 'Platform Admin',
    description: 'Runs day-to-day platform administration.',
    permissions: [
      P.USERS_READ,
      P.USERS_MANAGE,
      P.ORGANIZATIONS_READ,
      P.ORGANIZATIONS_MANAGE,
      P.VERIFICATION_READ,
      P.VERIFICATION_DECIDE,
      P.LISTINGS_READ,
      P.LISTINGS_MODERATE,
      P.REPORTS_READ,
      P.REPORTS_ACT,
      P.CANDIDATES_READ,
      P.TAXONOMY_READ,
      P.TAXONOMY_MANAGE,
      P.MATCHING_READ,
      P.MATCHING_MANAGE,
      P.BILLING_READ,
      P.CONTENT_MANAGE,
      P.SETTINGS_MANAGE,
      P.ANALYTICS_READ,
      P.AUDIT_READ,
      P.SUPPORT_HANDLE,
      P.SUPPORT_MANAGE,
    ],
  },
  {
    key: 'operations_manager',
    name: 'Operations Manager',
    description: 'Handles accounts, listings, reports and support operations.',
    permissions: [
      P.USERS_READ,
      P.USERS_MANAGE,
      P.ORGANIZATIONS_READ,
      P.ORGANIZATIONS_MANAGE,
      P.VERIFICATION_READ,
      P.LISTINGS_READ,
      P.LISTINGS_MODERATE,
      P.REPORTS_READ,
      P.REPORTS_ACT,
      P.CANDIDATES_READ,
      P.TAXONOMY_READ,
      P.CONTENT_MANAGE,
      P.ANALYTICS_READ,
      P.SUPPORT_HANDLE,
      P.SUPPORT_MANAGE,
    ],
  },
  {
    key: 'verification_officer',
    name: 'Verification Officer',
    description: 'Reviews employer verification requests.',
    permissions: [P.USERS_READ, P.ORGANIZATIONS_READ, P.VERIFICATION_READ, P.VERIFICATION_DECIDE],
  },
  {
    key: 'support_agent',
    name: 'Support Agent',
    description: 'Answers support tickets with read access to the records involved.',
    permissions: [
      P.USERS_READ,
      P.ORGANIZATIONS_READ,
      P.VERIFICATION_READ,
      P.LISTINGS_READ,
      P.REPORTS_READ,
      P.CANDIDATES_READ,
      P.SUPPORT_HANDLE,
    ],
  },
  {
    key: 'finance_admin',
    name: 'Finance Admin',
    description: 'Manages billing records and gateways; second approver for charging.',
    permissions: [
      P.ORGANIZATIONS_READ,
      P.BILLING_READ,
      P.BILLING_MANAGE,
      P.BILLING_APPROVE_ACTIVATION,
      P.PAYMENTS_CONFIGURE,
      P.ANALYTICS_READ,
    ],
  },
  {
    key: 'content_moderator',
    name: 'Content Moderator',
    description: 'Moderates listings, reports and content.',
    permissions: [
      P.USERS_READ,
      P.ORGANIZATIONS_READ,
      P.LISTINGS_READ,
      P.LISTINGS_MODERATE,
      P.REPORTS_READ,
      P.REPORTS_ACT,
      P.CANDIDATES_READ,
      P.CONTENT_MANAGE,
    ],
  },
  {
    key: 'analyst',
    name: 'Analyst',
    description: 'Reads aggregated analytics, matching and billing figures.',
    permissions: [P.MATCHING_READ, P.BILLING_READ, P.ANALYTICS_READ],
  },
];

export const ORGANIZATION_ROLE_DEFINITIONS: readonly SystemRoleDefinition<
  OrganizationRole,
  OrganizationPermission
>[] = [
  {
    key: 'owner',
    name: 'Company Owner',
    description: 'Owns the organization, including transfer and closure.',
    permissions: Object.values(O),
  },
  {
    key: 'org_admin',
    name: 'Organization Admin',
    description: 'Administers the organization and team (cannot change the owner).',
    permissions: Object.values(O).filter(
      (p) => p !== O.OWNERSHIP_TRANSFER && p !== O.BILLING_MANAGE,
    ),
  },
  {
    key: 'hiring_manager',
    name: 'Hiring Manager',
    description: 'Runs hiring across all jobs.',
    permissions: [
      O.PROFILE_READ,
      O.BRANCHES_READ,
      O.JOBS_READ,
      O.JOBS_WRITE,
      O.JOBS_PUBLISH,
      O.CANDIDATES_SEARCH,
      O.CANDIDATES_PROFILE_VIEW,
      O.CANDIDATES_RESUME_VIEW,
      O.CANDIDATES_EXPORT,
      O.APPLICATIONS_READ,
      O.APPLICATIONS_MANAGE,
      O.NOTES_MANAGE,
      O.MESSAGING_SEND,
      O.INTERVIEWS_SCHEDULE,
      O.INTERVIEWS_FEEDBACK_READ,
      O.HIRES_RECORD,
      O.ANALYTICS_READ,
    ],
  },
  {
    key: 'recruiter',
    name: 'Recruiter',
    description: 'Works on the jobs they are assigned to.',
    permissions: [
      O.PROFILE_READ,
      O.BRANCHES_READ,
      O.JOBS_READ,
      O.JOBS_WRITE,
      O.JOBS_PUBLISH,
      O.CANDIDATES_SEARCH,
      O.CANDIDATES_PROFILE_VIEW,
      O.CANDIDATES_RESUME_VIEW,
      O.APPLICATIONS_READ,
      O.APPLICATIONS_MANAGE,
      O.NOTES_MANAGE,
      O.MESSAGING_SEND,
      O.INTERVIEWS_SCHEDULE,
      O.INTERVIEWS_FEEDBACK_READ,
      O.ANALYTICS_READ,
    ],
  },
  {
    key: 'interviewer',
    name: 'Interviewer',
    description: 'Sees candidates in their interviews and writes feedback.',
    permissions: [
      O.CANDIDATES_PROFILE_VIEW,
      O.CANDIDATES_RESUME_VIEW,
      O.NOTES_MANAGE,
      O.INTERVIEWS_FEEDBACK_WRITE,
    ],
  },
  {
    key: 'finance_manager',
    name: 'Finance Manager',
    description: 'Manages invoices and plans.',
    permissions: [O.PROFILE_READ, O.BILLING_READ, O.BILLING_MANAGE],
  },
  {
    key: 'viewer',
    name: 'Viewer',
    description: 'Sees jobs and pipeline counts, no candidate personal data.',
    permissions: [
      O.PROFILE_READ,
      O.BRANCHES_READ,
      O.JOBS_READ,
      O.APPLICATIONS_READ,
      O.ANALYTICS_READ,
    ],
  },
];
