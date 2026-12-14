/** Response shapes the web app reads from the API. */

export interface LocationSummary {
  id: string;
  addressLine: string | null;
  ward: string | null;
  municipality: string | null;
  district: string | null;
  province: string | null;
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
    [location.addressLine, location.municipality, location.district].filter(Boolean).join(', ') ||
    'Location set'
  );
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
