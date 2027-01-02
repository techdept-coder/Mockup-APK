import { api, dataOf, succeeded } from '../../api/backend';
import type { Schemas } from '../../api/client';
import { clearTokens, getTokens, setTokens } from '../../api/tokens';
import type { MemberRole, PhorestState, Role, Salon, Stylist, SyncStatus, User } from '../../lib/types';

/** Who is signed in and what they can see, from `/auth/me`, `/organizations/active`, `/branches` and `/crm/connection`. */
export interface LiveAccount {
  user: User;
  organization: { id: string; name: string } | null;
  salons: Salon[];
  phorest: PhorestState;
  /** From `/onboarding`. Null when the API couldn't say. */
  onboarded: boolean | null;
}

const ROLES: Record<string, Role> = { ADMIN: 'spark_admin', ASSISTANT: 'assistant' };

export function memberRoleOf(role: string | undefined): MemberRole | undefined {
  return role === 'owner' || role === 'admin' || role === 'member' ? role : undefined;
}

export function syncStatusOf(state: Schemas['DashboardSyncDto']['state'] | undefined): SyncStatus {
  switch (state) {
    case 'OK':
      return 'ok';
    case 'STALE':
      return 'stale';
    case 'SYNCING':
      return 'syncing';
    case 'ERROR':
    case 'NEEDS_ATTENTION':
      return 'error';
    default:
      return 'not_connected';
  }
}

function sessionSaved(session: Schemas['AuthSessionDto']) {
  setTokens({ accessToken: session.accessToken, refreshToken: session.refreshToken });
}

export async function signIn(email: string, password: string): Promise<void> {
  sessionSaved(await dataOf(api.POST('/api/v1/auth/sign-in', { body: { email: email.trim(), password } })));
}

export async function signUp(name: string, email: string, password: string, organizationName: string): Promise<void> {
  sessionSaved(await dataOf(api.POST('/api/v1/auth/sign-up', { body: { name, email: email.trim(), password, organizationName } })));
}

export async function forgotPassword(email: string): Promise<void> {
  await succeeded(api.POST('/api/v1/auth/forgot-password', { body: { email: email.trim() } }));
}

/** Ends the session on the API too, when it can. Signing out here never waits on the network to succeed. */
export async function signOut(): Promise<void> {
  const tokens = getTokens();
  clearTokens();
  if (!tokens) return;
  await succeeded(api.POST('/api/v1/auth/sign-out', { body: { refreshToken: tokens.refreshToken } })).catch(() => undefined);
}

export async function loadAccount(): Promise<LiveAccount> {
  const me = await dataOf(api.GET('/api/v1/auth/me'));
  const membership = me.memberships.find((item) => item.organization.id === me.activeOrganizationId) ?? me.memberships[0];
  const memberRole = memberRoleOf(membership?.role);
  const role: Role = (me.user.platformRole && ROLES[me.user.platformRole]) || 'salon_client';
  if (!me.activeOrganizationId && !membership) {
    return { user: { id: me.user.id, email: me.user.email, name: me.user.name, role, salonIds: [] }, organization: null, salons: [], phorest: notConnected(), onboarded: null };
  }
  const [organization, branches, crm, onboarding] = await Promise.all([
    dataOf(api.GET('/api/v1/organizations/active')),
    dataOf(api.GET('/api/v1/branches')).catch(() => []),
    dataOf(api.GET('/api/v1/crm/connection')).catch(() => null),
    dataOf(api.GET('/api/v1/onboarding')).catch(() => null),
  ]);
  const syncStatus = crm ? syncStatusOf(crm.sync.state) : 'not_connected';
  const lastSyncedAt = crm?.sync.lastSyncedAt ?? null;
  const active = branches.filter((branch) => branch.active);
  const salons: Salon[] = active.length
    ? active.map((branch) => ({
        id: branch.id,
        name: organization.name,
        location: active.length > 1 ? branch.name : undefined,
        timezone: branch.timeZone,
        currency: branch.currency,
        syncStatus,
        lastSyncedAt,
        memberRole,
      }))
    : [{ id: organization.id, name: organization.name, timezone: 'Australia/Brisbane', currency: 'AUD', syncStatus, lastSyncedAt, memberRole }];
  return {
    user: { id: me.user.id, email: me.user.email, name: me.user.name, role, salonIds: salons.map((salon) => salon.id) },
    organization: { id: organization.id, name: organization.name },
    salons,
    phorest: crm
      ? { connected: crm.status === 'ACTIVE', businessId: crm.accountId ?? crm.displayName, lastSyncedAt }
      : notConnected(),
    // `complete` stays false on accounts that finished every step before it was recorded, so no next step counts too.
    onboarded: onboarding ? onboarding.complete || onboarding.nextStep === null : null,
  };
}

function notConnected(): PhorestState {
  return { connected: false, businessId: '', lastSyncedAt: null };
}

/** The branch a call is limited to. A salon with no branches is the organization itself, and gets every branch. */
export function branchOf(salon: Salon, account: LiveAccount): string | undefined {
  return salon.id === account.organization?.id ? undefined : salon.id;
}

export async function loadStylists(branchId: string | undefined): Promise<Stylist[]> {
  const rows = await dataOf(api.GET('/api/v1/stylists', { params: { query: { branchId } } }));
  return rows.filter((row) => row.active).map((row) => ({ id: row.id, displayName: row.displayName }));
}
