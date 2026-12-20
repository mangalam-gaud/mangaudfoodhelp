import type {
  FoodListing,
  OrganizationRecord,
  Reservation,
  UserProfile,
  UserRole,
} from '../types/secondserve';
import { sortListingsByUrgency } from './foodParser.ts';

export const ALLOWED_DEMO_USER_IDS = new Set<string>([
  'user-individual-1',
  'user-ngo-1',
  'user-donor-kes',
  'user-donor-bkc',
  'user-admin-1',
]);

export type PlatformPermission =
  | 'listing:publish'
  | 'listing:sold_out'
  | 'donor:verify_handoff'
  | 'gemini:extract_food'
  | 'claim:create'
  | 'waitlist:join'
  | 'pass:checkin'
  | 'pass:cancel'
  | 'pass:transfer'
  | 'pass:reject_temp'
  | 'pass:breakdown_reassign'
  | 'admin:org_status'
  | 'admin:incident_resolve'
  | 'admin:view_incidents'
  | 'profile:edit';

export function isAllowedDemoUserId(id: string | undefined | null): id is string {
  return typeof id === 'string' && ALLOWED_DEMO_USER_IDS.has(id);
}

export function canUserPerformAction(
  user: UserProfile | null | undefined,
  permission: PlatformPermission,
  resource?: { donorId?: string; claimerId?: string }
): { allowed: boolean; reason?: string } {
  if (!user || user.role === 'visitor') {
    return { allowed: false, reason: 'Authentication required.' };
  }
  if (user.verificationStatus === 'suspended') {
    return { allowed: false, reason: 'Account suspended by Trust Coordinator.' };
  }

  switch (permission) {
    case 'profile:edit':
      return { allowed: true };

    case 'listing:publish':
    case 'listing:sold_out':
    case 'donor:verify_handoff':
    case 'gemini:extract_food': {
      if (user.role !== 'donor' || !user.orgId) {
        return { allowed: false, reason: 'Verified Food Donor clearance required.' };
      }
      if (user.verificationStatus !== 'verified') {
        return { allowed: false, reason: 'Donor account must be verified before operating kitchen actions.' };
      }
      if (resource?.donorId && resource.donorId !== user.orgId) {
        return { allowed: false, reason: 'Cross-kitchen access denied.' };
      }
      return { allowed: true };
    }

    case 'claim:create':
    case 'waitlist:join': {
      if (user.role !== 'individual' && user.role !== 'ngo') {
        return { allowed: false, reason: 'Only Receivers and Verified NGOs can reserve meals.' };
      }
      if (user.role === 'ngo' && user.verificationStatus !== 'verified') {
        return { allowed: false, reason: 'NGO verification is pending coordinator approval.' };
      }
      return { allowed: true };
    }

    case 'pass:checkin':
    case 'pass:cancel':
    case 'pass:transfer': {
      const isOwner = resource?.claimerId ? resource.claimerId === user.id : user.role === 'individual' || user.role === 'ngo';
      if (isOwner && (user.role === 'individual' || user.role === 'ngo')) {
        return { allowed: true };
      }
      if (user.role === 'admin' && permission === 'pass:cancel') {
        return { allowed: true };
      }
      return { allowed: false, reason: 'Not authorized to modify this pickup pass.' };
    }

    case 'pass:reject_temp':
    case 'pass:breakdown_reassign': {
      if (user.role !== 'ngo' || user.verificationStatus !== 'verified') {
        return { allowed: false, reason: 'Action restricted to Verified NGO field teams.' };
      }
      if (resource?.claimerId && resource.claimerId !== user.id) {
        return { allowed: false, reason: 'Cannot modify another NGO team’s dispatch pass.' };
      }
      return { allowed: true };
    }

    case 'admin:org_status':
    case 'admin:incident_resolve':
    case 'admin:view_incidents': {
      if (user.role !== 'admin') {
        return { allowed: false, reason: 'Trust Coordinator clearance required.' };
      }
      return { allowed: true };
    }

    default:
      return { allowed: false, reason: 'Unsupported permission.' };
  }
}

