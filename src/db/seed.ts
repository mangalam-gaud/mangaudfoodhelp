import { count, eq } from 'drizzle-orm';
import { ensureSchema, type AppDatabase } from './index.ts';
import {
  impactTotals,
  incidents,
  listings,
  organizations,
  users,
} from './schema.ts';
import type {
  FoodListing,
  IncidentLog,
  OrganizationRecord,
  UserProfile,
} from '../types/secondserve';
import { hashPassword } from '../utils/authCrypto.ts';

export type SeedUserRecord = UserProfile & {
  passwordHash?: string | null;
  totpSecret?: string | null;
  totpPendingSecret?: string | null;
  totpBackupCodes?: string[];
};

export function buildInitialSeedData(now = Date.now()) {
  const min = 60_000;
  const demoPasswordHash = hashPassword('SecondServe@2026');

  const seedOrgs: OrganizationRecord[] = [
    {
      id: 'org-kes',
      name: 'K.E.S. Shroff College Canteen',
      type: 'donor_open',
      neighborhood: 'Kandivali West',
      corridorZone: 'Kandivali',
      hygieneCertId: 'FSSAI-MH-115204',
      verificationStatus: 'verified',
      reliabilityScore: 99,
      coords3D: [-12, -10],
      geoLat: 19.2056,
      geoLng: 72.8479,
      publicLandmark: 'Bhulabhai Desai Rd, Kandivali West',
      privateServiceGate:
        'Ground Floor Canteen Side Window #2 — Show Pickup Code to Counter Staff',
      maskedLineCode: 'KES-204',
      imageUrl: '/src/assets/images/dish_veg_thali_1797407680646.jpg',
    },
    {
      id: 'org-thakur',
      name: 'Thakur Complex Annapurna Mess',
      type: 'donor_open',
      neighborhood: 'Kandivali East',
      corridorZone: 'Kandivali',
      hygieneCertId: 'FSSAI-MH-118829',
      verificationStatus: 'verified',
      reliabilityScore: 97,
      coords3D: [-8, -14],
      geoLat: 19.2119,
      geoLng: 72.8732,
      publicLandmark: 'Thakur Complex Main Chowk, Kandivali East',
      privateServiceGate: 'Rear Kitchen Dabba Window beside Gate B — Ring Brass Bell',
      maskedLineCode: 'THK-519',
      imageUrl: '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
    },
    {
      id: 'org-borivali',
      name: 'Borivali West Community Kitchen',
      type: 'donor_open',
      neighborhood: 'Borivali West',
      corridorZone: 'Borivali',
      hygieneCertId: 'FSSAI-MH-120411',
      verificationStatus: 'verified',
      reliabilityScore: 98,
      coords3D: [-16, -16],
      geoLat: 19.2421,
      geoLng: 72.8447,
      publicLandmark: 'IC Colony Cross Road, Borivali West',
      privateServiceGate:
        'North Verandah Steel Counter — Ask for Shift Supervisor Ramesh',
      maskedLineCode: 'BOR-811',
      imageUrl: '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
    },
    {
      id: 'org-malad-rasoi',
      name: 'Orlem Community Seva Rasoi',
      type: 'donor_open',
      neighborhood: 'Malad West',
      corridorZone: 'Malad',
      hygieneCertId: 'FSSAI-MH-142088',
      verificationStatus: 'verified',
      reliabilityScore: 98,
      coords3D: [-3, -5],
      geoLat: 19.1886,
      geoLng: 72.8369,
      publicLandmark: 'Marve Road, Orlem, Malad West',
      privateServiceGate: 'Courtyard Tiffin Desk beside St. Anne Gate',
      maskedLineCode: 'MLD-614',
      imageUrl: '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
    },
    {
      id: 'org-imperial',
      name: 'Andheri East Imperial Banquets',
      type: 'donor_enterprise',
      neighborhood: 'Andheri East',
      corridorZone: 'Andheri East',
      hygieneCertId: 'FSSAI-MH-204991',
      verificationStatus: 'verified',
      reliabilityScore: 99,
      coords3D: [4, 4],
      geoLat: 19.1197,
      geoLng: 72.8697,
      publicLandmark: 'MIDC Central Avenue, Andheri East',
      privateServiceGate:
        'Basement B1 Service Bay #4 via Loading Ramp — Guard Desk Ping Required',
      maskedLineCode: 'IMP-409',
      imageUrl: '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
    },
    {
      id: 'org-bkc',
      name: 'BKC Grand Pavilion Hotel',
      type: 'donor_enterprise',
      neighborhood: 'Bandra Kurla Complex',
      corridorZone: 'BKC',
      hygieneCertId: 'FSSAI-MH-309112',
      verificationStatus: 'verified',
      reliabilityScore: 100,
      coords3D: [14, 14],
      geoLat: 19.0653,
      geoLng: 72.8682,
      publicLandmark: 'G-Block Financial District, BKC',
      privateServiceGate:
        'Back-of-House Gate C, Receiving Dock #2 — Present NGO QR Pass to Security',
      maskedLineCode: 'BKC-772',
      imageUrl: '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
    },
    {
      id: 'org-roti',
      name: 'Roti Bank Kandivali Chapter',
      type: 'ngo',
      neighborhood: 'Kandivali West',
      corridorZone: 'Kandivali',
      darpanId: 'MH/2018/0194821',
      hygieneCertId: 'FSSAI-SURPLUS-9042',
      verificationStatus: 'verified',
      reliabilityScore: 98,
      coords3D: [-10, -6],
      geoLat: 19.2104,
      geoLng: 72.8442,
      publicLandmark: 'Mahavir Nagar Link Rd, Kandivali West',
      privateServiceGate: 'NGO Dispatch Hub — Insulated Van Bay #1',
      maskedLineCode: 'RBK-101',
      imageUrl: '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
    },
    {
      id: 'org-annadaan',
      name: 'Mumbai Annadaan Foundation',
      type: 'ngo',
      neighborhood: 'Malad West',
      corridorZone: 'Malad',
      darpanId: 'MH/2020/0241109',
      hygieneCertId: 'FSSAI-SURPLUS-8814',
      verificationStatus: 'verified',
      reliabilityScore: 96,
      coords3D: [-2, -4],
      geoLat: 19.1874,
      geoLng: 72.8384,
      publicLandmark: 'Orlem Chincholi Bunder Rd, Malad West',
      privateServiceGate: 'Relief Distribution Depot — Gate 1',
      maskedLineCode: 'MAF-308',
      imageUrl: '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
    },
    {
      id: 'org-pending-ngo',
      name: 'Andheri Youth Seva Trust',
      type: 'ngo',
      neighborhood: 'Andheri East',
      corridorZone: 'Andheri East',
      darpanId: 'MH/2024/0310552',
      hygieneCertId: 'FSSAI-SURPLUS-PENDING',
      verificationStatus: 'pending',
      reliabilityScore: 92,
      coords3D: [7, 2],
      geoLat: 19.1145,
      geoLng: 72.8626,
      publicLandmark: 'Chakala JB Nagar, Andheri East',
      privateServiceGate: 'Community Relief Room, Chakala',
      maskedLineCode: 'AYS-901',
      imageUrl: '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
    },
  ];

  const seedUsers: SeedUserRecord[] = [
    {
      id: 'user-individual-1',
      name: 'Aarav Kulkarni',
      email: 'aarav.k@kes-student.example',
      passwordHash: demoPasswordHash,
      role: 'individual',
      verificationStatus: 'verified',
      noShowCount: 0,
      preferredLanguage: 'en',
      phone: '+91 98204 51120',
      dob: '2003-08-14',
      neighborhood: 'Kandivali West',
      geoLat: 19.2068,
      geoLng: 72.8492,
      undertakingAcceptedAt: now - 30 * 24 * 60 * min,
    },
    {
      id: 'user-ngo-1',
      name: 'Meera Deshmukh',
      email: 'dispatch@rotibank-kandivali.example',
      passwordHash: demoPasswordHash,
      role: 'ngo',
      orgId: 'org-roti',
      orgName: 'Roti Bank Kandivali Chapter',
      verificationStatus: 'verified',
      noShowCount: 0,
      preferredLanguage: 'en',
      phone: '+91 98201 77410',
      dob: '1989-04-22',
      neighborhood: 'Kandivali West',
      geoLat: 19.2104,
      geoLng: 72.8442,
      undertakingAcceptedAt: now - 45 * 24 * 60 * min,
    },
    {
      id: 'user-donor-kes',
      name: 'Chef Prakash Sawant',
      email: 'kitchen@kesshroff.example',
      passwordHash: demoPasswordHash,
      role: 'donor',
      orgId: 'org-kes',
      orgName: 'K.E.S. Shroff College Canteen',
      verificationStatus: 'verified',
      noShowCount: 0,
      preferredLanguage: 'en',
      phone: '+91 98208 33190',
      dob: '1982-11-03',
      neighborhood: 'Kandivali West',
      geoLat: 19.2056,
      geoLng: 72.8479,
      undertakingAcceptedAt: now - 60 * 24 * 60 * min,
    },
    {
      id: 'user-donor-bkc',
      name: 'Sous Chef Rohan Nair',
      email: 'banquets@bkcpavilion.example',
      passwordHash: demoPasswordHash,
      role: 'donor',
      orgId: 'org-bkc',
      orgName: 'BKC Grand Pavilion Hotel',
      verificationStatus: 'verified',
      noShowCount: 0,
      preferredLanguage: 'en',
      phone: '+91 98192 64011',
      dob: '1986-02-19',
      neighborhood: 'Bandra Kurla Complex',
      geoLat: 19.0653,
      geoLng: 72.8682,
      undertakingAcceptedAt: now - 60 * 24 * 60 * min,
    },
    {
      id: 'user-admin-1',
      name: 'Trust Coordinator',
      email: 'coordinator@mangaudfoodhelp.example',
      passwordHash: demoPasswordHash,
      role: 'admin',
      verificationStatus: 'verified',
      noShowCount: 0,
      preferredLanguage: 'en',
      phone: '+91 98200 11004',
      dob: '1994-06-11',
      neighborhood: 'Kandivali West',
      geoLat: 19.2082,
      geoLng: 72.8484,
      undertakingAcceptedAt: now - 90 * 24 * 60 * min,
    },
  ];

  const seedListings: Array<FoodListing & { serviceGateInstructions: string }> = [
    {
      id: 'lst-kes-thali',
      donorId: 'org-kes',
      donorName: 'K.E.S. Shroff College Canteen',
      neighborhood: 'Kandivali West',
      corridorZone: 'Kandivali',
      venueMode: 'open',
      dishName: 'Vegetarian Thali (Dal Tadka, Aloo Gobhi, 3 Rotis, Jeera Rice)',
      diet: 'veg',
      packaging: 'pre_packed',
      allergens: ['dairy', 'gluten'],
      totalPortions: 42,
      remainingPortions: 38,
      weightKg: 16.0,
      expiresAt: now + 38 * min,
      gateLockAt: now + 23 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions:
        'Ground Floor Canteen Side Window #2 — Show Pickup Code to Counter Staff',
      coords3D: [-12, -10],
      geoLat: 19.2056,
      geoLng: 72.8479,
      imageUrl: '/src/assets/images/dish_veg_thali_1797407680646.jpg',
      status: 'active',
      createdAt: now - 25 * min,
      waitlistCount: 0,
    },
    {
      id: 'lst-thakur-poha',
      donorId: 'org-thakur',
      donorName: 'Thakur Complex Annapurna Mess',
      neighborhood: 'Kandivali East',
      corridorZone: 'Kandivali',
      venueMode: 'open',
      dishName: 'Kanda Poha & Bhakri Dabba Meal Pack',
      diet: 'vegan',
      packaging: 'dabba',
      allergens: ['nuts'],
      totalPortions: 30,
      remainingPortions: 24,
      weightKg: 8.5,
      expiresAt: now + 85 * min,
      gateLockAt: now + 70 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions:
        'Rear Kitchen Dabba Window beside Gate B — Bring clean steel dabba',
      coords3D: [-8, -14],
      geoLat: 19.2119,
      geoLng: 72.8732,
      imageUrl: '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
      status: 'active',
      createdAt: now - 18 * min,
      waitlistCount: 0,
    },
    {
      id: 'lst-malad-dal-roti',
      donorId: 'org-malad-rasoi',
      donorName: 'Orlem Community Seva Rasoi',
      neighborhood: 'Malad West',
      corridorZone: 'Malad',
      venueMode: 'open',
      dishName: 'Home-Style Rajma Chawal & Phulka Meal Boxes',
      diet: 'veg',
      packaging: 'pre_packed',
      allergens: ['gluten'],
      totalPortions: 36,
      remainingPortions: 28,
      weightKg: 13.5,
      expiresAt: now + 105 * min,
      gateLockAt: now + 90 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions: 'Courtyard Tiffin Desk beside St. Anne Gate',
      coords3D: [-3, -5],
      geoLat: 19.1886,
      geoLng: 72.8369,
      imageUrl: '/src/assets/images/dish_veg_thali_1797407680646.jpg',
      status: 'active',
      createdAt: now - 16 * min,
      waitlistCount: 0,
    },
    {
      id: 'lst-imperial-pulao',
      donorId: 'org-imperial',
      donorName: 'Andheri East Imperial Banquets',
      neighborhood: 'Andheri East',
      corridorZone: 'Andheri East',
      venueMode: 'ngo_only',
      dishName: 'Saffron Vegetable Pulao, Paneer Makhani & Tandoori Roti Trays',
      diet: 'veg',
      packaging: 'bulk_vessels',
      allergens: ['dairy', 'gluten', 'nuts'],
      totalPortions: 160,
      remainingPortions: 140,
      weightKg: 58.0,
      expiresAt: now + 125 * min,
      gateLockAt: now + 110 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions:
        'Basement B1 Service Bay #4 via Loading Ramp — Guard Desk Ping Required',
      coords3D: [4, 4],
      geoLat: 19.1197,
      geoLng: 72.8697,
      imageUrl: '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
      status: 'active',
      createdAt: now - 15 * min,
      waitlistCount: 0,
    },
    {
      id: 'lst-bkc-biryani',
      donorId: 'org-bkc',
      donorName: 'BKC Grand Pavilion Hotel',
      neighborhood: 'Bandra Kurla Complex',
      corridorZone: 'BKC',
      venueMode: 'ngo_only',
      dishName: 'Banquet Chicken Dum Biryani & Burhani Raita Vessels',
      diet: 'non_veg',
      packaging: 'bulk_vessels',
      allergens: ['dairy'],
      totalPortions: 220,
      remainingPortions: 210,
      weightKg: 94.5,
      expiresAt: now + 170 * min,
      gateLockAt: now + 155 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions:
        'Back-of-House Gate C, Receiving Dock #2 — Present NGO QR Pass to Security',
      coords3D: [14, 14],
      geoLat: 19.0653,
      geoLng: 72.8682,
      imageUrl: '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
      status: 'active',
      createdAt: now - 10 * min,
      waitlistCount: 0,
    },
    {
      id: 'lst-borivali-khichdi',
      donorId: 'org-borivali',
      donorName: 'Borivali West Community Kitchen',
      neighborhood: 'Borivali West',
      corridorZone: 'Borivali',
      venueMode: 'open',
      dishName: 'Moong Dal Khichdi, Kadhi & Roasted Papad Bowls',
      diet: 'veg',
      packaging: 'pre_packed',
      allergens: ['dairy'],
      totalPortions: 35,
      remainingPortions: 32,
      weightKg: 12.8,
      expiresAt: now + 205 * min,
      gateLockAt: now + 190 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions:
        'North Verandah Steel Counter — Ask for Shift Supervisor Ramesh',
      coords3D: [-16, -16],
      geoLat: 19.2421,
      geoLng: 72.8447,
      imageUrl: '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
      status: 'active',
      createdAt: now - 5 * min,
      waitlistCount: 0,
    },
    {
      id: 'lst-malad-egg-bhurji',
      donorId: 'org-malad-rasoi',
      donorName: 'Orlem Community Seva Rasoi',
      neighborhood: 'Malad West',
      corridorZone: 'Malad',
      venueMode: 'open',
      dishName: 'Masala Egg Bhurji & Fresh Chapati Packs',
      diet: 'egg',
      packaging: 'pre_packed',
      allergens: ['gluten'],
      totalPortions: 28,
      remainingPortions: 24,
      weightKg: 9.8,
      expiresAt: now + 145 * min,
      gateLockAt: now + 130 * min,
      freshnessAttested: true,
      chefAllergenConfirmed: true,
      serviceGateInstructions: 'Courtyard Tiffin Desk beside St. Anne Gate',
      coords3D: [-3, -5],
      geoLat: 19.1886,
      geoLng: 72.8369,
      imageUrl: '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
      status: 'active',
      createdAt: now - 8 * min,
      waitlistCount: 0,
    },
  ];

  const seedIncidents: IncidentLog[] = [
    {
      id: 'inc-1',
      type: 'kyc_action',
      severity: 'info',
      actorName: 'Andheri Youth Seva Trust',
      targetName: 'Darpan ID MH/2024/0310552',
      summary:
        'Submitted NGO Darpan & FSSAI surplus transport declaration for Trust Admin review.',
      createdAt: now - 50 * min,
      resolved: false,
    },
    {
      id: 'inc-2',
      type: 'temp_rejection',
      severity: 'warning',
      actorName: 'Roti Bank Kandivali Chapter',
      targetName: 'Thakur Complex Annapurna Mess',
      summary:
        'Previous evening batch rejected at gate (56°C < 60°C hot-hold threshold); zero reliability penalty applied.',
      createdAt: now - 12 * 60 * min,
      resolved: true,
    },
  ];

  return {
    organizations: seedOrgs,
    users: seedUsers,
    listings: seedListings,
    incidents: seedIncidents,
    impact: {
      id: 1,
      mealsSaved: 0,
      weightRescuedKg: 0,
      co2PreventedKg: 0,
    },
  };
}

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(db: AppDatabase): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      await ensureSchema();
      const [{ value: orgCount }] = await db
        .select({ value: count() })
        .from(organizations);

      if (Number(orgCount) > 0) {
        const [{ value: eggCount }] = await db
          .select({ value: count() })
          .from(listings)
          .where(eq(listings.diet, 'egg'));

        if (Number(eggCount) === 0) {
          const seed = buildInitialSeedData();
          const eggListing = seed.listings.find((l) => l.id === 'lst-malad-egg-bhurji');
          if (eggListing) {
            await db.insert(listings).values(eggListing).onConflictDoNothing();
          }
        }
        return;
      }

      const seed = buildInitialSeedData();
      await db.transaction(async (tx) => {
        await tx
          .insert(organizations)
          .values(seed.organizations)
          .onConflictDoNothing();
        await tx.insert(users).values(seed.users).onConflictDoNothing();
        await tx.insert(listings).values(seed.listings).onConflictDoNothing();
        await tx.insert(incidents).values(seed.incidents).onConflictDoNothing();
        await tx.insert(impactTotals).values(seed.impact).onConflictDoNothing();
      });
    })().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}
