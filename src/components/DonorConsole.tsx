import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Mic,
  QrCode,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import type {
  AllergenType,
  DietType,
  FoodListing,
  ImpactMetrics,
  PackagingType,
  ParsedFoodDraft,
  Reservation,
  UserProfile,
} from '../types/secondserve';
import { DISH_PRESETS, type DishPreset } from '../utils/foodParser';
import { extractNumericPin } from '../utils/pickupCode';
import { QrScannerModal } from './QrScannerModal';
import { DietBadge } from './ui/DietBadge';

interface DonorConsoleProps {
  t: Dictionary;
  user: UserProfile;
  donorListings: FoodListing[];
  donorReservations: Reservation[];
  impact: ImpactMetrics;
  onExtractFood: (text: string, simulateOffline: boolean) => Promise<{ draft: ParsedFoodDraft; fallbackUsed: boolean }>;
  onPublishListing: (payload: {
    dishName: string;
    portions: number;
    weightKg: number;
    diet: DietType;
    packaging: PackagingType;
    allergens: AllergenType[];
    expiresInMinutes: number;
    venueMode: 'open' | 'ngo_only';
    serviceGateInstructions: string;
    freshnessAttested: boolean;
    chefAllergenConfirmed: boolean;
  }) => Promise<void>;
  onVerifyHandoff: (pickupCode: string, actualPortions?: number) => Promise<void>;
  onEarlySoldOut: (listingId: string) => Promise<void>;
  viewSection?: 'all' | 'overview' | 'handoffs';
  externalDraftText?: { text: string; key: number } | null;
}

const ALLERGENS: AllergenType[] = ['dairy', 'gluten', 'nuts', 'soy'];

