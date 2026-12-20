import type {
  AllergenType,
  DietType,
  FoodListing,
  ImpactMetrics,
  IncidentLog,
  OrganizationRecord,
  PackagingType,
  Reservation,
  UserProfile,
} from '../types/secondserve';
import { sortListingsByUrgency } from './foodParser';
import { haversineDistanceKm } from './geoDirections';

export type FeedSortMode = 'soonest' | 'nearest';

export interface ListingFilterOptions {
  searchQuery: string;
  channel: 'all' | 'open' | 'ngo_only';
  diet: 'all' | DietType;
  packaging: 'all' | PackagingType;
  excludedAllergens: AllergenType[];
  sortBy: FeedSortMode;
  userLat?: number | null;
  userLng?: number | null;
}

export function filterAndSortListings(
  listings: FoodListing[],
  nowMs: number,
  options: ListingFilterOptions
): FoodListing[] {
  const active = sortListingsByUrgency(listings, nowMs);
  const query = options.searchQuery.trim().toLowerCase();

  const filtered = active.filter((item) => {
    if (options.channel !== 'all' && item.venueMode !== options.channel) return false;
    if (options.diet !== 'all' && item.diet !== options.diet) return false;
    if (options.packaging !== 'all' && item.packaging !== options.packaging) return false;
    if (options.excludedAllergens.some((ex) => item.allergens.includes(ex))) return false;

    if (query) {
      const haystack = `${item.dishName} ${item.donorName} ${item.neighborhood} ${item.corridorZone}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  if (options.sortBy === 'nearest' && options.userLat != null && options.userLng != null) {
    return [...filtered].sort((a, b) => {
      const distA = haversineDistanceKm(options.userLat, options.userLng, a.geoLat, a.geoLng) ?? 9999;
      const distB = haversineDistanceKm(options.userLat, options.userLng, b.geoLat, b.geoLng) ?? 9999;
      if (distA !== distB) return distA - distB;
      return a.expiresAt - b.expiresAt;
    });
  }

  return filtered;
}

export interface WorkspaceNotification {
  id: string;
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
  targetView?: string;
}

export function buildRoleNotifications(params: {
  user: UserProfile | null;
  myReservations: Reservation[];
  donorReservations: Reservation[];
  organizations: OrganizationRecord[];
  incidents: IncidentLog[];
  nowMs: number;
}): WorkspaceNotification[] {
  const { user, myReservations, donorReservations, organizations, incidents, nowMs } = params;
  if (!user || user.role === 'visitor') return [];

  const alerts: WorkspaceNotification[] = [];

  if (user.role === 'individual' || user.role === 'ngo') {
    for (const pass of myReservations) {
      if (pass.status === 'reserved') {
        const minsLeft = Math.max(0, Math.ceil((pass.checkInDeadlineAt - nowMs) / 60_000));
        alerts.push({
          id: `checkin-${pass.id}`,
          title: `Check in for ${pass.dishName}`,
          detail: `Pickup code ${pass.pickupCode} · Confirm "On My Way" within ${minsLeft}m.`,
          severity: minsLeft <= 3 ? 'critical' : 'warning',
          targetView: 'passes',
        });
      } else if (pass.status === 'en_route') {
        const minsLeft = Math.max(0, Math.ceil((pass.arrivalDeadlineAt - nowMs) / 60_000));
        alerts.push({
          id: `arrival-${pass.id}`,
          title: `En route to ${pass.donorName}`,
          detail: `Arrival window closes in ${minsLeft}m · Show pass ${pass.pickupCode}.`,
          severity: minsLeft <= 5 ? 'warning' : 'info',
          targetView: 'passes',
        });
      }
    }
  }

  if (user.role === 'donor') {
    const incoming = donorReservations.filter(
      (r) => r.status === 'reserved' || r.status === 'en_route'
    );
    if (incoming.length > 0) {
      alerts.push({
        id: 'donor-incoming',
        title: `${incoming.length} incoming kitchen pickup${incoming.length > 1 ? 's' : ''}`,
        detail: `Latest code ${incoming[0].pickupCode} for ${incoming[0].claimerName}.`,
        severity: 'info',
        targetView: 'handoffs',
      });
    }
  }

  if (user.role === 'admin') {
    const pendingOrgs = organizations.filter((o) => o.verificationStatus === 'pending');
    if (pendingOrgs.length > 0) {
      alerts.push({
        id: 'admin-pending-orgs',
        title: `${pendingOrgs.length} partner${pendingOrgs.length > 1 ? 's' : ''} awaiting approval`,
        detail: `${pendingOrgs[0].name} (${pendingOrgs[0].corridorZone}) ready for review.`,
        severity: 'warning',
        targetView: 'approvals',
      });
    }
    const openIncidents = incidents.filter((i) => !i.resolved);
    if (openIncidents.length > 0) {
      alerts.push({
        id: 'admin-open-incidents',
        title: `${openIncidents.length} open safety log${openIncidents.length > 1 ? 's' : ''}`,
        detail: openIncidents[0].summary,
        severity: 'critical',
        targetView: 'incidents',
      });
    }
  }

  return alerts;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildImpactCsv(impact: ImpactMetrics): string {
  const rows: Array<Array<string | number>> = [
    ['Section', 'Metric / Partner', 'Neighborhood', 'Meals Rescued', 'Weight (kg)', 'Notes'],
    ['Summary', 'Total Meals Shared', 'Mumbai Network', impact.mealsSaved, impact.weightRescuedKg, `CO2 Prevented: ${impact.co2PreventedKg} kg`],
    ...impact.topDonors.map((d) => [
      'Top Kitchen Partner',
      d.name,
      d.neighborhood,
      d.mealsRescued,
      d.weightKg,
      'Verified Partner',
    ]),
    ...impact.kitchenInsights.map((k) => [
      'Surplus Insight',
      `${k.donorName} — ${k.dishName}`,
      'Mumbai Corridor',
      k.avgWeeklySurplusPortions,
      Number((k.avgWeeklySurplusPortions * 0.4).toFixed(1)),
      k.recommendation,
    ]),
  ];

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}
