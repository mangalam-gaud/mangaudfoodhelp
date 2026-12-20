import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, Lock, MapPin, RotateCcw, Search, ShieldCheck, Utensils } from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import type {
  AllergenType,
  DietType,
  FoodListing,
  Language,
  PackagingType,
  UserRole,
} from '../types/secondserve';
import { getUrgencyLevel } from '../utils/foodParser';
import { filterAndSortListings, type FeedSortMode } from '../utils/workspaceHelpers';
import { DietBadge, DietMark } from './ui/DietBadge';

interface ListingFeedProps {
  t: Dictionary;
  language: Language;
  listings: FoodListing[];
  userRole: UserRole;
  userCoords?: { lat?: number | null; lng?: number | null };
  externalDietFilter?: 'all' | DietType;
  externalChannelFilter?: 'all' | 'open' | 'ngo_only';
  externalSearchQuery?: { value: string; key: number };
  externalSortBy?: { value: FeedSortMode; key: number };
  nowMs: number;
  embedded?: boolean;
  previewLimit?: number;
  onOpenAll?: () => void;
  onClaimClick: (listing: FoodListing) => void;
  onJoinWaitlist: (listingId: string) => void;
  onOpenAuth: () => void;
}

const ALLERGENS: AllergenType[] = ['dairy', 'gluten', 'nuts', 'soy'];

