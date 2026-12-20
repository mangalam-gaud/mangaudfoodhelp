import type { FoodListing, Reservation } from '../types/secondserve';

const PASSES_CACHE_KEY = 'secondserve_cached_passes_v1';
const LISTINGS_CACHE_KEY = 'secondserve_cached_listings_v1';
const QUEUED_BATCHES_KEY = 'secondserve_queued_batches_v1';

export interface QueuedKitchenBatch {
  id: string;
  payload: Record<string, unknown>;
  queuedAt: number;
}

export function saveCachedPasses(passes: Reservation[]): void {
  try {
    localStorage.setItem(PASSES_CACHE_KEY, JSON.stringify(passes));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadCachedPasses(): Reservation[] {
  try {
    const raw = localStorage.getItem(PASSES_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Reservation[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedListings(listings: FoodListing[]): void {
  try {
    localStorage.setItem(LISTINGS_CACHE_KEY, JSON.stringify(listings));
  } catch {
    // Ignore
  }
}

export function loadCachedListings(): FoodListing[] {
  try {
    const raw = localStorage.getItem(LISTINGS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as FoodListing[]) : [];
  } catch {
    return [];
  }
}

export function enqueueKitchenBatch(payload: Record<string, unknown>): QueuedKitchenBatch[] {
  const existing = loadQueuedKitchenBatches();
  const next: QueuedKitchenBatch[] = [
    ...existing,
    { id: `q-${Date.now()}`, payload, queuedAt: Date.now() },
  ];
  try {
    localStorage.setItem(QUEUED_BATCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadQueuedKitchenBatches(): QueuedKitchenBatch[] {
  try {
    const raw = localStorage.getItem(QUEUED_BATCHES_KEY);
    return raw ? (JSON.parse(raw) as QueuedKitchenBatch[]) : [];
  } catch {
    return [];
  }
}

export function clearQueuedKitchenBatches(): void {
  try {
    localStorage.removeItem(QUEUED_BATCHES_KEY);
  } catch {
    // Ignore
  }
}
