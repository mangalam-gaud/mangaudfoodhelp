import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Navigation,
  PhoneCall,
  Printer,
  Thermometer,
  Truck,
  X,
} from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import type { FoodListing, Reservation, UserProfile } from '../types/secondserve';
import { buildGoogleMapsDirectionsUrl, haversineDistanceKm } from '../utils/geoDirections';
import { extractNumericPin } from '../utils/pickupCode';
import { INDIVIDUAL_MAX_PORTIONS, NGO_BULK_MIN_PORTIONS } from '../utils/reservationEngine';
import { DietBadge } from './ui/DietBadge';

interface ClaimModalProps {
  listing: FoodListing | null;
  user: UserProfile | null;
  t: Dictionary;
  onClose: () => void;
  onConfirmClaim: (listingId: string, portions: number, runnerName?: string) => Promise<void>;
}

export function ClaimPortionModal({
  listing,
  user,
  t,
  onClose,
  onConfirmClaim,
}: ClaimModalProps) {
  const isNgo = user?.role === 'ngo';
  const minVal =
    isNgo && listing?.venueMode === 'ngo_only' && (listing?.remainingPortions || 0) >= NGO_BULK_MIN_PORTIONS
      ? NGO_BULK_MIN_PORTIONS
      : 1;
  const maxVal = listing
    ? isNgo
      ? listing.remainingPortions
      : Math.min(INDIVIDUAL_MAX_PORTIONS, listing.remainingPortions)
    : 1;

  const [portions, setPortions] = useState(minVal);
  const [runnerName, setRunnerName] = useState('Vikram Bane (Insulated Van #1)');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPortions(minVal);
    setError(null);
  }, [listing?.id, minVal]);

  if (!listing || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onConfirmClaim(listing.id, portions, isNgo ? runnerName : undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete claim.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-3">
          <div>
            <h2 id="claim-modal-title" className="font-display text-lg font-bold text-[var(--text-primary)]">
              {t.claimMeal}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {listing.donorName} · {listing.neighborhood}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close claim dialog"
            className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)]">{listing.dishName}</div>
              <DietBadge diet={listing.diet} label={t.dietLabels[listing.diet]} />
            </div>
            <div className="text-[var(--text-secondary)]">
              {listing.remainingPortions} {t.portionsLeft} · {t.packagingLabels[listing.packaging]}
            </div>
            <div className="text-[var(--text-muted)]">
              Allergens: {listing.allergens.length > 0 ? listing.allergens.join(', ') : 'None declared'}
            </div>
          </div>

          <div>
            <label htmlFor="claim-portions" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Portions to reserve ({minVal} to {maxVal})
            </label>
            <input
              id="claim-portions"
              type="number"
              min={minVal}
              max={maxVal}
              required
              value={portions}
              onChange={(e) => setPortions(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 font-mono-tabular text-base font-bold text-[var(--text-primary)]"
            />
          </div>

          {isNgo && (
            <div>
              <label htmlFor="ngo-runner" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Assigned Vetted NGO Runner / Vehicle
              </label>
              <input
                id="ngo-runner"
                type="text"
                required
                value={runnerName}
                onChange={(e) => setRunnerName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm text-[var(--text-primary)]"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            7m check-in · 20m pickup · Service gate unlocks on confirm.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="cursor-pointer w-full rounded-lg bg-[var(--bg-obsidian)] px-4 py-3 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors"
          >
            {submitting
              ? 'Locking Portions...'
              : `Confirm ${portions} ${portions === 1 ? 'Portion' : 'Portions'}`}
          </button>
        </form>
      </div>
    </div>
  );
}

interface ActivePassesProps {
  t: Dictionary;
  user: UserProfile;
  passes: Reservation[];
  nowMs: number;
  onPassAction: (
    reservationId: string,
    payload: {
      action: 'checkin' | 'cancel' | 'transfer' | 'reject_temp' | 'breakdown_reassign';
      targetName?: string;
      tempCelsius?: number;
      reason?: string;
    }
  ) => Promise<void>;
}

function PassCard({
  pass,
  t,
  user,
  nowMs,
  onPassAction,
}: {
  pass: Reservation;
  t: Dictionary;
  user: UserProfile;
  nowMs: number;
  onPassAction: ActivePassesProps['onPassAction'];
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [transferName, setTransferName] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [tempCelsius, setTempCelsius] = useState('64');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const numericPin = extractNumericPin(pass.pickupCode);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(pass.pickupCode).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  useEffect(() => {
    QRCode.toDataURL(pass.qrPayload, {
      width: 150,
      margin: 1,
      color: { dark: '#161412', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [pass.qrPayload]);

  const isOpen = pass.status === 'reserved' || pass.status === 'en_route' || pass.status === 'reassigned';
  const checkInLeftMin = Math.max(0, Math.ceil((pass.checkInDeadlineAt - nowMs) / 60_000));
  const arrivalLeftMin = Math.max(0, Math.ceil((pass.arrivalDeadlineAt - nowMs) / 60_000));

  const runAction = async (payload: Parameters<ActivePassesProps['onPassAction']>[1]) => {
    setBusy(true);
    setFeedback(null);
    try {
      await onPassAction(pass.id, payload);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid={`pickup-pass-${pass.id}`}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="font-mono-tabular rounded bg-[var(--accent-primary-tint)] px-2 py-0.5 text-[var(--accent-primary)]">
              {pass.pickupCode}
            </span>
            <span className="text-[var(--text-secondary)]">
              Status: <strong className="uppercase">{pass.status.replace('_', ' ')}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-[var(--text-primary)]">
              {(() => {
                const count = pass.actualPortionsDelivered ?? pass.portions;
                return `${count} ${count === 1 ? 'portion' : 'portions'}`;
              })()}
            </span>
          </div>

          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            {pass.dishName}
          </h3>
          <div className="text-xs text-[var(--text-muted)]">
            {pass.donorName} · {pass.neighborhood}
          </div>

          {/* Unlocked Service Gate & Google Maps Route */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 font-semibold text-[var(--accent-primary)]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pass.serviceGateInstructions}</span>
              </div>
              {(() => {
                const dist = haversineDistanceKm(user.geoLat, user.geoLng, pass.geoLat, pass.geoLng);
                return dist !== null ? (
                  <span className="font-mono-tabular shrink-0 rounded bg-[var(--accent-primary-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                    {dist === 0 ? '< 0.2 km' : `${dist} km`}
                  </span>
                ) : null;
              })()}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Security PIN: <strong className="font-mono-tabular">{pass.maskedDispatchPin}</strong>
                </span>
              </div>

              <a
                href={buildGoogleMapsDirectionsUrl({
                  destLat: pass.geoLat,
                  destLng: pass.geoLng,
                  destLabel: `${pass.donorName}, ${pass.neighborhood}`,
                  originLat: user.geoLat,
                  originLng: user.geoLng,
                })}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`maps-directions-${pass.id}`}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors min-h-[38px]"
              >
                <Navigation className="h-3.5 w-3.5 text-[var(--accent-gold-bright)]" />
                {t.openMapsDirections}
              </a>
            </div>

            {pass.assignedRunnerName && (
              <div className="text-[var(--text-secondary)]">
                Assigned Runner: <strong>{pass.assignedRunnerName}</strong>
              </div>
            )}
            {pass.transferredToName && (
              <div className="text-[var(--text-secondary)]">
                Transferred to: <strong>{pass.transferredToName}</strong>
              </div>
            )}
          </div>

          {isOpen && (
            <div className="flex flex-wrap gap-4 font-mono-tabular text-xs text-[var(--text-secondary)]">
              {pass.status === 'reserved' && (
                <span>Check-in deadline: {checkInLeftMin}m</span>
              )}
              <span>Arrival window: {arrivalLeftMin}m</span>
            </div>
          )}

          {pass.lastPingMessage && (
            <p className="text-xs font-medium text-[var(--accent-primary)]">{pass.lastPingMessage}</p>
          )}
          {feedback && (
            <p className="text-xs font-medium text-red-700">{feedback}</p>
          )}
        </div>

        {/* QR Pass Code */}
        <div className="flex shrink-0 flex-col items-center rounded-xl border border-[var(--border-hairline)] bg-white p-3">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR pickup pass ${pass.pickupCode}`}
              className="h-32 w-32"
            />
          ) : (
            <div className="flex h-32 w-32 items-center justify-center text-xs text-[var(--text-muted)]">
              Generating QR...
            </div>
          )}
          <div className="mt-1 font-mono-tabular text-xs font-bold text-[var(--text-primary)]">
            {pass.pickupCode}
          </div>
          {numericPin && (
            <div className="mt-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--accent-primary)]">
              4-digit PIN: {numericPin}
            </div>
          )}
          <div className="text-[11px] text-[var(--text-muted)]">Ready for gate scan</div>
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyCode}
              className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              {copiedCode ? (
                <Check className="h-3 w-3 text-[var(--accent-green)]" />
              ) : (
                <Copy className="h-3 w-3 text-[var(--accent-primary)]" />
              )}
              {copiedCode ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Printer className="h-3 w-3 text-[var(--accent-primary)]" />
              Print
            </button>
          </div>
        </div>
      </div>

      {/* Pass Controls */}
      {isOpen && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-4">
          {pass.status === 'reserved' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction({ action: 'checkin' })}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] min-h-[40px]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t.onMyWay}
            </button>
          )}

          {(!pass.transferUsed || user.role === 'ngo') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowTransfer((v) => !v)}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px]"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              {user.role === 'ngo' ? 'Reassign Runner' : t.transferPass}
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => runAction({ action: 'cancel' })}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] min-h-[40px]"
          >
            {t.cancelGracefully}
          </button>

          {user.role === 'ngo' && (
            <>
              <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1">
                <Thermometer className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="number"
                  aria-label={t.tempCheckLabel}
                  value={tempCelsius}
                  onChange={(e) => setTempCelsius(e.target.value)}
                  className="w-14 bg-transparent font-mono-tabular text-xs font-semibold text-[var(--text-primary)]"
                />
                <span className="text-xs text-[var(--text-muted)]">°C</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction({
                      action: 'reject_temp',
                      tempCelsius: Number(tempCelsius),
                      reason: `Gate arrival temperature ${tempCelsius}°C failed safety check`,
                    })
                  }
                  className="cursor-pointer rounded bg-[var(--accent-crimson)] px-2 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                >
                  {t.rejectTemp}
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => runAction({ action: 'breakdown_reassign' })}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-amber)] bg-[var(--accent-amber-tint)] px-3 py-2 text-xs font-semibold text-[#7A4409] hover:opacity-90 min-h-[40px]"
              >
                <Truck className="h-3.5 w-3.5" />
                {t.breakdownReassign}
              </button>
            </>
          )}
        </div>
      )}

      {showTransfer && isOpen && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--bg-subtle)] p-3">
          <input
            type="text"
            value={transferName}
            onChange={(e) => setTransferName(e.target.value)}
            placeholder={
              user.role === 'ngo' ? 'Vetted volunteer name' : 'Friend full name'
            }
            className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <button
            type="button"
            disabled={busy || transferName.trim().length < 2}
            onClick={async () => {
              await runAction({ action: 'transfer', targetName: transferName.trim() });
              setShowTransfer(false);
              setTransferName('');
            }}
            className="cursor-pointer rounded-lg bg-[var(--bg-obsidian)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            Confirm
          </button>
        </div>
      )}

      {pass.status === 'rejected_temp' && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[var(--accent-crimson-tint)] px-3 py-2 text-xs text-[var(--accent-crimson)]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{pass.rejectionReason} (Zero penalty)</span>
        </div>
      )}
    </div>
  );
}

export function ActivePassesPanel({ t, user, passes, nowMs, onPassAction }: ActivePassesProps) {
  if (passes.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center">
        <p className="font-display text-xl font-bold text-[var(--text-primary)]">
          {t.myPassesTitle}
        </p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Reserve any batch to unlock your QR pass.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
          {t.myPassesTitle}
        </h3>
        <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
          {passes.length} pass(es)
        </span>
      </div>
      {passes.map((p) => (
        <PassCard key={p.id} pass={p} t={t} user={user} nowMs={nowMs} onPassAction={onPassAction} />
      ))}
    </div>
  );
}
