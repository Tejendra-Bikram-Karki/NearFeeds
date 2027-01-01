/** Identity and session rules shared by the API and the web app. */

export const SESSION_COOKIE = 'nf_session';
export const CSRF_COOKIE = 'nf_csrf';
export const CSRF_HEADER = 'x-csrf-token';

/** Sliding session lifetime and absolute cap. */
export const SESSION_IDLE_TTL_SECONDS = 60 * 60 * 24 * 14;
export const SESSION_ABSOLUTE_TTL_SECONDS = 60 * 60 * 24 * 60;
/** A session that passed the password but not yet the second factor. */
export const MFA_PENDING_TTL_SECONDS = 60 * 10;
/** Last-seen is written at most this often per session. */
export const SESSION_TOUCH_INTERVAL_SECONDS = 60 * 5;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 60 * 10;
export const OTP_MAX_ATTEMPTS = 5;
/** Minimum wait before another code can be sent to the same target. */
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const PASSWORD_RESET_TTL_SECONDS = 60 * 30;

export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
export const MFA_RECOVERY_CODE_COUNT = 10;

/**
 * Rate limits as [max attempts, window in seconds]. Mobile networks put hundreds of
 * phones behind one address (NTC and Ncell do), so the per-IP limits leave room for
 * many real people; guessing one account is held back by the per-account limits.
 */
export const RATE_LIMITS = {
  LOGIN_PER_IP: [100, 60 * 15],
  LOGIN_PER_IDENTIFIER: [8, 60 * 15],
  REGISTER_PER_IP: [40, 60 * 60],
  OTP_SEND_PER_TARGET: [5, 60 * 60],
  OTP_SEND_PER_IP: [80, 60 * 60],
  OTP_VERIFY_PER_IP: [100, 60 * 15],
  PASSWORD_RESET_PER_TARGET: [5, 60 * 60],
  MFA_VERIFY_PER_SESSION: [8, 60 * 10],
  DISCOVERY_PER_IP: [120, 60],
  CANDIDATE_DISCOVERY_PER_ORG: [60, 60 * 60],
  CANDIDATE_VIEW_PER_ORG: [200, 60 * 60],
  /** Applications a candidate can send in a day. */
  APPLY_PER_USER: [30, 24 * 60 * 60],
  /** AI applicant evaluations an organization can run in a day (free Gemini quota). */
  AI_REVIEW_PER_ORG: [50, 24 * 60 * 60],
  /** Feed posts a person can publish in a day, and comments in an hour. */
  POST_PER_USER: [20, 24 * 60 * 60],
  COMMENT_PER_USER: [60, 60 * 60],
  /** New conversations a person can start in a day, and messages they can send in an hour. */
  CONVERSATION_PER_USER: [20, 24 * 60 * 60],
  MESSAGE_PER_USER: [120, 60 * 60],
} as const satisfies Record<string, readonly [number, number]>;

/** Country assumed for a phone number typed without a +code (the first market). Forms send E.164. */
export const DEFAULT_PHONE_COUNTRY = 'NP';

