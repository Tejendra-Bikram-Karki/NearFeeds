/** Response shapes the web app reads from the API. */

import {
  type SectorField,
  type SectorFieldType,
  type SectorFieldValue,
  countryName,
  formatMoney,
} from '@nearfeeds/constants';

export interface LocationSummary {
  id: string;
  addressLine: string | null;
  ward: string | null;
  municipality: string | null;
  district: string | null;
  province: string | null;
  /** ISO 3166-1 alpha-2, such as "NP" or "US". */
  countryCode: string | null;
  source: string;
}

export interface CandidateProfile {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  headline: string | null;
  summary: string | null;
  expectedSalaryMin: number | null;
  expectedSalaryMax: number | null;
  /** ISO 4217 currency of the expected salary. */
  salaryCurrency: string;
  availability: string;
  employmentTypes: string[];
  workModes: string[];
  preferredRadiusKm: number;
  visibility: 'private' | 'employer_discoverable' | 'public';
  isPaused: boolean;
  hideContact: boolean;
  gender: string | null;
  dateOfBirth: string | null;
  location: LocationSummary | null;
  resume: { id: string; fileName: string; sizeBytes: number } | null;
  resumeDocumentId: string | null;
  experiences: {
    id: string;
    title: string;
    companyName: string;
    employmentType: string | null;
    location: string | null;
    startDate: string;
    endDate: string | null;
    description: string | null;
  }[];
  educations: {
    id: string;
    level: string;
    institution: string;
    fieldOfStudy: string | null;
    startYear: number | null;
    endYear: number | null;
    grade: string | null;
  }[];
  skills: { id: string; name: string; years: number | null }[];
  languages: { code: string; name: string; proficiency: string }[];
  completeness: { percent: number; missing: string[] };
  totalExperienceMonths: number;
  categories: { id: string; name: string }[];
}

export interface MyOrganization {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended' | 'closed';
  verification: 'unverified' | 'pending' | 'verified' | 'rejected';
  roles: { key: string; name: string }[];
}

export interface Organization {
  id: string;
  slug: string;
  name: string;
  legalName: string | null;
  type: string;
  industry: string | null;
  size: string | null;
  description: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  panNumber: string | null;
  registrationNumber: string | null;
  foundedYear: number | null;
  status: 'active' | 'suspended' | 'closed';
  statusReason: string | null;
  aiReviewEnabled: boolean;
  verification: 'unverified' | 'pending' | 'verified' | 'rejected';
  branchCount: number;
  memberCount: number;
  me: {
    memberId: string;
    roles: { id: string; key: string; name: string }[];
    permissions: string[];
    isOwner: boolean;
  };
}

export interface Branch {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  isHeadquarters: boolean;
  isActive: boolean;
  location: LocationSummary;
}