export function DonorConsole({
  t,
  user,
  donorListings,
  donorReservations,
  impact,
  onExtractFood,
  onPublishListing,
  onVerifyHandoff,
  onEarlySoldOut,
  viewSection = 'all',
  externalDraftText,
}: DonorConsoleProps) {
  const [smartText, setSmartText] = useState('');
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractSource, setExtractSource] = useState<'gemini' | 'local_backup' | null>(null);
  const [listening, setListening] = useState(false);

  // Chef Review Draft Fields (FR-6 Mandatory Sign-Off)
  const [dishName, setDishName] = useState('');
  const [portions, setPortions] = useState(40);
  const [weightKg, setWeightKg] = useState(16);
  const [diet, setDiet] = useState<DietType>('veg');
  const [packaging, setPackaging] = useState<PackagingType>('pre_packed');
  const [allergens, setAllergens] = useState<AllergenType[]>(['dairy', 'gluten']);
  const [expiresInMinutes, setExpiresInMinutes] = useState(120);
  const [venueMode, setVenueMode] = useState<'open' | 'ngo_only'>(
    user.orgId?.includes('bkc') || user.orgId?.includes('imperial') ? 'ngo_only' : 'open'
  );
  const [serviceGateInstructions, setServiceGateInstructions] = useState(
    'Ground Floor Kitchen Side Counter — Verify Pickup Code'
  );
  const [freshnessAttested, setFreshnessAttested] = useState(false);
  const [chefAllergenConfirmed, setChefAllergenConfirmed] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  // Handoff Verifier State (FR-11)
  const [pickupCodeInput, setPickupCodeInput] = useState('');
  const [actualPortionsInput, setActualPortionsInput] = useState('');
  const [handoffResult, setHandoffResult] = useState<string | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);

  const applyPreset = (preset: DishPreset) => {
    setDishName(preset.dishName);
    setPortions(preset.defaultPortions);
    setWeightKg(Number((preset.defaultPortions * preset.kgPerPortion).toFixed(1)));
    setDiet(preset.diet);
    setPackaging(preset.defaultPackaging);
    setAllergens(preset.allergens);
    setFreshnessAttested(false);
    setChefAllergenConfirmed(false);
    setExtractSource(null);
    setPublishNotice(null);
  };

  const handleExtract = async () => {
    if (!smartText.trim()) return;
    setExtracting(true);
    setPublishError(null);
    try {
      const res = await onExtractFood(smartText, simulateOffline);
      setDishName(res.draft.dishName);
      setPortions(res.draft.portions);
      setWeightKg(res.draft.weightKg);
      setDiet(res.draft.diet);
      setPackaging(res.draft.packaging);
      setAllergens(res.draft.allergens);
      setExpiresInMinutes(res.draft.expiresInMinutes);
      if (res.draft.locationNote) setServiceGateInstructions(res.draft.locationNote);
      setExtractSource(res.draft.confidence);
      setFreshnessAttested(false);
      setChefAllergenConfirmed(false);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  useEffect(() => {
    if (!externalDraftText?.text) return;
    setSmartText(externalDraftText.text);
    onExtractFood(externalDraftText.text, false)
      .then((res) => {
        setDishName(res.draft.dishName);
        setPortions(res.draft.portions);
        setWeightKg(res.draft.weightKg);
        setDiet(res.draft.diet);
        setPackaging(res.draft.packaging);
        setAllergens(res.draft.allergens);
        setExpiresInMinutes(res.draft.expiresInMinutes);
        if (res.draft.locationNote) setServiceGateInstructions(res.draft.locationNote);
        setExtractSource(res.draft.confidence);
        setFreshnessAttested(false);
        setChefAllergenConfirmed(false);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDraftText]);

  const handleVoiceEntry = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setSmartText('40 veg thalis at Hall B, good till 11 pm');
      return;
    }
    try {
      const rec = new Rec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      setListening(true);
      rec.onresult = (event) => {
        const spoken = event.results[0]?.[0]?.transcript || '';
        if (spoken) setSmartText(spoken);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const toggleAllergen = (a: AllergenType) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishError(null);
    setPublishNotice(null);
    if (!freshnessAttested || !chefAllergenConfirmed) {
      setPublishError('Both Chef Freshness and Allergen sign-off checkboxes must be confirmed.');
      return;
    }
    setPublishing(true);
    try {
      await onPublishListing({
        dishName,
        portions,
        weightKg,
        diet,
        packaging,
        allergens,
        expiresInMinutes,
        venueMode,
        serviceGateInstructions,
        freshnessAttested,
        chefAllergenConfirmed,
      });
      setPublishNotice(`Published "${dishName}" (${portions} portions) to the live urgency feed.`);
      setDishName('');
      setSmartText('');
      setFreshnessAttested(false);
      setChefAllergenConfirmed(false);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Unable to publish batch.');
    } finally {
      setPublishing(false);
    }
  };

  const verifyPickupCodeNow = async (codeToVerify: string) => {
    setHandoffError(null);
    setHandoffResult(null);
    try {
      const actual = actualPortionsInput ? Number(actualPortionsInput) : undefined;
      await onVerifyHandoff(codeToVerify.trim(), actual);
      setHandoffResult(`Verified pass (${codeToVerify.trim().toUpperCase()}) and updated live Mumbai impact totals.`);
      setPickupCodeInput('');
      setActualPortionsInput('');
    } catch (err) {
      setHandoffError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleVerifyHandoffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickupCodeInput.trim()) return;
    await verifyPickupCodeNow(pickupCodeInput);
  };

  const myBatches = donorListings.filter((l) => l.donorId === user.orgId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h3 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {t.donorConsoleTitle} · {user.orgName || user.name}
          </h3>
        </div>
      </div>

      <div className={viewSection === 'all' ? 'grid gap-6 lg:grid-cols-12' : 'space-y-6'}>
        {/* Left: Surplus Posting + Chef Sign-Off */}
        {(viewSection === 'all' || viewSection === 'overview') && (
        <div className={viewSection === 'all' ? 'space-y-6 lg:col-span-7' : 'space-y-6'}>
          {/* 10-Second Menu Presets */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {t.quickPresets}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {DISH_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary-tint)] transition-colors whitespace-nowrap"
                >
                  {preset.label} ({preset.defaultPortions})
                </button>
              ))}
            </div>

            {/* Natural-Language / Voice Smart Extraction */}
            <div className="mt-5 border-t border-[var(--border-hairline)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="smart-food-input" className="text-xs font-semibold text-[var(--text-secondary)]">
                  {t.smartPostLabel}
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={simulateOffline}
                    onChange={(e) => setSimulateOffline(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                  {t.manualFormToggle}
                </label>
              </div>

              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  id="smart-food-input"
                  type="text"
                  value={smartText}
                  onChange={(e) => setSmartText(e.target.value)}
                  placeholder={t.smartPostPlaceholder}
                  className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleVoiceEntry}
                  className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                >
                  <Mic className="h-3.5 w-3.5" />
                  {listening ? 'Listening...' : t.voiceSpeak}
                </button>
                <button
                  type="button"
                  disabled={extracting || !smartText.trim()}
                  onClick={handleExtract}
                  className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {extracting ? 'Filling...' : t.extractDetails}
                </button>
              </div>

              {extractSource && (
                <div className="mt-2 text-xs font-medium text-[var(--accent-primary)]">
                  Details filled below — confirm freshness and allergens before publishing.
                </div>
              )}
            </div>
          </div>

          {/* Mandatory Chef Allergen & Freshness Review Form (FR-6) */}
          <form
            onSubmit={handlePublish}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <h4 className="font-display text-base font-bold text-[var(--text-primary)]">
              {t.reviewSignOffTitle}
            </h4>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="draft-dish" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Dish / Tray Description
                </label>
                <input
                  id="draft-dish"
                  type="text"
                  required
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  placeholder="e.g. Vegetarian Thali (Dal, Sabzi, Roti, Rice)"
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label htmlFor="draft-portions" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Estimated Portions
                </label>
                <input
                  id="draft-portions"
                  type="number"
                  min={1}
                  max={500}
                  required
                  value={portions}
                  onChange={(e) => {
                    const p = Number(e.target.value);
                    setPortions(p);
                    setWeightKg(Number((p * 0.4).toFixed(1)));
                  }}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm font-semibold text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label htmlFor="draft-expiry" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Safe Shelf Window (Minutes)
                </label>
                <input
                  id="draft-expiry"
                  type="number"
                  min={25}
                  max={360}
                  required
                  value={expiresInMinutes}
                  onChange={(e) => setExpiresInMinutes(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm font-semibold text-[var(--text-primary)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="draft-diet" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Diet Classification
                  </label>
                  <DietBadge diet={diet} label={t.dietLabels[diet]} />
                </div>
                <select
                  id="draft-diet"
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="veg">{t.dietLabels.veg}</option>
                  <option value="egg">{t.dietLabels.egg}</option>
                  <option value="non_veg">{t.dietLabels.non_veg}</option>
                  <option value="vegan">{t.dietLabels.vegan}</option>
                </select>
              </div>

              <div>
                <label htmlFor="draft-packaging" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Packaging &amp; Gate Mode
                </label>
                <select
                  id="draft-packaging"
                  value={packaging}
                  onChange={(e) => setPackaging(e.target.value as PackagingType)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="pre_packed">{t.packagingLabels.pre_packed}</option>
                  <option value="dabba">{t.packagingLabels.dabba}</option>
                  <option value="bulk_vessels">{t.packagingLabels.bulk_vessels}</option>
                </select>
              </div>

              <div>
                <label htmlFor="draft-mode" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Distribution Channel
                </label>
                <select
                  id="draft-mode"
                  value={venueMode}
                  onChange={(e) => setVenueMode(e.target.value as 'open' | 'ngo_only')}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="open">Open Community &amp; Campus (1–4 portions)</option>
                  <option value="ngo_only">Enterprise Bulk (Verified NGOs Only)</option>
                </select>
              </div>

              <div>
                <label htmlFor="draft-gate" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Private Service-Gate Instructions (Hidden until booked)
                </label>
                <input
                  id="draft-gate"
                  type="text"
                  required
                  value={serviceGateInstructions}
                  onChange={(e) => setServiceGateInstructions(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            {/* Allergens */}
            <div>
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                Declared Allergens (From Recipe Template)
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {ALLERGENS.map((a) => {
                  const checked = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`cursor-pointer rounded-md border px-3 py-1 text-xs font-semibold transition-colors ${
                        checked
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-tint)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {t.allergenLabels[a]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mandatory Attestation Checkboxes */}
            <div className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs">
              <label className="flex cursor-pointer items-start gap-2.5 text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={freshnessAttested}
                  onChange={(e) => setFreshnessAttested(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                />
                <span>{t.freshnessCheckLabel}</span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={chefAllergenConfirmed}
                  onChange={(e) => setChefAllergenConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
                />
                <span>{t.allergenCheckLabel}</span>
              </label>
            </div>

            {publishError && (
              <div className="flex items-center gap-2 rounded-lg bg-[var(--accent-crimson-tint)] px-3 py-2 text-xs text-[var(--accent-crimson)]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{publishError}</span>
              </div>
            )}
            {publishNotice && (
              <div className="flex items-center gap-2 rounded-lg bg-[var(--accent-green-tint)] px-3 py-2 text-xs text-[var(--accent-green)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{publishNotice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={publishing}
              className="cursor-pointer w-full rounded-lg bg-[var(--bg-obsidian)] px-4 py-3 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors"
            >
              {publishing ? 'Publishing...' : t.publishBatch}
            </button>
          </form>
        </div>
        )}

        {/* Right: Handoff Verification + Active Batches + Insights */}
        {(viewSection === 'all' || viewSection === 'handoffs') && (
        <div className={viewSection === 'all' ? 'space-y-6 lg:col-span-5' : 'grid gap-6 lg:grid-cols-2'}>
          {/* Handoff Verification (FR-11) */}
          <form
            onSubmit={handleVerifyHandoffSubmit}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[var(--accent-primary)]" />
                <h4 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  {t.verifyHandoffTitle}
                </h4>
              </div>
              <button
                type="button"
                data-testid="open-qr-scanner-btn"
                onClick={() => setQrScannerOpen(true)}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[#EDE0C6] transition-colors min-h-[38px]"
              >
                <Camera className="h-3.5 w-3.5" />
                Scan QR
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="verify-code" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Pickup Code or 4-Digit PIN
                </label>
                <input
                  id="verify-code"
                  data-testid="verify-code-input"
                  type="text"
                  required
                  value={pickupCodeInput}
                  onChange={(e) => setPickupCodeInput(e.target.value)}
                  placeholder="2021 or MFH-2021"
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm font-bold uppercase text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="verify-actual" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Actual Portions (Optional)
                </label>
                <input
                  id="verify-actual"
                  type="number"
                  min={1}
                  max={500}
                  value={actualPortionsInput}
                  onChange={(e) => setActualPortionsInput(e.target.value)}
                  placeholder="Match pass"
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)]">
              Enter just the 4 digits (e.g. 2021), omit the hyphen (MFH2021), paste a QR pass, or scan directly.
            </p>

            {handoffError && <p className="text-xs text-[var(--accent-crimson)]">{handoffError}</p>}
            {handoffResult && <p className="text-xs font-medium text-[var(--accent-green)]">{handoffResult}</p>}
            <button
              type="submit"
              data-testid="verify-submit-btn"
              className="cursor-pointer w-full rounded-lg bg-[var(--bg-obsidian)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] min-h-[42px]"
            >
              {t.markCollected}
            </button>
          </form>

          {/* Incoming Reservations for this Kitchen */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Incoming Pickups ({donorReservations.length})
            </h4>
            {donorReservations.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                No incoming reservations yet for your kitchen.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {donorReservations.slice(0, 6).map((r) => {
                  const pin = extractNumericPin(r.pickupCode);
                  return (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {r.claimerName} · {r.portions} portions
                        </div>
                        <div className="text-[var(--text-muted)]">
                          PIN: <span className="font-mono-tabular font-bold text-[var(--text-primary)]">{pin || r.pickupCode}</span> · {r.pickupCode} · {r.status}
                        </div>
                      </div>
                      {(r.status === 'reserved' || r.status === 'en_route' || r.status === 'reassigned') && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPickupCodeInput(pin || r.pickupCode)}
                            className="cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            Fill PIN
                          </button>
                          <button
                            type="button"
                            onClick={() => void verifyPickupCodeNow(pin || r.pickupCode)}
                            className="cursor-pointer rounded bg-[var(--accent-primary-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[#EADDC6]"
                          >
                            Verify Now
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Kitchen Batches + Early Sold-Out */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Active Kitchen Batches ({myBatches.length})
            </h4>
            <div className="mt-3 space-y-2.5">
              {myBatches.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">{b.dishName}</div>
                    <div className="mt-0.5 font-mono-tabular text-[var(--text-muted)]">
                      {b.remainingPortions}/{b.totalPortions} left · {b.status}
                    </div>
                  </div>
                  {b.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onEarlySoldOut(b.id)}
                      className="cursor-pointer inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {t.earlySoldOut}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Free Kitchen Surplus Insights (FR-12) */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Free Kitchen Surplus Insights
            </h4>
            <div className="mt-3 space-y-3">
              {impact.kitchenInsights.map((ins) => (
                <div key={ins.dishName} className="border-b border-[var(--border-hairline)] pb-2.5 last:border-0 last:pb-0 text-xs">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {ins.dishName} ({ins.avgWeeklySurplusPortions} portions/wk)
                  </div>
                  <p className="mt-0.5 text-[var(--text-muted)]">{ins.recommendation}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        )}
      </div>

      <QrScannerModal
        open={qrScannerOpen}
        onClose={() => setQrScannerOpen(false)}
        onDetectedCode={(rawPayload, extractedCode) => {
          setQrScannerOpen(false);
          setPickupCodeInput(extractedCode);
          void verifyPickupCodeNow(rawPayload);
        }}
      />
    </div>
  );
}
