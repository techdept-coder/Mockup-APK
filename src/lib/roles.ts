import type { MemberRole, Role } from './types';

export const ROLE_LABELS: Record<Role, string> = {
  spark_admin: 'Spark Admin',
  assistant: 'Spark Assistant',
  salon_client: 'Salon',
};

export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
};

export function canReviewReports(role: Role | null): boolean {
  return role === 'spark_admin' || role === 'assistant';
}

export function canSeeSyncDiagnostics(role: Role | null): boolean {
  return role === 'spark_admin';
}

export function canAddQuests(role: Role | null, memberRole: MemberRole | undefined): boolean {
  return canReviewReports(role) || memberRole === 'owner' || memberRole === 'admin';
}

export const canLogAbsences = canAddQuests;
export const canManagePhorest = canAddQuests;
