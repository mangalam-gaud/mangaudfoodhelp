import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LocateFixed, Mic, Search } from 'lucide-react';
import type { LoginResult, SignUpPayload } from './components/AuthRoleModal';
import { HeaderNav } from './components/HeaderNav';
import { ListingFeed } from './components/ListingFeed';
import { OfflineIndicator, PWAInstallPopup } from './components/PWAControls';
import {
  DashboardShell,
  getRoleSidebarItems,
  type DashboardTabId,
} from './components/layout/DashboardShell';
import {
  DashboardViewSkeleton,
  FeedGridSkeleton,
  ImpactTableSkeleton,
  ModalSkeleton,
} from './components/ui/Skeletons';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useRevealOnScroll } from './hooks/useRevealOnScroll';
import { LANGUAGE_LABELS, TRANSLATIONS } from './i18n/translations';
import type {
  AppBootstrapPayload,
  DietType,
  FoodListing,
  Language,
  ParsedFoodDraft,
  UserRole,
} from './types/secondserve';
import {
  clearQueuedKitchenBatches,
  enqueueKitchenBatch,
  loadCachedListings,
  loadCachedPasses,
  loadQueuedKitchenBatches,
  saveCachedListings,
  saveCachedPasses,
} from './utils/offlineCache';
import { buildRoleNotifications, type FeedSortMode } from './utils/workspaceHelpers';

