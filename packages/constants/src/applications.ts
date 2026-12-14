/** Application statuses, in pipeline order. */
export const APPLICATION_STATUSES = [
  'submitted',
  'reviewing',
  'shortlisted',
  'rejected',
  'hired',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** What the candidate sees for each status. */
export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: 'Sent',
  reviewing: 'Being reviewed',
  shortlisted: 'Shortlisted',
  rejected: 'Not selected',
  hired: 'Hired',
  withdrawn: 'Withdrawn',
};

/** Statuses after which a candidate can no longer withdraw. */
export const APPLICATION_FINAL_STATUSES: readonly ApplicationStatus[] = [
  'rejected',
  'hired',
  'withdrawn',
];

export const COVER_NOTE_MAX = 2000;

/** Statuses an employer can move an application to. */
export const EMPLOYER_APPLICATION_STATUSES = [
  'reviewing',
  'shortlisted',
  'rejected',
  'hired',
] as const satisfies readonly ApplicationStatus[];

/** What the employer sees for each status. */
export const EMPLOYER_APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: 'New',
  reviewing: 'Reviewing',
  shortlisted: 'Shortlisted',
  rejected: 'Not selected',
  hired: 'Hired',
  withdrawn: 'Withdrawn',
};
