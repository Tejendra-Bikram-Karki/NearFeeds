/**
 * Application stages, in pipeline order. "declined" means the candidate turned the
 * job or offer down; "rejected" means the employer did not select them.
 */
export const APPLICATION_STATUSES = [
  'submitted',
  'screening',
  'shortlisted',
  'interview_scheduled',
  'interviewed',
  'on_hold',
  'hired',
  'declined',
  'rejected',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** What the candidate sees for each status. "On hold" is internal, so it reads as a review. */
export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: 'Sent',
  screening: 'Being reviewed',
  shortlisted: 'Shortlisted',
  interview_scheduled: 'Interview scheduled',
  interviewed: 'Interview done',
  on_hold: 'Being reviewed',
  hired: 'Hired',
  declined: 'You declined',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

/** Statuses after which a candidate can no longer withdraw. */
export const APPLICATION_FINAL_STATUSES: readonly ApplicationStatus[] = [
  'hired',
  'declined',
  'rejected',
  'withdrawn',
];

export const COVER_NOTE_MAX = 2000;
export const APPLICATION_NOTE_MAX = 2000;

/**
 * Statuses an employer can move an application to directly. "interview_scheduled" is
 * reached by scheduling an interview, and "interviewed" by completing one (or directly).
 */
export const EMPLOYER_APPLICATION_STATUSES = [
  'screening',
  'shortlisted',
  'interviewed',
  'on_hold',
  'hired',
  'declined',
  'rejected',
] as const satisfies readonly ApplicationStatus[];
export type EmployerApplicationStatus = (typeof EMPLOYER_APPLICATION_STATUSES)[number];

/** What the employer sees for each status. */
export const EMPLOYER_APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: 'New',
  screening: 'Screening',
  shortlisted: 'Shortlisted',
  interview_scheduled: 'Interview set',
  interviewed: 'Interviewed',
  on_hold: 'On hold',
  hired: 'Hired',
  declined: 'Declined',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** The main path shown as a step-by-step tracker. Other statuses branch off it. */
export const APPLICATION_PIPELINE_STEPS = [
  'submitted',
  'screening',
  'shortlisted',
  'interview_scheduled',
  'interviewed',
  'hired',
] as const satisfies readonly ApplicationStatus[];

export const INTERVIEW_MODES = ['in_person', 'phone', 'video'] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];
export const INTERVIEW_MODE_LABELS: Record<InterviewMode, string> = {
  in_person: 'In person',
  phone: 'Phone call',
  video: 'Video call',
};

export const INTERVIEW_STATUSES = ['scheduled', 'completed', 'cancelled'] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

/** Interview recommendations an interviewer can give with their feedback. */
export const INTERVIEW_RECOMMENDATIONS = ['strong_yes', 'yes', 'no', 'strong_no'] as const;
export type InterviewRecommendation = (typeof INTERVIEW_RECOMMENDATIONS)[number];
export const INTERVIEW_RECOMMENDATION_LABELS: Record<InterviewRecommendation, string> = {
  strong_yes: 'Strong yes',
  yes: 'Yes',
  no: 'No',
  strong_no: 'Strong no',
};