const AuthRoleModal = lazy(() =>
  import('./components/AuthRoleModal').then((m) => ({ default: m.AuthRoleModal }))
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const ClaimPortionModal = lazy(() =>
  import('./components/ClaimAndPassModal').then((m) => ({ default: m.ClaimPortionModal }))
);
const ActivePassesPanel = lazy(() =>
  import('./components/ClaimAndPassModal').then((m) => ({ default: m.ActivePassesPanel }))
);
const DonorConsole = lazy(() =>
  import('./components/DonorConsole').then((m) => ({ default: m.DonorConsole }))
);
const AdminTrustConsole = lazy(() =>
  import('./components/AdminTrustConsole').then((m) => ({ default: m.AdminTrustConsole }))
);
const ImpactSection = lazy(() =>
  import('./components/ImpactSection').then((m) => ({ default: m.ImpactSection }))
);
const KitchenDirectoryView = lazy(() =>
  import('./components/dashboard/KitchenDirectoryView').then((m) => ({
    default: m.KitchenDirectoryView,
  }))
);
const GeminiVoiceAssistant = lazy(() =>
  import('./components/GeminiVoiceAssistant').then((m) => ({ default: m.GeminiVoiceAssistant }))
);

const EMPTY_BOOTSTRAP: AppBootstrapPayload = {
  user: null,
  listings: [],
  organizations: [],
  myReservations: [],
  donorReservations: [],
  incidents: [],
  impact: {
    mealsSaved: 0,
    weightRescuedKg: 0,
    co2PreventedKg: 0,
    activeVenuesCount: 0,
    topDonors: [],
    kitchenInsights: [],
  },
  serverTime: Date.now(),
};

function getDefaultTabForRole(role: UserRole): DashboardTabId {
  if (role === 'donor') return 'donor_overview';
  if (role === 'admin') return 'approvals';
  return 'feed';
}

export default function App() {
  const [language, setLanguage] = useState<Language>('en');
  // Auth Bearer token held strictly in memory (never written to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [data, setData] = useState<AppBootstrapPayload>(EMPTY_BOOTSTRAP);
  const [loading, setLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [activeTab, setActiveTab] = useState<DashboardTabId>('feed');
  const [visitorView, setVisitorView] = useState<'landing' | 'all_meals'>('landing');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [pwaPopupOpen, setPwaPopupOpen] = useState(false);
  const [claimingListing, setClaimingListing] = useState<FoodListing | null>(null);
  const [queuedCount, setQueuedCount] = useState(() => loadQueuedKitchenBatches().length);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Editorial hero mode & search states
  const [heroMode, setHeroMode] = useState<'find' | 'share'>('find');
  const [heroQuery, setHeroQuery] = useState('');
  const [deviceCoords, setDeviceCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [voiceLaunchSignal, setVoiceLaunchSignal] = useState(0);

  const [assistantFilter, setAssistantFilter] = useState<{
    diet?: 'all' | DietType;
    channel?: 'all' | 'open' | 'ngo_only';
  }>({});
  const [externalSearchQuery, setExternalSearchQuery] = useState<{ value: string; key: number } | undefined>(undefined);
  const [externalSortBy, setExternalSortBy] = useState<{ value: FeedSortMode; key: number } | undefined>(undefined);
  const [externalDonorDraft, setExternalDonorDraft] = useState<{ text: string; key: number } | null>(null);

  const isOnline = useOnlineStatus();
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = authToken;
  const authVersionRef = useRef(0);

  const t = TRANSLATIONS[language];

  useRevealOnScroll(`${activeTab}-${data.listings.length}-${loading}`);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const authHeaders = useCallback((tokenOverride?: string | null): HeadersInit => {
    const activeToken = tokenOverride !== undefined ? tokenOverride : tokenRef.current;
    return activeToken
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${activeToken}` }
      : { 'Content-Type': 'application/json' };
  }, []);

  const fetchBootstrap = useCallback(
    async (tokenOverride?: string | null) => {
      const requestAuthVersion = authVersionRef.current;
      try {
        const res = await fetch('/api/bootstrap', {
          headers: authHeaders(tokenOverride),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Unable to load live food rescue feed.');
        }
        const payload = (await res.json()) as AppBootstrapPayload;
        if (requestAuthVersion !== authVersionRef.current) {
          return;
        }
        if (tokenRef.current && !payload.user) {
          tokenRef.current = null;
          setAuthToken(null);
        }
        setData(payload);
        setFeedError(null);
        saveCachedListings(payload.listings);
        if (payload.myReservations.length > 0) {
          saveCachedPasses(payload.myReservations);
        }
      } catch (err) {
        if (requestAuthVersion !== authVersionRef.current) {
          return;
        }
        setFeedError(
          err instanceof Error ? err.message : 'Live kitchen feed is temporarily unavailable.'
        );
        setData((prev) => ({
          ...prev,
          listings: prev.listings.length > 0 ? prev.listings : loadCachedListings(),
          myReservations:
            prev.myReservations.length > 0 ? prev.myReservations : loadCachedPasses(),
        }));
      } finally {
        setLoading(false);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    fetchBootstrap();
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, [fetchBootstrap]);

  useEffect(() => {
    const source = new EventSource('/api/events');
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as { type?: string };
        if (parsed.type === 'state_update') {
          fetchBootstrap();
        }
      } catch {
        // Ignore SSE heartbeat
      }
    };
    return () => source.close();
  }, [fetchBootstrap]);

  useEffect(() => {
    if (!isOnline || !authToken) return;
    const queued = loadQueuedKitchenBatches();
    if (queued.length === 0) return;

    (async () => {
      for (const item of queued) {
        await fetch('/api/listings', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify(item.payload),
        });
      }
      clearQueuedKitchenBatches();
      setQueuedCount(0);
      await fetchBootstrap();
      showToast('Queued kitchen entries published.');
    })();
  }, [isOnline, authToken, authHeaders, fetchBootstrap, showToast]);

  const listingTranslationKey = useMemo(
    () =>
      data.listings
        .filter((l) => language !== 'en' && !l.translations?.[language])
        .map((l) => l.id)
        .join(','),
    [data.listings, language]
  );

  useEffect(() => {
    if (language === 'en' || !listingTranslationKey) return;
    const ids = listingTranslationKey.split(',').filter(Boolean).slice(0, 30);
    if (ids.length === 0) return;

    fetch('/api/gemini/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listingIds: ids, targetLanguage: language }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          res: {
            translations?: Record<
              string,
              { dishName: string; neighborhood: string; pickupNote: string }
            >;
          } | null
        ) => {
          if (!res?.translations) return;
          setData((prev) => ({
            ...prev,
            listings: prev.listings.map((l) =>
              res.translations?.[l.id]
                ? {
                    ...l,
                    translations: {
                      ...l.translations,
                      [language]: res.translations[l.id],
                    },
                  }
                : l
            ),
          }));
        }
      )
      .catch(() => undefined);
  }, [language, listingTranslationKey]);

  const handleLanguageChange = useCallback(
    (nextLang: Language) => {
      setLanguage(nextLang);
      if (tokenRef.current) {
        fetch('/api/user/language', {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({ language: nextLang }),
        }).catch(() => undefined);
      }
    },
    [authHeaders]
  );

  const requestDeviceGps = useCallback((): Promise<{ lat: number; lng: number } | null> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('GPS is unavailable on this browser; select your area directly.');
      return Promise.resolve(null);
    }
    setLocatingGps(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
          };
          setDeviceCoords(coords);
          setExternalSortBy({ value: 'nearest', key: Date.now() });
          setLocatingGps(false);
          showToast('Mumbai GPS location pinned — nearby kitchens sorted first.');
          resolve(coords);
        },
        () => {
          setLocatingGps(false);
          showToast('Location permission declined — showing all Mumbai neighborhoods.');
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }, [showToast]);

  const effectiveCoords = useMemo(() => {
    if (deviceCoords) return deviceCoords;
    if (data.user?.geoLat != null && data.user?.geoLng != null) {
      return { lat: data.user.geoLat, lng: data.user.geoLng };
    }
    return null;
  }, [deviceCoords, data.user?.geoLat, data.user?.geoLng]);

  const applyAuthenticatedPayload = (body: {
    token?: string;
    bootstrap?: AppBootstrapPayload;
  }) => {
    if (!body.token || !body.bootstrap) return;
    authVersionRef.current += 1;
    tokenRef.current = body.token;
    setAuthToken(body.token);
    setData(body.bootstrap);
    setFeedError(null);
    if (body.bootstrap.user) {
      setActiveTab(getDefaultTabForRole(body.bootstrap.user.role));
    }
    if (body.bootstrap.myReservations.length > 0) {
      saveCachedPasses(body.bootstrap.myReservations);
    }
  };

  const handleLogin = async (email: string, password: string): Promise<LoginResult> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = (await res.json()) as {
      token?: string;
      bootstrap?: AppBootstrapPayload;
      requiresTotp?: boolean;
      challengeToken?: string;
      userHint?: { name: string; email: string };
      error?: string;
    };
    if (!res.ok) {
      throw new Error(body.error || 'Sign in failed');
    }
    if (body.requiresTotp && body.challengeToken) {
      return {
        requiresTotp: true,
        challengeToken: body.challengeToken,
        userHint: body.userHint,
      };
    }
    if (!body.token || !body.bootstrap) {
      throw new Error(body.error || 'Sign in failed');
    }
    applyAuthenticatedPayload(body);
    showToast(`Signed in as ${body.bootstrap.user?.name}`);
    return { requiresTotp: false };
  };

  const handleVerifyTotp = async (challengeToken: string, code: string) => {
    const res = await fetch('/api/auth/login/totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeToken, code }),
    });
    const body = (await res.json()) as {
      token?: string;
      bootstrap?: AppBootstrapPayload;
      usedBackupCode?: boolean;
      remainingBackupCodes?: number;
      error?: string;
    };
    if (!res.ok || !body.token || !body.bootstrap) {
      throw new Error(body.error || 'Verification failed');
    }
    applyAuthenticatedPayload(body);
    if (body.usedBackupCode) {
      showToast(
        `Signed in with backup code (${body.remainingBackupCodes ?? 0} remaining).`
      );
    } else {
      showToast(`Signed in as ${body.bootstrap.user?.name}`);
    }
  };

  const handleSignUp = async (payload: SignUpPayload) => {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as {
      token?: string;
      bootstrap?: AppBootstrapPayload;
      error?: string;
    };
    if (!res.ok || !body.token || !body.bootstrap) {
      throw new Error(body.error || 'Registration failed');
    }
    applyAuthenticatedPayload(body);
    showToast(`Welcome to Mangaud-FoodHelp, ${body.bootstrap.user?.name}`);
  };

  const handleDemoSignIn = async (demoUserId: string) => {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', demoUserId }),
    });
    const body = (await res.json()) as {
      token?: string;
      bootstrap?: AppBootstrapPayload;
      error?: string;
    };
    if (!res.ok || !body.token || !body.bootstrap) {
      throw new Error(body.error || 'Sign in failed');
    }
    applyAuthenticatedPayload(body);
    showToast(`Signed in as ${body.bootstrap.user?.name}`);
  };

  const handleSaveProfile = async (payload: {
    name: string;
    phone?: string;
    dob?: string;
    neighborhood?: string;
    geoLat?: number;
    geoLng?: number;
    avatarUrl?: string | null;
  }) => {
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as {
      bootstrap?: AppBootstrapPayload;
      error?: string;
    };
    if (!res.ok || !body.bootstrap) {
      throw new Error(body.error || 'Unable to update profile');
    }
    setData(body.bootstrap);
    showToast('Profile saved.');
  };

  const handleSignOut = async () => {
    if (authToken) {
      await fetch('/api/auth/signout', {
        method: 'POST',
        headers: authHeaders(),
      }).catch(() => undefined);
    }
    authVersionRef.current += 1;
    tokenRef.current = null;
    setAuthToken(null);
    setActiveTab('feed');
    await fetchBootstrap(null);
    showToast('Signed out.');
  };

  const handleConfirmClaim = async (listingId: string, portions: number, runnerName?: string) => {
    const res = await fetch('/api/claims', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ listingId, portions, runnerName }),
    });
    const body = (await res.json()) as { reservation?: { pickupCode: string }; error?: string };
    if (!res.ok || !body.reservation) {
      throw new Error(body.error || 'Claim rejected.');
    }
    await fetchBootstrap();
    setActiveTab('passes');
    showToast(
      `Reserved ${portions} ${portions === 1 ? 'portion' : 'portions'}! Pickup code ${body.reservation.pickupCode} unlocked.`
    );
  };

  const handleJoinWaitlist = async (listingId: string) => {
    const res = await fetch(`/api/listings/${listingId}/waitlist`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      await fetchBootstrap();
      showToast('Added to waitlist — you will be notified if portions reopen.');
    }
  };

  const handlePassAction = async (
    reservationId: string,
    payload: {
      action: 'checkin' | 'cancel' | 'transfer' | 'reject_temp' | 'breakdown_reassign';
      targetName?: string;
      tempCelsius?: number;
      reason?: string;
    }
  ) => {
    const res = await fetch(`/api/claims/${reservationId}/action`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(body.error || 'Action failed');
    await fetchBootstrap();
    showToast('Pickup pass updated.');
  };

  const handleExtractFood = async (
    text: string,
    manualMode: boolean
  ): Promise<{ draft: ParsedFoodDraft; fallbackUsed: boolean }> => {
    const res = await fetch('/api/gemini/extract-food', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ text, manualMode }),
    });
    const body = (await res.json()) as {
      draft?: ParsedFoodDraft;
      fallbackUsed?: boolean;
      error?: string;
    };
    if (!res.ok || !body.draft) {
      throw new Error(body.error || 'Extraction failed');
    }
    return { draft: body.draft, fallbackUsed: !!body.fallbackUsed };
  };

  const handlePublishListing = async (payload: Record<string, unknown>) => {
    if (!navigator.onLine) {
      const nextQueue = enqueueKitchenBatch(payload);
      setQueuedCount(nextQueue.length);
      showToast('Saved — batch will publish automatically once reconnected.');
      return;
    }
    const res = await fetch('/api/listings', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(body.error || 'Publish failed');
    await fetchBootstrap();
    showToast('Surplus meal published to live Mumbai feed.');
  };

  const handleVerifyHandoff = async (pickupCode: string, actualPortions?: number) => {
    const res = await fetch('/api/donor/verify-handoff', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ pickupCode, actualPortions }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(body.error || 'Verification failed');
    await fetchBootstrap();
    showToast(`Handoff verified for ${pickupCode.toUpperCase()}.`);
  };

  const handleEarlySoldOut = async (listingId: string) => {
    const res = await fetch(`/api/listings/${listingId}/sold-out`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      await fetchBootstrap();
      showToast('Early sold-out alert dispatched to en-route claimers.');
    }
  };

  const handleUpdateOrgStatus = async (
    orgId: string,
    status: 'verified' | 'pending' | 'suspended'
  ) => {
    const res = await fetch(`/api/admin/organizations/${orgId}/status`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await fetchBootstrap();
      showToast(`Partner status updated to ${status}.`);
    }
  };

  const handleResolveIncident = async (incidentId: string) => {
    const res = await fetch(`/api/admin/incidents/${incidentId}/resolve`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      await fetchBootstrap();
    }
  };

  const handleLiveUiAction = useCallback(
    (action: { name: string; args: Record<string, unknown> }) => {
      if (action.name === 'apply_filters' || action.name === 'apply_feed_filters') {
        const diet = action.args.diet as 'all' | DietType | undefined;
        const channel = action.args.channel as 'all' | 'open' | 'ngo_only' | undefined;
        const searchQuery = action.args.searchQuery as string | undefined;
        const sortBy = action.args.sortBy as FeedSortMode | undefined;
        if (diet || channel) {
          setAssistantFilter({ diet, channel });
        }
        if (searchQuery !== undefined) {
          setExternalSearchQuery({ value: searchQuery, key: Date.now() });
        }
        if (sortBy === 'nearest' || sortBy === 'soonest') {
          setExternalSortBy({ value: sortBy, key: Date.now() });
        }
        if (data.user) {
          setActiveTab('feed');
        } else {
          document.getElementById('live-feed')?.scrollIntoView({ behavior: 'smooth' });
        }
      } else if (action.name === 'navigate' || action.name === 'navigate_workspace') {
        const tab = String(action.args.destination || action.args.tab || 'feed');
        if (tab === 'auth' && !data.user) {
          setAuthModalOpen(true);
          return;
        }
        if (tab === 'profile' && data.user) {
          setProfileModalOpen(true);
          return;
        }
        if (data.user) {
          if (
            tab === 'feed' ||
            tab === 'passes' ||
            tab === 'kitchens' ||
            tab === 'impact' ||
            tab === 'donor_overview' ||
            tab === 'donor_handoffs' ||
            tab === 'approvals' ||
            tab === 'incidents'
          ) {
            setActiveTab(tab);
          }
        } else {
          const anchor = tab === 'kitchens' ? 'partners' : tab === 'impact' ? 'impact' : 'live-feed';
          document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
        }
      } else if (action.name === 'open_claim' || action.name === 'prepare_claim_meal') {
        const listingId = String(action.args.listingId || '');
        if (!data.user || data.user.role === 'visitor') {
          setAuthModalOpen(true);
          return;
        }
        const found = data.listings.find((l) => l.id === listingId);
        if (found) {
          setClaimingListing(found);
        }
      } else if (action.name === 'change_language' || action.name === 'change_app_language') {
        const lang = action.args.language as Language;
        if (lang === 'en' || lang === 'hi' || lang === 'mr' || lang === 'gu') {
          handleLanguageChange(lang);
        }
      } else if (action.name === 'prefill_donor' || action.name === 'prefill_donor_batch') {
        const description = String(action.args.rawText || action.args.description || '').trim();
        if (description && data.user?.role === 'donor') {
          setExternalDonorDraft({ text: description, key: Date.now() });
          setActiveTab('donor_overview');
        }
      } else if (action.name === 'maps_directions' || action.name === 'open_google_maps_directions') {
        const directionsUrl = String(action.args.url || action.args.directionsUrl || '');
        if (directionsUrl) {
          showToast('Tap Maps on the matched card in the Voice Guide to launch Google Maps.');
        }
      }
    },
    [data.listings, data.user, handleLanguageChange, showToast]
  );

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (heroMode === 'share') {
      if (heroQuery.trim() && data.user?.role === 'donor') {
        setExternalDonorDraft({ text: heroQuery.trim(), key: Date.now() });
        setActiveTab('donor_overview');
      } else {
        setAuthModalOpen(true);
      }
      return;
    }
    setExternalSearchQuery({ value: heroQuery.trim(), key: Date.now() });
    setVisitorView('all_meals');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const userRole: UserRole = data.user?.role || 'visitor';

  const activeFeedCount = useMemo(
    () =>
      data.listings.filter(
        (l) => l.status === 'active' && l.remainingPortions > 0 && l.expiresAt > nowMs
      ).length,
    [data.listings, nowMs]
  );

  const livePortionsAvailable = useMemo(
    () =>
      data.listings.reduce(
        (sum, l) =>
          l.status === 'active' && l.remainingPortions > 0 && l.expiresAt > nowMs
            ? sum + l.remainingPortions
            : sum,
        0
      ),
    [data.listings, nowMs]
  );

  const openPassesCount = useMemo(
    () =>
      data.myReservations.filter(
        (r) => r.status === 'reserved' || r.status === 'en_route' || r.status === 'reassigned'
      ).length,
    [data.myReservations]
  );

  const incomingPickupsCount = useMemo(
    () =>
      data.donorReservations.filter((r) => r.status === 'reserved' || r.status === 'en_route')
        .length,
    [data.donorReservations]
  );

  const pendingOrgsCount = useMemo(
    () => data.organizations.filter((o) => o.verificationStatus === 'pending').length,
    [data.organizations]
  );

  const openIncidentsCount = useMemo(
    () => data.incidents.filter((i) => !i.resolved).length,
    [data.incidents]
  );

  const sidebarItems = useMemo(
    () =>
      getRoleSidebarItems(userRole, t, {
        activeFeed: activeFeedCount,
        openPasses: openPassesCount,
        incomingPickups: incomingPickupsCount,
        pendingOrgs: pendingOrgsCount,
        openIncidents: openIncidentsCount,
      }),
    [
      userRole,
      t,
      activeFeedCount,
      openPassesCount,
      incomingPickupsCount,
      pendingOrgsCount,
      openIncidentsCount,
    ]
  );

  const notifications = useMemo(
    () =>
      buildRoleNotifications({
        user: data.user,
        myReservations: data.myReservations,
        donorReservations: data.donorReservations,
        organizations: data.organizations,
        incidents: data.incidents,
        nowMs,
      }),
    [data.user, data.myReservations, data.donorReservations, data.organizations, data.incidents, nowMs]
  );

  const renderRoleOverviewStrip = () => {
    if (!data.user) return null;
    const role = data.user.role;
    if (role === 'donor') {
      const myBatches = data.listings.filter((l) => l.donorId === data.user?.orgId).length;
      return (
        <div
          data-testid="role-dashboard-summary"
          className="mb-6 grid grid-cols-3 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
        >
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Kitchen Batches</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--text-primary)]">{myBatches}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Pending Pickups</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-primary)]">{incomingPickupsCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Network Shared</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-green)]">{data.impact.mealsSaved}</div>
          </div>
        </div>
      );
    }
    if (role === 'admin') {
      return (
        <div
          data-testid="role-dashboard-summary"
          className="mb-6 grid grid-cols-3 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
        >
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Pending KYC</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-amber)]">{pendingOrgsCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Open Incidents</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-crimson)]">{openIncidentsCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Verified Partners</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-green)]">
              {data.organizations.filter((o) => o.verificationStatus === 'verified').length}
            </div>
          </div>
        </div>
      );
    }
    if (role === 'ngo') {
      const bulkCount = data.listings.filter(
        (l) => l.status === 'active' && l.venueMode === 'ngo_only' && l.remainingPortions > 0 && l.expiresAt > nowMs
      ).length;
      return (
        <div
          data-testid="role-dashboard-summary"
          className="mb-6 grid grid-cols-3 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
        >
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Bulk NGO Batches</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-primary)]">{bulkCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Active Dispatches</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--text-primary)]">{openPassesCount}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Open Meals</div>
            <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-green)]">{activeFeedCount}</div>
          </div>
        </div>
      );
    }
    return (
      <div
        data-testid="role-dashboard-summary"
        className="mb-6 grid grid-cols-3 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
      >
        <div>
          <div className="text-[11px] font-medium text-[var(--text-muted)]">{t.portionsAvailableNow}</div>
          <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-primary)]">{livePortionsAvailable}</div>
        </div>
        <div>
          <div className="text-[11px] font-medium text-[var(--text-muted)]">{t.myPassesTitle}</div>
          <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--text-primary)]">{openPassesCount}</div>
        </div>
        <div>
          <div className="text-[11px] font-medium text-[var(--text-muted)]">{t.activeVenues}</div>
          <div className="mt-0.5 font-mono-tabular text-xl font-bold text-[var(--accent-green)]">{data.impact.activeVenuesCount}</div>
        </div>
      </div>
    );
  };

  const renderDashboardContent = () => {
    if (!data.user) return null;

    if (activeTab === 'feed') {
      return loading ? (
        <FeedGridSkeleton />
      ) : (
        <ListingFeed
          t={t}
          language={language}
          listings={data.listings}
          userRole={userRole}
          userCoords={effectiveCoords ?? undefined}
          externalDietFilter={assistantFilter.diet}
          externalChannelFilter={assistantFilter.channel}
          externalSearchQuery={externalSearchQuery}
          externalSortBy={externalSortBy}
          nowMs={nowMs}
          embedded
          onClaimClick={(listing) => setClaimingListing(listing)}
          onJoinWaitlist={handleJoinWaitlist}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      );
    }

    if (activeTab === 'passes' && (userRole === 'individual' || userRole === 'ngo')) {
      return (
        <Suspense fallback={<DashboardViewSkeleton />}>
          <ActivePassesPanel
            t={t}
            user={data.user}
            passes={data.myReservations}
            nowMs={nowMs}
            onPassAction={handlePassAction}
          />
        </Suspense>
      );
    }

    if (activeTab === 'kitchens') {
      return (
        <Suspense fallback={<DashboardViewSkeleton />}>
          <KitchenDirectoryView organizations={data.organizations} user={data.user} />
        </Suspense>
      );
    }

    if (activeTab === 'impact') {
      return (
        <Suspense fallback={<ImpactTableSkeleton />}>
          <ImpactSection t={t} impact={data.impact} embedded />
        </Suspense>
      );
    }

    if (
      userRole === 'donor' &&
      (activeTab === 'donor_overview' || activeTab === 'donor_handoffs')
    ) {
      return (
        <Suspense fallback={<DashboardViewSkeleton />}>
          <DonorConsole
            t={t}
            user={data.user}
            donorListings={data.listings}
            donorReservations={data.donorReservations}
            impact={data.impact}
            viewSection={activeTab === 'donor_handoffs' ? 'handoffs' : 'overview'}
            externalDraftText={externalDonorDraft}
            onExtractFood={handleExtractFood}
            onPublishListing={handlePublishListing}
            onVerifyHandoff={handleVerifyHandoff}
            onEarlySoldOut={handleEarlySoldOut}
          />
        </Suspense>
      );
    }

    if (userRole === 'admin' && (activeTab === 'approvals' || activeTab === 'incidents')) {
      return (
        <Suspense fallback={<DashboardViewSkeleton />}>
          <AdminTrustConsole
            t={t}
            organizations={data.organizations}
            incidents={data.incidents}
            impact={data.impact}
            viewSection={activeTab}
            onUpdateOrgStatus={handleUpdateOrgStatus}
            onResolveIncident={handleResolveIncident}
          />
        </Suspense>
      );
    }

    return (
      <ListingFeed
        t={t}
        language={language}
        listings={data.listings}
        userRole={userRole}
        userCoords={effectiveCoords ?? undefined}
        externalDietFilter={assistantFilter.diet}
        externalChannelFilter={assistantFilter.channel}
        externalSearchQuery={externalSearchQuery}
        externalSortBy={externalSortBy}
        nowMs={nowMs}
        embedded
        onClaimClick={(listing) => setClaimingListing(listing)}
        onJoinWaitlist={handleJoinWaitlist}
        onOpenAuth={() => setAuthModalOpen(true)}
      />
    );
  };

  return (
    <div id="top" className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {toastMessage && (
        <div
          role="status"
          className="modal-panel-enter fixed top-16 right-4 z-50 max-w-sm rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-obsidian)] px-4 py-3 text-xs font-medium text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {data.user ? (
        <DashboardShell
          t={t}
          user={data.user}
          language={language}
          activeTab={activeTab}
          navItems={sidebarItems}
          notifications={notifications}
          onSelectTab={setActiveTab}
          onLanguageChange={handleLanguageChange}
          onOpenProfile={() => setProfileModalOpen(true)}
          onSignOut={handleSignOut}
          onOpenPwaPopup={() => setPwaPopupOpen(true)}
        >
          {feedError && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5CFA9] bg-[var(--accent-primary-tint)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
              <span>{feedError}</span>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  fetchBootstrap();
                }}
                className="cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Retry
              </button>
            </div>
          )}

          {renderRoleOverviewStrip()}
          {renderDashboardContent()}
        </DashboardShell>
      ) : (
        <>
          <HeaderNav
            t={t}
            user={null}
            language={language}
            onLanguageChange={handleLanguageChange}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenProfile={() => setProfileModalOpen(true)}
            onSignOut={handleSignOut}
            onOpenPwaPopup={() => setPwaPopupOpen(true)}
          />

          {visitorView === 'all_meals' ? (
            <main data-testid="all-meals-module-view" className="min-h-[75vh] bg-[var(--bg-canvas)] py-8">
              <div className="mx-auto max-w-7xl px-4 sm:px-6">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
                  <button
                    type="button"
                    data-testid="all-meals-back-btn"
                    onClick={() => setVisitorView('landing')}
                    className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[40px]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {t.backToHome}
                  </button>
                  <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-primary)]">
                    {t.sloganFoodForEveryone}
                  </span>
                </div>

                {loading ? (
                  <FeedGridSkeleton />
                ) : (
                  <ListingFeed
                    t={t}
                    language={language}
                    listings={data.listings}
                    userRole="visitor"
                    userCoords={effectiveCoords ?? undefined}
                    externalDietFilter={assistantFilter.diet}
                    externalChannelFilter={assistantFilter.channel}
                    externalSearchQuery={externalSearchQuery}
                    externalSortBy={externalSortBy}
                    nowMs={nowMs}
                    embedded
                    onClaimClick={(listing) => setClaimingListing(listing)}
                    onJoinWaitlist={handleJoinWaitlist}
                    onOpenAuth={() => setAuthModalOpen(true)}
                  />
                )}
              </div>
            </main>
          ) : (
            <main>
              {/* Atmospheric Daylight Editorial Hero */}
              <section className="relative overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                  <img
                    src="/src/assets/images/hero_mumbai_editorial_1797407682607.jpg"
                    alt=""
                    className="h-full w-full object-cover object-center opacity-22"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-[#FAF7F2]/92 via-[#FAF7F2]/80 to-[#FAF7F2]" />
                </div>

                <div className="relative mx-auto max-w-6xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16 sm:pb-12">
                  <div className="mx-auto max-w-3xl text-center">
                    <p className="hero-enter inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-primary)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-green)]" aria-hidden="true" />
                      {t.heroEyebrow}
                    </p>

                    <h1 className="hero-enter hero-delay-1 mt-4 font-display text-4xl font-semibold leading-[1.04] tracking-tight text-[var(--text-primary)] sm:text-6xl headline-balance">
                      {language === 'en' ? (
                        <>
                          Surplus meals, <span className="italic text-[var(--accent-primary)]">shared</span> before closing.
                        </>
                      ) : (
                        t.heroHeadline
                      )}
                    </h1>

                    <p className="hero-enter hero-delay-2 mx-auto mt-4 max-w-xl text-sm text-[var(--text-secondary)] sm:text-base">
                      {t.heroSubheadline}
                    </p>

                    {/* Unified Action & Search Console */}
                    <div className="hero-enter hero-delay-3 mt-8">
                      <div className="mx-auto inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 p-1 shadow-sm">
                        <button
                          type="button"
                          onClick={() => setHeroMode('find')}
                          className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                            heroMode === 'find'
                              ? 'bg-[var(--bg-obsidian)] text-white'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {t.heroPrimaryCta} ({activeFeedCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setHeroMode('share')}
                          className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                            heroMode === 'share'
                              ? 'bg-[var(--bg-obsidian)] text-white'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {t.heroSecondaryCta}
                        </button>
                      </div>

                      <form
                        onSubmit={handleHeroSubmit}
                        className="mx-auto mt-3 flex max-w-2xl flex-col gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 shadow-lg sm:flex-row sm:items-center"
                      >
                        <div className="relative flex-1">
                          <Search
                            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={heroQuery}
                            onChange={(e) => setHeroQuery(e.target.value)}
                            aria-label={
                              heroMode === 'find'
                                ? 'Search Mumbai meals or neighborhoods'
                                : 'Describe surplus batch to share'
                            }
                            placeholder={
                              heroMode === 'find'
                                ? 'Search Kandivali, BKC, Thali, Biryani...'
                                : 'e.g. 40 veg thalis at Hall B till 11 pm...'
                            }
                            className="w-full rounded-xl bg-transparent py-2.5 pl-10 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                          />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="hero-gps-btn"
                            onClick={() => void requestDeviceGps()}
                            disabled={locatingGps}
                            title="Use my GPS location"
                            aria-label="Pin GPS location"
                            className={`cursor-pointer inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                              deviceCoords
                                ? 'border-[var(--accent-green)] bg-[var(--accent-green-tint)] text-[var(--accent-green)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]'
                            }`}
                          >
                            <LocateFixed className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">
                              {locatingGps ? 'Locating' : deviceCoords ? 'Pinned' : 'Near Me'}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-testid="hero-live-voice-btn"
                            onClick={() => setVoiceLaunchSignal((n) => n + 1)}
                            title="Start Gemini Live Voice Concierge"
                            aria-label="Talk to Voice Guide"
                            className="cursor-pointer inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-tint)] px-3 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[#EDE2C9] transition-colors whitespace-nowrap"
                          >
                            <Mic className="h-3.5 w-3.5" />
                            <span>Voice</span>
                          </button>

                          <button
                            type="submit"
                            className="cursor-pointer inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-obsidian)] px-4 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors whitespace-nowrap"
                          >
                            <span>{heroMode === 'find' ? t.navFeed : t.signInJoin}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </form>

                      {/* Subtle Indic Language Quick-Switch */}
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                        {(['en', 'hi', 'mr', 'gu'] as Language[]).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleLanguageChange(code)}
                            className={`cursor-pointer transition-colors ${
                              language === code
                                ? 'font-semibold text-[var(--text-primary)] underline decoration-[var(--accent-primary)] underline-offset-4'
                                : 'hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {LANGUAGE_LABELS[code].native}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 4-Column Tabular KPI Bar (100% Real DB Metrics) */}
                  <div
                    data-testid="hero-live-kpi-bar"
                    className="hero-enter hero-delay-4 mt-10 grid grid-cols-2 gap-6 border-t border-[var(--border-hairline)] pt-7 lg:grid-cols-4"
                  >
                    <div>
                      <div className="text-xs font-medium text-[var(--text-muted)]">{t.portionsAvailableNow}</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)] sm:text-3xl">
                        {loading ? '—' : livePortionsAvailable.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-medium text-[var(--text-muted)]">{t.mealsSaved}</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)] sm:text-3xl">
                        {loading ? '—' : data.impact.mealsSaved.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-medium text-[var(--text-muted)]">{t.weightRescued}</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--accent-primary)] sm:text-3xl">
                        {loading ? '—' : `${data.impact.weightRescuedKg.toLocaleString()} kg`}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-medium text-[var(--text-muted)]">{t.activeVenues}</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)] sm:text-3xl">
                        {loading ? '—' : data.impact.activeVenuesCount}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {feedError && (
                <div className="border-b border-[#E5CFA9] bg-[var(--accent-primary-tint)]">
                  <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-[var(--text-primary)] sm:px-6">
                    <span>{feedError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setLoading(true);
                        fetchBootstrap();
                      }}
                      className="cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                    >
                      Retry
                    </button>
                  </div>
                </div>
              )}

              {/* Photo-Led 3-Meal Preview + Open All Module Button */}
              {loading ? (
                <section className="py-12">
                  <div className="mx-auto max-w-7xl px-4 sm:px-6">
                    <FeedGridSkeleton count={3} />
                  </div>
                </section>
              ) : (
                <ListingFeed
                  t={t}
                  language={language}
                  listings={data.listings}
                  userRole="visitor"
                  userCoords={effectiveCoords ?? undefined}
                  externalDietFilter={assistantFilter.diet}
                  externalChannelFilter={assistantFilter.channel}
                  externalSearchQuery={externalSearchQuery}
                  externalSortBy={externalSortBy}
                  nowMs={nowMs}
                  previewLimit={3}
                  onOpenAll={() => {
                    setVisitorView('all_meals');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onClaimClick={(listing) => setClaimingListing(listing)}
                  onJoinWaitlist={handleJoinWaitlist}
                  onOpenAuth={() => setAuthModalOpen(true)}
                />
              )}

              {/* Mumbai Partner Directory Preview */}
              <section id="partners" className="scroll-mt-20 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-12">
                <div className="mx-auto max-w-7xl px-4 sm:px-6">
                  <Suspense fallback={<DashboardViewSkeleton />}>
                    <KitchenDirectoryView organizations={data.organizations} user={null} />
                  </Suspense>
                </div>
              </section>

              <Suspense fallback={<section className="py-12"><div className="mx-auto max-w-7xl px-4 sm:px-6"><ImpactTableSkeleton /></div></section>}>
                <ImpactSection t={t} impact={data.impact} />
              </Suspense>
            </main>
          )}

          <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-8 pb-20 sm:pb-8">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-[var(--text-muted)] sm:px-6">
              <div>
                Mangaud-FoodHelp · <strong className="text-[var(--text-secondary)]">{t.sloganFoodForEveryone}</strong> · mangaudfoodhelp.ai.studio
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setVisitorView('all_meals');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="cursor-pointer hover:text-[var(--text-primary)]"
                >
                  {t.openAllMeals}
                </button>
                <a
                  href="#partners"
                  onClick={() => setVisitorView('landing')}
                  className="hover:text-[var(--text-primary)]"
                >
                  Kitchens
                </a>
                <a
                  href="#impact"
                  onClick={() => setVisitorView('landing')}
                  className="hover:text-[var(--text-primary)]"
                >
                  {t.navImpact}
                </a>
              </div>
            </div>
          </footer>
        </>
      )}

      {authModalOpen && (
        <Suspense fallback={<ModalSkeleton />}>
          <AuthRoleModal
            open={authModalOpen}
            t={t}
            onClose={() => setAuthModalOpen(false)}
            onLogin={handleLogin}
            onVerifyTotp={handleVerifyTotp}
            onSignUp={handleSignUp}
            onDemoSignIn={handleDemoSignIn}
          />
        </Suspense>
      )}

      {profileModalOpen && (
        <Suspense fallback={<ModalSkeleton />}>
          <ProfileModal
            open={profileModalOpen}
            user={data.user}
            authHeaders={authHeaders}
            onClose={() => setProfileModalOpen(false)}
            onSaveProfile={handleSaveProfile}
            onBootstrapUpdate={(payload) => setData(payload)}
          />
        </Suspense>
      )}

      {claimingListing && (
        <Suspense fallback={<ModalSkeleton />}>
          <ClaimPortionModal
            listing={claimingListing}
            user={data.user}
            t={t}
            onClose={() => setClaimingListing(null)}
            onConfirmClaim={handleConfirmClaim}
          />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <GeminiVoiceAssistant
          t={t}
          language={language}
          user={data.user}
          listings={data.listings}
          userCoords={effectiveCoords}
          launchVoiceSignal={voiceLaunchSignal}
          authHeaders={authHeaders}
          onClaimListing={(listing) => setClaimingListing(listing)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onRequestLocation={requestDeviceGps}
          onLiveUiAction={handleLiveUiAction}
          onApplySuggestedFilter={(filter) => {
            setAssistantFilter(filter);
            if (data.user) setActiveTab('feed');
          }}
          onListingPublished={() => void fetchBootstrap()}
        />
      </Suspense>

      <OfflineIndicator queuedCount={queuedCount} />
      <PWAInstallPopup forceOpen={pwaPopupOpen} onClose={() => setPwaPopupOpen(false)} />
    </div>
  );
}
