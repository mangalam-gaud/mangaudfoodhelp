import type {
  FoodListing,
  Reservation,
  UserProfile,
} from '../types/secondserve';

export interface ClaimValidationResult {
  allowed: boolean;
  reason?: string;
}

export const INDIVIDUAL_MIN_PORTIONS = 1;
export const INDIVIDUAL_MAX_PORTIONS = 4;
export const NGO_BULK_MIN_PORTIONS = 10;
export const NGO_MAX_PORTIONS = 350;
export const CHECK_IN_WINDOW_MS = 7 * 60 * 1000;
export const ARRIVAL_WINDOW_MS = 20 * 60 * 1000;

export function validateClaimRequest(
  user: UserProfile,
  listing: FoodListing,
  requestedPortions: number,
  nowMs: number
): ClaimValidationResult {
  if (user.role === 'visitor' || user.role === 'donor' || user.role === 'admin') {
    return {
      allowed: false,
      reason: 'Sign in as an Individual Claimer or Verified NGO to reserve meals.',
    };
  }
  if (user.verificationStatus === 'suspended') {
    return {
      allowed: false,
      reason: 'Account suspended by Platform Trust Admin due to policy violation.',
    };
  }
  if (user.verificationStatus !== 'verified' && user.role === 'ngo') {
    return {
      allowed: false,
      reason: 'NGO verification (Darpan ID) is pending admin approval before bulk claims.',
    };
  }
  if (user.cooldownUntil && user.cooldownUntil > nowMs) {
    const mins = Math.ceil((user.cooldownUntil - nowMs) / 60000);
    return {
      allowed: false,
      reason: `Booking cooldown active for ${mins} more min due to missed pickup.`,
    };
  }
  if (!listing.freshnessAttested || !listing.chefAllergenConfirmed) {
    return {
      allowed: false,
      reason: 'Listing has not completed chef allergen and freshness sign-off.',
    };
  }
  if (listing.status !== 'active' || listing.expiresAt <= nowMs) {
    return {
      allowed: false,
      reason: 'This meal batch has expired or closed.',
    };
  }
  if (nowMs >= listing.gateLockAt) {
    return {
      allowed: false,
      reason: 'Kitchen gate-lock window reached (15 min before closing). New claims are closed.',
    };
  }
  if (!Number.isInteger(requestedPortions) || requestedPortions <= 0) {
    return {
      allowed: false,
      reason: 'Portion count must be a positive whole number.',
    };
  }

  if (user.role === 'individual') {
    if (listing.venueMode === 'ngo_only') {
      return {
        allowed: false,
        reason: 'Enterprise hotel bulk batches route exclusively to Verified NGOs.',
      };
    }
    if (requestedPortions < INDIVIDUAL_MIN_PORTIONS || requestedPortions > INDIVIDUAL_MAX_PORTIONS) {
      return {
        allowed: false,
        reason: 'Individual claimers may reserve 1 to 4 portions per meal window.',
      };
    }
  }

  if (user.role === 'ngo') {
    const minRequired =
      listing.venueMode === 'ngo_only' && listing.remainingPortions >= NGO_BULK_MIN_PORTIONS
        ? NGO_BULK_MIN_PORTIONS
        : 1;
    if (requestedPortions < minRequired || requestedPortions > NGO_MAX_PORTIONS) {
      return {
        allowed: false,
        reason: `Verified NGOs must claim between ${minRequired} and ${NGO_MAX_PORTIONS} portions for bulk batches.`,
      };
    }
  }

  if (requestedPortions > listing.remainingPortions) {
    return {
      allowed: false,
      reason:
        listing.remainingPortions === 0
          ? 'Stock ran out — all portions have already been claimed.'
          : `Only ${listing.remainingPortions} portions remain available.`,
    };
  }

  return { allowed: true };
}

export function applyAtomicClaim(
  listing: FoodListing,
  requestedPortions: number
): { ok: boolean; updatedListing: FoodListing; reason?: string } {
  if (listing.status !== 'active' || listing.remainingPortions < requestedPortions || requestedPortions <= 0) {
    return {
      ok: false,
      updatedListing: listing,
      reason:
        listing.remainingPortions === 0
          ? 'Stock has run out.'
          : `Insufficient stock (${listing.remainingPortions} left).`,
    };
  }

  const nextRemaining = Math.max(0, listing.remainingPortions - requestedPortions);
  return {
    ok: true,
    updatedListing: {
      ...listing,
      remainingPortions: nextRemaining,
      status: nextRemaining === 0 ? 'claimed_out' : 'active',
    },
  };
}

export function checkReservationTimeouts(
  reservation: Reservation,
  nowMs: number
): 'ok' | 'no_show_checkin' | 'no_show_arrival' {
  if (reservation.status === 'reserved' && nowMs > reservation.checkInDeadlineAt) {
    return 'no_show_checkin';
  }
  if (
    (reservation.status === 'reserved' || reservation.status === 'en_route') &&
    nowMs > reservation.arrivalDeadlineAt
  ) {
    return 'no_show_arrival';
  }
  return 'ok';
}