export interface Role {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface Member {
  id: string;
  title: string | null;
  joinedAt: string;
  user: { id: string; fullName: string; email: string | null; phone: string | null };
  roles: { id: string; key: string; name: string }[];
}

export interface Invitation {
  id: string;
  email: string;
  expiresAt: string;
  role: { id: string; key: string; name: string };
  invitedBy: { fullName: string };
}

export function areaName(location: LocationSummary | null): string {
  if (!location) return 'Not set';
  return (
    [
      location.addressLine,
      location.municipality,
      location.district,
      location.countryCode ? countryName(location.countryCode) : null,
    ]
      .filter(Boolean)
      .join(', ') || 'Pinned on the map'
  );
}

/** "Anywhere", "Anywhere in Germany", "Bavaria, Germany" for a remote job. */
export function remoteArea(job: {
  remoteDistrict: string | null;
  remoteProvince: string | null;
  remoteCountryCode?: string | null;
}): string {
  const country = job.remoteCountryCode ? countryName(job.remoteCountryCode) : null;
  const parts = [job.remoteDistrict, job.remoteProvince].filter(Boolean);
  if (!parts.length) return country ? `Anywhere in ${country}` : 'Anywhere';
  return [...parts, country].filter(Boolean).join(', ');
}

export const MISSING_LABEL: Record<string, string> = {
  headline: 'Add a headline',
  summary: 'Write a short summary (50+ characters)',
  location: 'Set your discovery location',
  experience: 'Add work experience',
  education: 'Add education',
  skills: 'Add at least 3 skills',
  languages: 'Add languages you speak',
  preferences: 'Set job types and expected salary',
  resume: 'Upload a resume',
};

export interface Category {
  id: string;
  slug?: string;
  name: string;
}

export interface Place {
  id: string;
  name: string;
  district: string | null;
  province: string | null;
  countryCode: string | null;
  lat: number;
  lng: number;
}

export interface MatchSummary {
  score: number;
  reasons: string[];
  missing?: string[];
}

export interface JobCard {
  id: string;
  title: string;
  publishedAt: string;
  expiresAt: string;
  category: Category | null;
  organization: {
    id: string;
    name: string;
    slug: string;
    verification: MyOrganization['verification'];
  };
  /** The site an imported job came from. */
  sourceName?: string | null;
  area: string | null;
  employmentType: string;
  workMode: string;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  distanceKm: number | null;
  match: MatchSummary | null;
  /** A boost running now: premium jobs come first and reach farther. */
  boost?: 'premium' | 'featured' | null;
  /** The workplace (a business address); absent for remote jobs. */
  workplace?: { lat: number; lng: number };
}

export interface JobDiscoveryMeta {
  total: number;
  nextCursor: number | null;
  radiusKm: number;
  expansion: { radiusKm: number; count: number }[];
  remote: JobCard[];
  signedIn: boolean;
  hasProfile: boolean;
}

export interface EmployerJob {
  id: string;
  /** On the employer jobs list only. */
  applicants?: number;
  newApplicants?: number;
  title: string;
  description: string;
  status: string;
  displayStatus: string;
  moderationReason: string | null;
  lifetimeDays: number;
  publishedAt: string | null;
  expiresAt: string | null;
  closedAt: string | null;
  updatedAt: string;
  category: Category | null;
  branch: { id: string; name: string; location: LocationSummary } | null;
  employmentType: string;
  workMode: string;
  openings: number;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  salaryVisible: boolean;
  minExperienceYears: number | null;
  educationLevel: string | null;
  benefits: string[];
  remoteCountryCode: string | null;
  remoteDistrict: string | null;
  remoteProvince: string | null;
  requiredSkills: { id: string; name: string }[];
  preferredSkills: { id: string; name: string }[];
  screeningQuestions: ScreeningQuestion[];
  /** Extra fields an admin added to job posts. */
  customFields?: Record<string, string | number | boolean>;
  paidAt?: string | null;
  promotionTier?: 'premium' | 'featured' | null;
  promotedUntil?: string | null;
}

/** A screening question; applicants see only id, prompt and kind. */
export interface ScreeningQuestion {
  id: string;
  prompt: string;
  kind: 'yes_no' | 'number' | 'text';
  mustHave?: boolean;
  ideal?: 'yes' | 'no';
  min?: number;
}

/** An answer as the employer sees it. `meets` is null for short answers. */
export interface ScreeningAnswer extends ScreeningQuestion {
  answer: boolean | number | string;
  meets: boolean | null;
}

/** An AI evaluation of an applicant, made from anonymised data. */
export interface AiReview {
  score: number;
  verdict: 'strong' | 'good' | 'possible' | 'weak';
  summary: string;
  strengths: string[];
  gaps: string[];
  questions: string[];
  model: string;
  reviewedAt: string;
}

export interface PublicJob extends EmployerJob {
  organization: {
    id: string;
    name: string;
    slug: string;
    verification: MyOrganization['verification'];
    website: string | null;
  };
  workplace: { lat: number; lng: number } | null;
  /** A job from another site: people apply there. */
  external?: { sourceName: string; applyUrl: string } | null;
  details?: FieldDetail[];
}

/** "NPR 25,000 to 40,000 a month", "From $3,000 a month"... */
export function formatSalary(
  min: number | null,
  max: number | null,
  currency: string,
): string | null {
  const f = (n: number) => formatMoney(n, currency);
  if (min !== null && max !== null)
    return min === max ? `${f(min)} a month` : `${f(min)} to ${f(max)} a month`;
  if (min !== null) return `From ${f(min)} a month`;
  if (max !== null) return `Up to ${f(max)} a month`;
  return null;
}

export function formatDistance(km: number | null): string | null {
  if (km === null) return null;
  return km < 1 ? 'Under 1 km' : `${km} km away`;
}

/** One of my applications, as the candidate sees it. */
export interface MyApplication {
  id: string;
  status: string;
  coverNote: string | null;
  matchScore: number | null;
  submittedAt: string;
  withdrawnAt: string | null;
  updatedAt: string;
  resumeFileName: string | null;
  canWithdraw: boolean;
  job: {
    id: string;
    title: string;
    displayStatus: string;
    employmentType: string | null;
    workMode: string | null;
    area: string | null;
    organization: { name: string; slug: string; verification: string };
  };
  nextInterview: CandidateInterview | null;
  events?: { type: string; toStatus: string | null; createdAt: string }[];
}

/** An upcoming interview, as the candidate sees it. */
export interface CandidateInterview {
  scheduledAt: string;
  durationMinutes: number;
  mode: string;
  location: string | null;
  messageToCandidate: string | null;
}

/** An applicant in the employer's list. */
export interface OrgApplicant {
  id: string;
  status: string;
  submittedAt: string;
  matchScore: number | null;
  screeningPassed: boolean | null;
  aiScore: number | null;
  coverNote: string | null;
  hasResume: boolean;
  updatedAt: string;
  job: { id: string; title: string };
  assignee: { memberId: string; name: string } | null;
  nextInterview: { scheduledAt: string; mode: string } | null;
  candidate: {
    fullName: string;
    headline: string | null;
    area: string | null;
    totalExperienceMonths: number;
    skills: string[];
  };
}

/** One application as the employer sees it, with the profile the candidate sent. */
export interface OrgApplicationDetail {
  id: string;
  status: string;
  coverNote: string | null;
  matchScore: number | null;
  screeningPassed: boolean | null;
  screeningAnswers: ScreeningAnswer[];
  aiReview: AiReview | null;
  /** Whether the server has a Gemini key for AI evaluation. */
  aiAvailable: boolean;
  /** Whether this employer turned AI evaluation on. */
  aiEnabled: boolean;
  submittedAt: string;
  withdrawnAt: string | null;
  job: { id: string; title: string; status: string };
  profile: {
    fullName?: string;
    headline?: string | null;
    summary?: string | null;
    area?: string | null;
    availability?: string;
    employmentTypes?: string[];
    workModes?: string[];
    expectedSalaryMin?: number | null;
    expectedSalaryMax?: number | null;
    salaryCurrency?: string;
    totalExperienceMonths?: number;
    experiences?: {
      id: string;
      title: string;
      companyName: string;
      startDate: string;
      endDate: string | null;
      description?: string | null;
    }[];
    educations?: {
      id: string;
      level: string;
      institution: string;
      fieldOfStudy?: string | null;
      endYear?: number | null;
    }[];
    skills?: { name: string; years?: number | null }[];
    languages?: { name: string; proficiency: string }[];
    contact: { email: string | null; phone: string | null } | null;
    snapshotAt?: string;
  };
  resume: { fileName: string; sizeBytes: number } | null;
  assignee: { memberId: string; name: string } | null;
  interviews: OrgInterview[];
  events: {
    id: string;
    type: string;
    fromStatus: string | null;
    toStatus: string | null;
    note: string | null;
    metadata: Record<string, unknown> | null;
    createdAt: string;
    actorName: string | null;
  }[];
  can: { move: boolean; assign: boolean; note: boolean; schedule: boolean };
}

export interface OrgInterview {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  mode: string;
  location: string | null;
  messageToCandidate: string | null;
  status: 'scheduled' | 'completed' | 'cancelled';
  completedAt: string | null;
  interviewer: { memberId: string; name: string } | null;
  recommendation: string | null;
  feedback: string | null;
  canComplete: boolean;
  canCancel: boolean;
}

/** A teammate an application can be handed to. */
export interface Assignee {
  memberId: string;
  name: string;
  title: string | null;
  roles: string[];
  isMe: boolean;
}

/** "Sat 21 Dec, 10:30" in the viewer's time zone. */
export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

/** "3 yrs 2 mos" from months. */
export function experienceLabel(months: number): string {
  if (months < 1) return 'No work history';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr${y > 1 ? 's' : ''}` : '', m ? `${m} mo${m > 1 ? 's' : ''}` : '']
    .filter(Boolean)
    .join(' ');
}

/** One in-app notification. */
export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86_400);
  if (d === 1) return 'yesterday';
  return d < 7 ? `${d} days ago` : new Date(iso).toLocaleDateString('en-GB');
}

/** A post in the nearby feed. */
export interface FeedPost {
  id: string;
  kind: 'update' | 'hiring' | 'seeking' | 'question';
  body: string;
  createdAt: string;
  author: { id: string; name: string; headline: string | null; avatarId: string | null };
  area: { id: string; name: string; district: string };
  distanceKm: number | null;
  /** Photo document ids, in order. */
  images: string[];
  reactionCount: number;
  commentCount: number;
  repostCount: number;
  /** This post shares another post (repostOf is null if that post is gone). */
  isRepost: boolean;
  repostOf: SharedPost | null;
  reactions: { type: 'like' | 'celebrate' | 'support' | 'insightful'; count: number }[];
  myReaction: 'like' | 'celebrate' | 'support' | 'insightful' | null;
  mine: boolean;
}

/** The original post shown inside a repost. */
export interface SharedPost {
  id: string;
  kind: FeedPost['kind'];
  body: string;
  createdAt: string;
  author: FeedPost['author'];
  area: FeedPost['area'];
  images: string[];
}

export interface FeedComment {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; headline: string | null; avatarId: string | null };
  canDelete: boolean;
}

/** A person as shown in messages. */
export interface ChatPerson {
  id: string;
  name: string;
  headline: string | null;
  avatarId: string | null;
  active: boolean;
}

export interface ConversationSummary {
  id: string;
  person: ChatPerson;
  lastMessage: { body: string; mine: boolean } | null;
  lastMessageAt: string;
  unread: number;
}

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  mine: boolean;
}

export interface ChatMeta {
  person: ChatPerson;
  otherReadAt: string | null;
  isRequest: boolean;
  blockedByMe: boolean;
  canSend: boolean;
  hasOlder: boolean;
}

/** A member's profile page (like a LinkedIn profile). */
export interface PersonProfile {
  id: string;
  name: string;
  headline: string | null;
  avatarId: string | null;
  coverId: string | null;
  area: string | null;
  memberSince: string;
  isMe: boolean;
  canMessage: boolean;
  /** Only on my own profile. */
  visibility?: string;
  /** False when the owner keeps work history private. */
  workVisible: boolean;
  about: string | null;
  experiences: {
    id: string;
    title: string;
    companyName: string;
    employmentType: string | null;
    location: string | null;
    startDate: string;
    endDate: string | null;
    description: string | null;
  }[];
  educations: {
    id: string;
    level: string;
    institution: string;
    fieldOfStudy: string | null;
    startYear: number | null;
    endYear: number | null;
  }[];
  skills: { id: string; name: string }[];
  languages: { code: string; name: string; proficiency: string }[];
  organizations: { title: string | null; name: string; slug: string; verification: string }[];
  postCount: number;
}

/** A sector of the platform (jobs, shops, restaurants...). */
export interface Sector {
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  isActive: boolean;
  sortOrder: number;
  kind: 'job' | 'place' | 'offer' | 'tour' | 'people' | 'media' | 'event';
  /** Extra listing fields a platform admin defined for this sector. */
  fields: SectorField[];
  /** Ships with NearFeeds: can be switched off but not deleted. */
  isBuiltIn: boolean;
}

export interface AdminSector extends Sector {
  categories: number;
  liveListings: number;
}

/** One sector with everything a platform admin can change. */
export interface AdminSectorDetail extends Sector {
  liveListings: number;
  totalListings: number;
  categories: {
    id: string;
    slug: string;
    name: string;
    isActive: boolean;
    sortOrder: number;
    listings: number;
  }[];
}

/** A listing's extra field value with its label. */
export interface FieldDetail {
  key: string;
  label: string;
  type: SectorFieldType;
  value: SectorFieldValue;
}

export type BusinessKind = 'place' | 'offer' | 'tour';

/** A place, offer or tour in a list. */
export interface ListingCard {
  id: string;
  title: string;
  publishedAt: string | null;
  sector: { slug: string; name: string };
  category: { slug: string; name: string } | null;
  organization: { name: string; slug: string; verification: string };
  area: string | null;
  kind: BusinessKind;
  priceMin: number | null;
  priceMax: number | null;
  currency: string;
  priceUnit: string | null;
  discountPercent: number | null;
  endsAt: string | null;
  durationDays: number | null;
  imageId: string | null;
  /** Extra fields the sector shows on cards. */
  highlights?: FieldDetail[];
  distanceKm: number | null;
  /** Where it is, for the map (absent on older API responses). */
  pin?: { lat: number; lng: number } | null;
  boost?: 'premium' | 'featured' | null;
}

export interface ListingPage {
  data: ListingCard[];
  total: number;
  page: number;
  pageSize: number;
}

/** A business listing as its organization sees it. */
export interface BusinessListing {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  status: string;
  displayStatus: string;
  moderationReason: string | null;
  lifetimeDays: number;
  publishedAt: string | null;
  expiresAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sector: { slug: string; name: string; icon: string | null };
  category: { id: string; slug: string; name: string } | null;
  branch: { id: string; name: string; location: LocationSummary } | null;
  /** The listing's own map pin, when it is not at the branch address. */
  spot: LocationSummary | null;
  kind: BusinessKind;
  priceMin: number | null;
  priceMax: number | null;
  currency: string;
  priceUnit: string | null;
  discountPercent: number | null;
  offerCode: string | null;
  startsAt: string | null;
  endsAt: string | null;
  durationDays: number | null;
  phone: string | null;
  website: string | null;
  openingHours: string | null;
  features: string[];
  imageIds: string[];
  customFields: Record<string, SectorFieldValue>;
  details: FieldDetail[];
  /** "vendor" when a business posted it, "osm" when imported from OpenStreetMap. */
  source: string;
  externalId: string | null;
  promotionTier?: 'premium' | 'featured' | null;
  promotedUntil?: string | null;
}

export interface PublicListing extends Omit<BusinessListing, 'moderationReason'> {
  organization: {
    id: string;
    name: string;
    slug: string;
    verification: string;
    website: string | null;
  };
  place: { lat: number; lng: number } | null;
}

export const listingImageUrl = (id: string) => `/api/v1/listings/media/${id}`;

/** "NPR 150 to NPR 450 per plate", "From €20 per night". */
export function formatPrice(
  min: number | null,
  max: number | null,
  unit: string | null,
  currency: string,
): string | null {
  const f = (n: number) => formatMoney(n, currency);
  const u = unit ? ` ${unit}` : '';
  if (min !== null && max !== null)
    return min === max ? `${f(min)}${u}` : `${f(min)} to ${f(max)}${u}`;
  if (min !== null) return `From ${f(min)}${u}`;
  if (max !== null) return `Up to ${f(max)}${u}`;
  return null;
}