function hasUnlockedBookingForOrg(
  orgId: string,
  user: UserProfile | null,
  viewerReservations: Reservation[]
): boolean {
  if (!user) return false;
  return viewerReservations.some(
    (r) =>
      r.donorId === orgId &&
      r.claimerId === user.id &&
      (r.status === 'reserved' ||
        r.status === 'en_route' ||
        r.status === 'reassigned' ||
        r.status === 'collected')
  );
}

export function redactOrganizationForViewer(
  org: OrganizationRecord,
  user: UserProfile | null,
  viewerReservations: Reservation[]
): OrganizationRecord {
  const isAdmin = !!user && user.role === 'admin';
  const isOwnDonor = !!user && user.role === 'donor' && user.orgId === org.id;
  const hasBooking = hasUnlockedBookingForOrg(org.id, user, viewerReservations);
  const unlocked = isAdmin || isOwnDonor || hasBooking;

  return {
    ...org,
    privateServiceGate: unlocked
      ? org.privateServiceGate
      : 'Hidden until active reservation confirmed',
    maskedLineCode: unlocked ? org.maskedLineCode : 'PIN-MASKED',
  };
}

export function redactListingForViewer(
  listing: FoodListing,
  user: UserProfile | null,
  viewerReservations: Reservation[]
): FoodListing {
  const hasBooking =
    !!user &&
    viewerReservations.some(
      (r) =>
        r.listingId === listing.id &&
        r.claimerId === user.id &&
        (r.status === 'reserved' ||
          r.status === 'en_route' ||
          r.status === 'reassigned' ||
          r.status === 'collected')
    );
  const isOwnerDonor = !!user && user.role === 'donor' && user.orgId === listing.donorId;
  const isAdmin = !!user && user.role === 'admin';
  const unlocked = hasBooking || isOwnerDonor || isAdmin;

  return {
    ...listing,
    gateUnlocked: unlocked,
    serviceGateInstructions: unlocked ? listing.serviceGateInstructions : undefined,
  };
}

export function filterVisibleListingsForViewer(
  allListings: FoodListing[],
  user: UserProfile | null,
  nowMs: number
): FoodListing[] {
  if (!user || user.role === 'visitor' || user.role === 'individual' || user.role === 'ngo') {
    return sortListingsByUrgency(allListings, nowMs);
  }
  if (user.role === 'admin') {
    return [...allListings].sort((a, b) => a.expiresAt - b.expiresAt);
  }
  // Donor sees active public feed + strictly own kitchen's closed/past batches
  return allListings
    .filter(
      (l) =>
        (l.status === 'active' && l.expiresAt > nowMs && l.remainingPortions > 0) ||
        l.donorId === user.orgId
    )
    .sort((a, b) => a.expiresAt - b.expiresAt);
}

const PUBLIC_DESTINATIONS = new Set(['feed', 'kitchens', 'impact', 'auth']);
const CLAIMER_DESTINATIONS = new Set(['feed', 'passes', 'kitchens', 'impact', 'profile']);
const DONOR_DESTINATIONS = new Set(['donor_overview', 'donor_handoffs', 'feed', 'kitchens', 'impact', 'profile']);
const ADMIN_DESTINATIONS = new Set(['approvals', 'incidents', 'feed', 'kitchens', 'impact', 'profile']);

export function validateAgentNavigationTarget(
  destination: string,
  role: UserRole
): { allowed: boolean; reason?: string } {
  if (role === 'admin' && ADMIN_DESTINATIONS.has(destination)) return { allowed: true };
  if (role === 'donor' && DONOR_DESTINATIONS.has(destination)) return { allowed: true };
  if ((role === 'individual' || role === 'ngo') && CLAIMER_DESTINATIONS.has(destination)) {
    return { allowed: true };
  }
  if (role === 'visitor' && PUBLIC_DESTINATIONS.has(destination)) return { allowed: true };
  return {
    allowed: false,
    reason: `Workspace section "${destination}" is not accessible for role "${role}".`,
  };
}
