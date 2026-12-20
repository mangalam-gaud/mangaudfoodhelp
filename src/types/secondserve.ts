export type Language = 'en' | 'hi' | 'mr' | 'gu';

export type UserRole = 'visitor' | 'individual' | 'ngo' | 'donor' | 'admin';

export type VenueMode = 'open' | 'ngo_only';

export type DietType = 'veg' | 'egg' | 'non_veg' | 'vegan';

export type PackagingType = 'pre_packed' | 'dabba' | 'bulk_vessels';

export type AllergenType = 'dairy' | 'gluten' | 'nuts' | 'soy';

export type ListingStatus = 'active' | 'claimed_out' | 'expired' | 'early_sold_out';

export type ReservationStatus =
  | 'reserved'
  | 'en_route'
  | 'collected'
  | 'cancelled'
  | 'no_show'
  | 'rejected_temp'
  | 'reassigned';

export type VerificationStatus = 'verified' | 'pending' | 'suspended';

export interface TranslatedFields {
  dishName: string;
  neighborhood: string;
  pickupNote: string;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  type: 'donor_open' | 'donor_enterprise' | 'ngo';
  neighborhood: string;
  corridorZone: 'Kandivali' | 'Borivali' | 'Malad' | 'Andheri East' | 'BKC';
  darpanId?: string;
  hygieneCertId?: string;
  verificationStatus: VerificationStatus;
  reliabilityScore: number;
  coords3D: [number, number];
  geoLat?: number;
  geoLng?: number;
  publicLandmark: string;
  privateServiceGate: string;
  maskedLineCode: string;
  imageUrl?: string;
}

export interface FoodListing {
  id: string;
  donorId: string;
  donorName: string;
  neighborhood: string;
  corridorZone: 'Kandivali' | 'Borivali' | 'Malad' | 'Andheri East' | 'BKC';
  venueMode: VenueMode;
  dishName: string;
  diet: DietType;
  packaging: PackagingType;
  allergens: AllergenType[];
  totalPortions: number;
  remainingPortions: number;
  weightKg: number;
  expiresAt: number;
  gateLockAt: number;
  freshnessAttested: boolean;
  chefAllergenConfirmed: boolean;
  serviceGateInstructions?: string;
  gateUnlocked?: boolean;
  coords3D: [number, number];
  geoLat?: number;
  geoLng?: number;
  imageUrl?: string;
  status: ListingStatus;
  createdAt: number;
  waitlistCount: number;
  translations?: Partial<Record<Language, TranslatedFields>>;
}

export interface Reservation {
  id: string;
  listingId: string;
  donorId: string;
  donorName: string;
  dishName: string;
  neighborhood: string;
  venueMode: VenueMode;
  claimerId: string;
  claimerName: string;
  claimerRole: 'individual' | 'ngo';
  orgName?: string;
  portions: number;
  actualPortionsDelivered?: number;
  pickupCode: string;
  qrPayload: string;
  status: ReservationStatus;
  reservedAt: number;
  checkInDeadlineAt: number;
  arrivalDeadlineAt: number;
  checkedInAt?: number;
  collectedAt?: number;
  serviceGateInstructions: string;
  maskedDispatchPin: string;
  geoLat?: number;
  geoLng?: number;
  assignedRunnerName?: string;
  transferredToName?: string;
  transferUsed: boolean;
  tempCheckCelsius?: number;
  rejectionReason?: string;
  reassignedToTeam?: string;
  lastPingMessage?: string;
}

export interface IncidentLog {
  id: string;
  type: 'temp_rejection' | 'no_show' | 'breakdown_handoff' | 'abuse_flag' | 'kyc_action';
  severity: 'info' | 'warning' | 'critical';
  actorName: string;
  targetName: string;
  summary: string;
  createdAt: number;
  resolved: boolean;
}

export interface ImpactMetrics {
  mealsSaved: number;
  weightRescuedKg: number;
  co2PreventedKg: number;
  activeVenuesCount: number;
  topDonors: Array<{
    donorId: string;
    name: string;
    neighborhood: string;
    mealsRescued: number;
    weightKg: number;
  }>;
  kitchenInsights: Array<{
    donorId: string;
    donorName: string;
    dishName: string;
    avgWeeklySurplusPortions: number;
    recommendation: string;
  }>;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  orgId?: string;
  orgName?: string;
  verificationStatus: VerificationStatus;
  noShowCount: number;
  cooldownUntil?: number;
  preferredLanguage: Language;
  phone?: string;
  dob?: string;
  neighborhood?: string;
  geoLat?: number;
  geoLng?: number;
  avatarUrl?: string;
  undertakingAcceptedAt?: number;
  totpEnabled?: boolean;
}

export interface ParsedFoodDraft {
  dishName: string;
  portions: number;
  weightKg: number;
  diet: DietType;
  packaging: PackagingType;
  locationNote: string;
  expiresInMinutes: number;
  allergens: AllergenType[];
  confidence: 'gemini' | 'local_backup';
  sanitizedSource: string;
}

export interface AppBootstrapPayload {
  user: UserProfile | null;
  listings: FoodListing[];
  organizations: OrganizationRecord[];
  myReservations: Reservation[];
  donorReservations: Reservation[];
  incidents: IncidentLog[];
  impact: ImpactMetrics;
  serverTime: number;
}