export const AUDIT_ACTIONS = {
  SECTOR_UPDATED: 'platform.sector_updated',
  SECTOR_CREATED: 'platform.sector_created',
  SECTOR_DELETED: 'platform.sector_deleted',
  CATEGORY_CHANGED: 'platform.category_changed',
  USER_REGISTERED: 'user.registered',
  USER_EMAIL_VERIFIED: 'user.email_verified',
  USER_PHONE_VERIFIED: 'user.phone_verified',
  USER_LOGIN: 'user.login',
  USER_LOGIN_FAILED: 'user.login_failed',
  USER_LOGOUT: 'user.logout',
  USER_PASSWORD_RESET_REQUESTED: 'user.password_reset_requested',
  USER_PASSWORD_RESET: 'user.password_reset',
  USER_PASSWORD_CHANGED: 'user.password_changed',
  USER_SESSION_REVOKED: 'user.session_revoked',
  USER_MFA_ENABLED: 'user.mfa_enabled',
  USER_MFA_DISABLED: 'user.mfa_disabled',
  USER_MFA_RECOVERY_CODE_USED: 'user.mfa_recovery_code_used',
  ADMIN_USER_DISABLED: 'admin.user_disabled',
  ADMIN_USER_ENABLED: 'admin.user_enabled',
  ADMIN_ROLE_GRANTED: 'admin.role_granted',
  ADMIN_ROLE_REVOKED: 'admin.role_revoked',
  ORG_CREATED: 'org.created',
  ORG_UPDATED: 'org.updated',
  ORG_BRANCH_CREATED: 'org.branch_created',
  ORG_BRANCH_UPDATED: 'org.branch_updated',
  ORG_BRANCH_DELETED: 'org.branch_deleted',
  ORG_MEMBER_INVITED: 'org.member_invited',
  ORG_INVITATION_REVOKED: 'org.invitation_revoked',
  ORG_MEMBER_JOINED: 'org.member_joined',
  ORG_MEMBER_ROLES_CHANGED: 'org.member_roles_changed',
  ORG_MEMBER_REMOVED: 'org.member_removed',
  ORG_ROLE_CREATED: 'org.role_created',
  ORG_ROLE_UPDATED: 'org.role_updated',
  ORG_ROLE_DELETED: 'org.role_deleted',
  ORG_OWNERSHIP_TRANSFERRED: 'org.ownership_transferred',
  ORG_VERIFICATION_REQUESTED: 'org.verification_requested',
  ADMIN_ORG_VERIFICATION_DECIDED: 'admin.org_verification_decided',
  ADMIN_ORG_STATUS_CHANGED: 'admin.org_status_changed',
  ADMIN_DOCUMENT_VIEWED: 'admin.document_viewed',
  CANDIDATE_VISIBILITY_CHANGED: 'candidate.visibility_changed',
  JOB_CREATED: 'job.created',
  JOB_UPDATED: 'job.updated',
  JOB_STATUS_CHANGED: 'job.status_changed',
  ADMIN_JOB_DECIDED: 'admin.job_decided',
  LISTING_CREATED: 'listing.created',
  LISTING_UPDATED: 'listing.updated',
  LISTING_STATUS_CHANGED: 'listing.status_changed',
  ADMIN_LISTING_DECIDED: 'admin.listing_decided',
  EVENT_CREATED: 'event.created',
  EVENT_UPDATED: 'event.updated',
  EVENT_STATUS_CHANGED: 'event.status_changed',
  EVENT_PARTICIPANTS_EXPORTED: 'event.participants_exported',
  ADMIN_EVENT_DECIDED: 'admin.event_decided',
  ADMIN_ORGANIZER_DECIDED: 'admin.organizer_decided',
  PLACES_IMPORTED: 'admin.places_imported',
  JOB_IMPORT_CHANGED: 'admin.job_import_changed',
  JOB_IMPORT_CLEARED: 'admin.job_import_cleared',
  ORG_CANDIDATE_VIEWED: 'org.candidate_viewed',
  ORG_CANDIDATE_SEARCHED: 'org.candidate_searched',
  APPLICATION_SUBMITTED: 'application.submitted',
  APPLICATION_WITHDRAWN: 'application.withdrawn',
  APPLICATION_MOVED: 'application.moved',
  ORG_APPLICATION_VIEWED: 'org.application_viewed',
  ORG_APPLICATION_AI_REVIEWED: 'org.application_ai_reviewed',
  APPLICATION_ASSIGNED: 'application.assigned',
  APPLICATION_NOTE_ADDED: 'application.note_added',
  INTERVIEW_SCHEDULED: 'interview.scheduled',
  INTERVIEW_UPDATED: 'interview.updated',
  POST_DELETED: 'post.deleted',
  POST_REPORTED: 'post.reported',
  COMMENT_DELETED: 'comment.deleted',
  POST_REMOVED: 'post.removed',
  POST_REPORTS_DISMISSED: 'post.reports_dismissed',
  WALK_PROFILE_SUSPENDED: 'walk.profile_suspended',
  WALK_PROFILE_RESTORED: 'walk.profile_restored',
  WALK_REPORTS_DISMISSED: 'walk.reports_dismissed',
  REEL_REMOVED: 'reel.removed',
  REEL_RESTORED: 'reel.restored',
  REEL_REPORTS_DISMISSED: 'reel.reports_dismissed',
  AD_APPROVED: 'reel.ad_approved',
  AD_REJECTED: 'reel.ad_rejected',
  POINTS_ADJUSTED: 'points.adjusted',
  ADMIN_LISTING_ACTION: 'admin.listing_action',
  ADMIN_LISTING_EDITED: 'admin.listing_edited',
  ADMIN_LISTING_DELETED: 'admin.listing_deleted',
  ADMIN_AD_ACTION: 'admin.ad_action',
  ADMIN_POST_RESTORED: 'admin.post_restored',
  ADMIN_POST_EDITED: 'admin.post_edited',
  ADMIN_POST_ERASED: 'admin.post_erased',
  ADMIN_REEL_EDITED: 'admin.reel_edited',
  ADMIN_REEL_ERASED: 'admin.reel_erased',
  ADMIN_WALK_PROFILE_ERASED: 'admin.walk_profile_erased',
  ADMIN_WALK_PROFILE_EDITED: 'admin.walk_profile_edited',
  ADMIN_BULK_ACTION: 'admin.bulk_action',
  ADMIN_USER_SESSIONS_REVOKED: 'admin.user_sessions_revoked',
  ADMIN_ROLE_CREATED: 'admin.role_created',
  ADMIN_ROLE_UPDATED: 'admin.role_updated',
  ADMIN_ROLE_DELETED: 'admin.role_deleted',
  REPORT_FILED: 'report.filed',
  REPORT_DECIDED: 'report.decided',
  SETTING_CHANGED: 'platform.setting_changed',
  FEATURE_FLAG_CHANGED: 'platform.feature_flag_changed',
  CMS_PAGE_SAVED: 'platform.cms_page_saved',
  CMS_PAGE_DELETED: 'platform.cms_page_deleted',
  BILLING_PACKAGE_SAVED: 'billing.package_saved',
  BILLING_GATEWAY_SAVED: 'billing.gateway_saved',
  BILLING_ORDER_CREATED: 'billing.order_created',
  BILLING_ORDER_PAID: 'billing.order_paid',
  BILLING_ORDER_FAILED: 'billing.order_failed',
  BILLING_ORDER_VERIFIED: 'billing.order_verified',
  BILLING_ORDER_REJECTED: 'billing.order_rejected',
  BILLING_ORDER_REFUNDED: 'billing.order_refunded',
  BILLING_ORDER_CANCELLED: 'billing.order_cancelled',
  BILLING_WALLET_ADJUSTED: 'billing.wallet_adjusted',
  BILLING_CREDIT_GRANTED: 'billing.credit_granted',
  LISTING_PROMOTED: 'listing.promoted',
} as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];