function formatCountdown(ms: number): string {
  if (ms <= 0) return '0m';
  const totalMins = Math.floor(ms / 60_000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function ListingFeed({
  t,
  language,
  listings,
  userRole,
  userCoords,
  externalDietFilter,
  externalChannelFilter,
  externalSearchQuery,
  externalSortBy,
  nowMs,
  embedded = false,
  previewLimit,
  onOpenAll,
  onClaimClick,
  onJoinWaitlist,
  onOpenAuth,
}: ListingFeedProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | 'open' | 'ngo_only'>('all');
  const [dietFilter, setDietFilter] = useState<'all' | DietType>('all');
  const [packagingFilter, setPackagingFilter] = useState<'all' | PackagingType>('all');
  const [excludedAllergens, setExcludedAllergens] = useState<AllergenType[]>([]);
  const [sortBy, setSortBy] = useState<FeedSortMode>('soonest');

  useEffect(() => {
    if (externalDietFilter) setDietFilter(externalDietFilter);
  }, [externalDietFilter]);

  useEffect(() => {
    if (externalChannelFilter) setChannelFilter(externalChannelFilter);
  }, [externalChannelFilter]);

  useEffect(() => {
    if (externalSearchQuery) setSearchQuery(externalSearchQuery.value);
  }, [externalSearchQuery]);

  useEffect(() => {
    if (externalSortBy) setSortBy(externalSortBy.value);
  }, [externalSortBy]);

  const toggleAllergen = (a: AllergenType) => {
    setExcludedAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setChannelFilter('all');
    setDietFilter('all');
    setPackagingFilter('all');
    setExcludedAllergens([]);
    setSortBy('soonest');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    channelFilter !== 'all' ||
    dietFilter !== 'all' ||
    packagingFilter !== 'all' ||
    excludedAllergens.length > 0 ||
    sortBy !== 'soonest';

  const filtered = useMemo(
    () =>
      filterAndSortListings(listings, nowMs, {
        searchQuery,
        channel: channelFilter,
        diet: dietFilter,
        packaging: packagingFilter,
        excludedAllergens,
        sortBy,
        userLat: userCoords?.lat,
        userLng: userCoords?.lng,
      }),
    [
      listings,
      nowMs,
      searchQuery,
      channelFilter,
      dietFilter,
      packagingFilter,
      excludedAllergens,
      sortBy,
      userCoords?.lat,
      userCoords?.lng,
    ]
  );

  const isPreviewMode = Boolean(previewLimit && previewLimit > 0);
  const visibleListings = isPreviewMode && previewLimit ? filtered.slice(0, previewLimit) : filtered;
  const hasUserGps = userCoords?.lat != null && userCoords?.lng != null;

  const content = (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl headline-balance">
            {t.liveFeedTitle}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{t.liveFeedSubtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="cursor-pointer inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
          <span className="font-mono-tabular text-xs font-semibold text-[var(--text-secondary)]">
            {filtered.length} {t.activeBatchesLabel}
          </span>
          {isPreviewMode && onOpenAll && (
            <button
              type="button"
              data-testid="open-all-meals-btn"
              onClick={onOpenAll}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors min-h-[40px]"
            >
              <span>
                {t.openAllMeals} ({filtered.length})
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-gold-bright)]" />
            </button>
          )}
        </div>
      </div>

      {/* Full Search & Segmented Filter Toolbar (Hidden in 3-meal Landing Preview unless filtered; always active in All Meals & Role Dashboards) */}
      {(!isPreviewMode || hasActiveFilters) && (
        <div className="mt-5 flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative h-10 w-full lg:flex-1 lg:max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="feed-search-input"
                aria-label="Search meals, kitchens, or neighborhoods"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dish, kitchen, or area (e.g. Kandivali, Biryani)..."
                className="h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center lg:justify-end">
              <select
                aria-label="Sort meals"
                data-testid="feed-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as FeedSortMode)}
                className="cursor-pointer h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] lg:w-auto"
              >
                <option value="soonest">Sort: Soonest Closing</option>
                <option value="nearest" disabled={!hasUserGps}>
                  {hasUserGps ? 'Sort: Nearest to Me' : 'Sort: Nearest (GPS)'}
                </option>
              </select>

              <select
                aria-label={t.containerLabel}
                value={packagingFilter}
                onChange={(e) => setPackagingFilter(e.target.value as 'all' | PackagingType)}
                className="cursor-pointer h-10 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] lg:w-auto"
              >
                <option value="all">{t.allFormatsLabel}</option>
                <option value="pre_packed">{t.packagingLabels.pre_packed}</option>
                <option value="dabba">{t.packagingLabels.dabba}</option>
                <option value="bulk_vessels">{t.packagingLabels.bulk_vessels}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[var(--bg-subtle)] p-1" role="group" aria-label="Channel filter">
              {(['all', 'open', 'ngo_only'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setChannelFilter(mode)}
                  className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    channelFilter === mode
                      ? 'bg-[var(--bg-obsidian)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {mode === 'all' ? t.filterAll : mode === 'open' ? t.filterOpen : t.filterBulk}
                </button>
              ))}
            </div>

            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[var(--bg-subtle)] p-1" role="group" aria-label="Diet filter">
              {(['all', 'veg', 'egg', 'non_veg', 'vegan'] as const).map((diet) => (
                <button
                  key={diet}
                  type="button"
                  data-testid={`diet-filter-${diet}`}
                  onClick={() => setDietFilter(diet)}
                  className={`cursor-pointer inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    dietFilter === diet
                      ? 'bg-[var(--bg-obsidian)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {diet !== 'all' && <DietMark diet={diet} size={13} />}
                  <span>
                    {diet === 'all'
                      ? t.dietAll
                      : diet === 'veg'
                      ? t.dietVeg
                      : diet === 'egg'
                      ? t.dietEgg
                      : diet === 'non_veg'
                      ? t.dietNonVeg
                      : t.dietVegan}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                {t.excludeAllergens}:
              </span>
              {ALLERGENS.map((allergen) => {
                const active = excludedAllergens.includes(allergen);
                return (
                  <button
                    key={allergen}
                    type="button"
                    onClick={() => toggleAllergen(allergen)}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-tint)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    No {t.allergenLabels[allergen]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Photo-First Gallery Grid */}
      {visibleListings.length === 0 ? (
        <div className="mt-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center">
          <Utensils className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
          <h3 className="mt-3 font-display text-xl font-bold text-[var(--text-primary)]">
            No active batches match
          </h3>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="cursor-pointer mt-4 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visibleListings.map((item) => {
            const remainingMs = item.expiresAt - nowMs;
            const urgency = getUrgencyLevel(item.expiresAt, nowMs);
            const isGateLocked = nowMs >= item.gateLockAt;
            const isNgoLocked =
              item.venueMode === 'ngo_only' && (userRole === 'individual' || userRole === 'visitor');

            const translated = language !== 'en' ? item.translations?.[language] : undefined;
            const dishTitle = translated?.dishName || item.dishName;
            const areaName = translated?.neighborhood || item.neighborhood;
            const pickupGateLabel = translated?.pickupNote || item.serviceGateInstructions;
            const distKm =
              userCoords?.lat != null && userCoords?.lng != null && item.geoLat != null && item.geoLng != null
                ? (() => {
                    const dLat = ((item.geoLat - userCoords.lat) * Math.PI) / 180;
                    const dLng = ((item.geoLng - userCoords.lng) * Math.PI) / 180;
                    const a =
                      Math.sin(dLat / 2) ** 2 +
                      Math.cos((userCoords.lat * Math.PI) / 180) *
                        Math.cos((item.geoLat * Math.PI) / 180) *
                        Math.sin(dLng / 2) ** 2;
                    return (6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1);
                  })()
                : null;

            return (
              <article
                key={item.id}
                data-testid={`listing-card-${item.id}`}
                className="editorial-card group flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)]">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={`${dishTitle} at ${item.donorName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[var(--bg-subtle)]">
                      <Utensils className="h-8 w-8 text-[var(--accent-primary)]" />
                    </div>
                  )}
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
                    aria-hidden="true"
                  />

                  <div className="absolute top-3 left-3">
                    <DietBadge diet={item.diet} label={t.dietLabels[item.diet]} variant="dark" />
                  </div>

                  <div className="absolute right-3.5 bottom-3 left-3.5 flex items-end justify-between gap-2 text-white">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--accent-gold-bright)]">
                        {item.venueMode === 'ngo_only' ? t.filterBulk : t.filterOpen}
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-lg font-semibold leading-none">
                        {item.remainingPortions}{' '}
                        <span className="text-xs font-normal text-white/80">
                          / {item.totalPortions} {t.portionsLeft}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 font-mono-tabular text-xs font-semibold ${
                        urgency === 'critical'
                          ? 'bg-[var(--accent-crimson)] text-white'
                          : urgency === 'amber'
                          ? 'bg-[var(--accent-amber)] text-white'
                          : 'bg-[var(--accent-green)] text-white'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {formatCountdown(remainingMs)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="font-display text-xl font-bold leading-snug text-[var(--text-primary)] line-clamp-2">
                      {dishTitle}
                    </h3>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--text-muted)]">
                      <span className="font-medium text-[var(--text-secondary)]">{item.donorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{areaName}</span>
                      {distKm && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-[var(--accent-primary)]">
                            {distKm === '0.0' ? '< 0.2 km' : `${distKm} km`}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{t.packagingLabels[item.packaging]}</span>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)]">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        {item.allergens.length > 0
                          ? item.allergens.map((a) => t.allergenLabels[a]).join(', ')
                          : t.noneDeclaredLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        {item.gateUnlocked ? (
                          <>
                            <MapPin className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                            <span className="max-w-[140px] truncate text-[var(--text-primary)]">
                              {pickupGateLabel}
                            </span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3 shrink-0" />
                            <span>{t.gateUnlockedNote}</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4">
                    {userRole === 'visitor' ? (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="cursor-pointer w-full rounded-lg bg-[var(--bg-obsidian)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors min-h-[44px]"
                      >
                        {t.signInToClaim}
                      </button>
                    ) : isGateLocked ? (
                      <button
                        type="button"
                        onClick={() => onJoinWaitlist(item.id)}
                        className="cursor-pointer w-full rounded-lg border border-[var(--accent-amber)] bg-[var(--accent-amber-tint)] px-4 py-2.5 text-xs font-semibold text-[#7A4409] hover:opacity-90 transition-opacity min-h-[44px]"
                      >
                        {t.gateLockedBanner} · Waitlist ({item.waitlistCount})
                      </button>
                    ) : isNgoLocked ? (
                      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2.5 text-center text-xs font-semibold text-[var(--text-secondary)]">
                        {t.ngoOnlyLocked}
                      </div>
                    ) : userRole === 'donor' || userRole === 'admin' ? (
                      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-center text-xs font-medium text-[var(--text-muted)]">
                        {t.roleNames[userRole]}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onClaimClick(item)}
                        className="cursor-pointer w-full rounded-lg bg-[var(--bg-obsidian)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors min-h-[44px]"
                      >
                        {t.claimMeal}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {isPreviewMode && onOpenAll && filtered.length > (previewLimit ?? 3) && (
        <div className="mt-7 flex justify-center">
          <button
            type="button"
            data-testid="open-all-meals-footer-btn"
            onClick={onOpenAll}
            className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-3 text-xs font-semibold text-[var(--text-primary)] shadow-sm hover:border-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[44px]"
          >
            <span>
              {t.openAllMeals} ({filtered.length})
            </span>
            <ArrowRight className="h-4 w-4 text-[var(--accent-primary)]" />
          </button>
        </div>
      )}
    </>
  );

  if (embedded) return <div>{content}</div>;

  return (
    <section id="live-feed" className="scroll-mt-20 bg-[var(--bg-canvas)] py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">{content}</div>
    </section>
  );
}
