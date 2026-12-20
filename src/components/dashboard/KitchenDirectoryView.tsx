import { useMemo, useState } from 'react';
import { Building2, MapPin, Navigation, ShieldCheck } from 'lucide-react';
import type { OrganizationRecord, UserProfile } from '../../types/secondserve';
import { buildGoogleMapsDirectionsUrl, haversineDistanceKm } from '../../utils/geoDirections';

interface KitchenDirectoryViewProps {
  organizations: OrganizationRecord[];
  user: UserProfile | null;
}

export function KitchenDirectoryView({ organizations, user }: KitchenDirectoryViewProps) {
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'donor' | 'ngo'>('all');

  const zones = useMemo(
    () => Array.from(new Set(organizations.map((o) => o.corridorZone))),
    [organizations]
  );

  const filtered = useMemo(() => {
    return organizations.filter((org) => {
      if (zoneFilter !== 'all' && org.corridorZone !== zoneFilter) return false;
      if (typeFilter === 'donor' && org.type === 'ngo') return false;
      if (typeFilter === 'ngo' && org.type !== 'ngo') return false;
      return true;
    });
  }, [organizations, zoneFilter, typeFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            Partner Kitchens &amp; NGOs
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Verified Mumbai kitchens and relief teams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by organization type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'donor' | 'ngo')}
            className="cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] min-h-[40px]"
          >
            <option value="all">All Partners ({organizations.length})</option>
            <option value="donor">Food Kitchens &amp; Hotels</option>
            <option value="ngo">Verified NGOs</option>
          </select>

          <select
            aria-label="Filter by Mumbai corridor"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] min-h-[40px]"
          >
            <option value="all">All Corridors</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((org) => {
          const dist =
            user?.geoLat != null && user?.geoLng != null
              ? haversineDistanceKm(user.geoLat, user.geoLng, org.geoLat, org.geoLng)
              : null;

          return (
            <article
              key={org.id}
              data-testid={`partner-card-${org.id}`}
              className="flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            >
              <div>
                <div className="aspect-[16/9] w-full overflow-hidden bg-[var(--bg-subtle)]">
                  <img
                    src={
                      org.imageUrl || '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg'
                    }
                    alt={org.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                    <span className="text-[var(--accent-primary)]">
                      {org.type === 'donor_enterprise'
                        ? 'Enterprise Hotel'
                        : org.type === 'donor_open'
                        ? 'Community Kitchen'
                        : 'Relief NGO'}
                    </span>
                    <span
                      className={
                        org.verificationStatus === 'verified'
                          ? 'text-[var(--accent-green)]'
                          : org.verificationStatus === 'suspended'
                          ? 'text-[var(--accent-crimson)]'
                          : 'text-[var(--accent-amber)]'
                      }
                    >
                      {org.verificationStatus}
                    </span>
                  </div>

                  <h3 className="mt-1.5 font-display text-xl font-bold leading-snug text-[var(--text-primary)]">
                    {org.name}
                  </h3>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <MapPin className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span>{org.neighborhood}</span>
                    {dist !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[var(--accent-primary)]">
                          {dist === 0 ? '< 0.2 km' : `${dist} km`}
                        </span>
                      </>
                    )}
                  </div>

                  <p className="mt-2 text-xs text-[var(--text-secondary)] truncate">
                    {org.publicLandmark}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-xs">
                <div className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-green)]" />
                  {org.reliabilityScore}% reliability
                </div>

                {org.type !== 'ngo' ? (
                  <a
                    href={buildGoogleMapsDirectionsUrl({
                      destLat: org.geoLat,
                      destLng: org.geoLng,
                      destLabel: `${org.name}, ${org.neighborhood}`,
                      originLat: user?.geoLat,
                      originLng: user?.geoLng,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cursor-pointer inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Maps
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <Building2 className="h-3.5 w-3.5" />
                    {org.darpanId || 'Vetted NGO'}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
