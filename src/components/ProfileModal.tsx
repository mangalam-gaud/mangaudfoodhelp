import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  LocateFixed,
  ShieldCheck,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import type { AppBootstrapPayload, UserProfile } from '../types/secondserve';

interface ProfileModalProps {
  open: boolean;
  user: UserProfile | null;
  authHeaders: () => HeadersInit;
  onClose: () => void;
  onSaveProfile: (payload: {
    name: string;
    phone?: string;
    dob?: string;
    neighborhood?: string;
    geoLat?: number;
    geoLng?: number;
    avatarUrl?: string | null;
  }) => Promise<void>;
  onBootstrapUpdate: (payload: AppBootstrapPayload) => void;
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to process image.');

  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}

export function ProfileModal({
  open,
  user,
  authHeaders,
  onClose,
  onSaveProfile,
  onBootstrapUpdate,
}: ProfileModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [neighborhood, setNeighborhood] = useState('Kandivali West');
  const [geoLat, setGeoLat] = useState<number | undefined>(undefined);
  const [geoLng, setGeoLng] = useState<number | undefined>(undefined);
  const [avatarUrl, setAvatarUrl] = useState<string | null | undefined>(undefined);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // TOTP 2FA state
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaError, setTwoFaError] = useState<string | null>(null);
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpauthUrl: string;
    qrDataUrl: string;
  } | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackups, setCopiedBackups] = useState(false);
  const [disablePanelOpen, setDisablePanelOpen] = useState(false);
  const [disableCredential, setDisableCredential] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && user) {
      setName(user.name);
      setPhone(user.phone || '');
      setDob(user.dob || '');
      setNeighborhood(user.neighborhood || 'Kandivali West');
      setGeoLat(user.geoLat);
      setGeoLng(user.geoLng);
      setAvatarUrl(user.avatarUrl);
      setFeedback(null);
      setError(null);
      setTwoFaError(null);
      setSetupData(null);
      setSetupCode('');
      setBackupCodes(null);
      setDisablePanelOpen(false);
      setDisableCredential('');
    }
  }, [open, user]);

  if (!open || !user) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setError('Upload a PNG, JPG, or WebP photo.');
      return;
    }
    try {
      setError(null);
      const compressed = await compressImageToDataUrl(file);
      setAvatarUrl(compressed);
    } catch {
      setError('Could not process selected photo.');
    }
  };

  const handleRefreshGps = () => {
    if (!navigator.geolocation) {
      setError('GPS location is not available in this browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLat(Number(pos.coords.latitude.toFixed(5)));
        setGeoLng(Number(pos.coords.longitude.toFixed(5)));
        setFeedback('Coordinates updated from device location.');
        setLocating(false);
      },
      () => {
        setError('Unable to access location. Please allow location permission.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      await onSaveProfile({
        name: name.trim(),
        phone: phone.trim() || undefined,
        dob: dob || undefined,
        neighborhood,
        geoLat,
        geoLng,
        avatarUrl,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartTwoFaSetup = async () => {
    setTwoFaBusy(true);
    setTwoFaError(null);
    setBackupCodes(null);
    try {
      const res = await fetch('/api/auth/2fa/setup', {
        method: 'POST',
        headers: authHeaders(),
      });
      const body = (await res.json()) as {
        secret?: string;
        otpauthUrl?: string;
        qrDataUrl?: string;
        error?: string;
      };
      if (!res.ok || !body.secret || !body.otpauthUrl || !body.qrDataUrl) {
        throw new Error(body.error || 'Could not start 2FA setup.');
      }
      setSetupData({
        secret: body.secret,
        otpauthUrl: body.otpauthUrl,
        qrDataUrl: body.qrDataUrl,
      });
      setSetupCode('');
    } catch (err) {
      setTwoFaError(err instanceof Error ? err.message : 'Unable to start 2FA setup.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleVerifyEnableTwoFa = async () => {
    if (setupCode.trim().length < 6) {
      setTwoFaError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setTwoFaBusy(true);
    setTwoFaError(null);
    try {
      const res = await fetch('/api/auth/2fa/verify-enable', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ code: setupCode.trim() }),
      });
      const body = (await res.json()) as {
        backupCodes?: string[];
        bootstrap?: AppBootstrapPayload;
        error?: string;
      };
      if (!res.ok || !body.backupCodes || !body.bootstrap) {
        throw new Error(body.error || 'Verification failed.');
      }
      setSetupData(null);
      setSetupCode('');
      setBackupCodes(body.backupCodes);
      onBootstrapUpdate(body.bootstrap);
    } catch (err) {
      setTwoFaError(err instanceof Error ? err.message : 'Unable to enable 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisableTwoFa = async () => {
    const val = disableCredential.trim();
    if (!val) {
      setTwoFaError('Enter your 6-digit authenticator code, backup code, or account password.');
      return;
    }
    setTwoFaBusy(true);
    setTwoFaError(null);
    const looksLikeCode = /^\d{6}$/.test(val.replace(/\s+/g, '')) || /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(val);
    try {
      const res = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(looksLikeCode ? { code: val } : { password: val }),
      });
      const body = (await res.json()) as {
        bootstrap?: AppBootstrapPayload;
        error?: string;
      };
      if (!res.ok || !body.bootstrap) {
        throw new Error(body.error || 'Could not disable 2FA.');
      }
      setDisablePanelOpen(false);
      setDisableCredential('');
      setBackupCodes(null);
      onBootstrapUpdate(body.bootstrap);
      setFeedback('Two-factor authentication turned off.');
    } catch (err) {
      setTwoFaError(err instanceof Error ? err.message : 'Could not disable 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const copyText = async (text: string, type: 'secret' | 'backup') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'secret') {
        setCopiedSecret(true);
        window.setTimeout(() => setCopiedSecret(false), 2000);
      } else {
        setCopiedBackups(true);
        window.setTimeout(() => setCopiedBackups(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const downloadBackupCodes = (codes: string[]) => {
    const content = [
      'Mangaud-FoodHelp — 2FA Backup Recovery Codes',
      `Account: ${user.email}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Each code can be used once if you lose access to your authenticator app:',
      '',
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mangaud-foodhelp-2fa-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 id="profile-modal-title" className="font-display text-2xl font-bold text-[var(--text-primary)]">
              Your Profile
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {user.email} · {user.role.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="cursor-pointer rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Avatar Editor */}
          <div className="flex items-center gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={name}
                className="h-16 w-16 rounded-full object-cover border-2 border-[var(--accent-primary)]"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--bg-obsidian)] font-display text-xl font-bold text-[var(--accent-gold-bright)]">
                {initials || 'MF'}
              </div>
            )}
            <div className="flex-1 space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="profile-upload-photo-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Camera className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Change Photo
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl(null)}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">JPG, PNG, or WebP square avatar.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="profile-name" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Contact Number
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98200 12345"
                className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label htmlFor="profile-dob" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Date of Birth
              </label>
              <input
                id="profile-dob"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
              <div>
                <label htmlFor="profile-neighborhood" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Mumbai Area
                </label>
                <select
                  id="profile-neighborhood"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="Kandivali West">Kandivali West</option>
                  <option value="Kandivali East">Kandivali East</option>
                  <option value="Borivali West">Borivali West</option>
                  <option value="Malad West">Malad West</option>
                  <option value="Goregaon East">Goregaon East</option>
                  <option value="Andheri East">Andheri East</option>
                  <option value="Bandra Kurla Complex">Bandra Kurla Complex (BKC)</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleRefreshGps}
                disabled={locating}
                className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-primary-tint)] px-3 py-2 text-xs font-semibold text-[var(--accent-primary)] min-h-[40px]"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {locating ? 'Locating...' : 'Update GPS'}
              </button>
            </div>
            {geoLat && geoLng && (
              <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                Pinned coordinates: {geoLat.toFixed(4)}° N, {geoLng.toFixed(4)}° E
              </div>
            )}
          </div>

          {user.undertakingAcceptedAt && (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--accent-green-tint)] px-3 py-2 text-xs text-[var(--accent-green)]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Civic Food-Safety Undertaking active</span>
            </div>
          )}

          {feedback && (
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-primary)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            data-testid="profile-save-btn"
            className="cursor-pointer w-full rounded-lg bg-[var(--bg-obsidian)] px-5 py-3 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors min-h-[44px]"
          >
            {saving ? 'Saving Changes...' : 'Save Profile'}
          </button>
        </form>

        {/* Two-Factor Authentication (TOTP — Google Authenticator, Authy, 1Password) */}
        <section
          data-testid="profile-2fa-section"
          className="mt-6 border-t border-[var(--border-hairline)] pt-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                <KeyRound className="h-4 w-4 text-[var(--accent-primary)]" />
                Two-Factor Authentication (2FA)
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Connect Google Authenticator, Authy, Microsoft Authenticator, or 1Password.
              </p>
            </div>
            <span
              className={`shrink-0 text-[11px] font-semibold ${
                user.totpEnabled ? 'text-[var(--accent-green)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {user.totpEnabled ? 'Enabled' : 'Off'}
            </span>
          </div>

          {twoFaError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {twoFaError}
            </div>
          )}

          {backupCodes && (
            <div className="rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-tint)] p-4 space-y-3">
              <div>
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  Save Your Backup Recovery Codes
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Each code works once if you lose access to your authenticator app. Store them somewhere safe.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
                {backupCodes.map((code) => (
                  <div
                    key={code}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-center"
                  >
                    {code}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(backupCodes.join('\n'), 'backup')}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  {copiedBackups ? <Check className="h-3.5 w-3.5 text-[var(--accent-green)]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedBackups ? 'Copied' : 'Copy Codes'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadBackupCodes(backupCodes)}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-gold-bright)]" />
                  Download .txt
                </button>
              </div>
            </div>
          )}

          {setupData ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <img
                  src={setupData.qrDataUrl}
                  alt="Scan QR code with your authenticator app"
                  className="h-36 w-36 shrink-0 rounded-xl border border-[var(--border-hairline)] bg-white p-1.5"
                />
                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <p className="font-semibold text-[var(--text-primary)]">
                    1. Scan this QR code in Google Authenticator or Authy
                  </p>
                  <p className="text-[var(--text-muted)]">
                    Or enter this setup key manually:
                  </p>
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 truncate rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--text-primary)]">
                      {setupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(setupData.secret, 'secret')}
                      aria-label="Copy setup key"
                      className="cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {copiedSecret ? <Check className="h-3.5 w-3.5 text-[var(--accent-green)]" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <a
                    href={setupData.otpauthUrl}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Open in Authenticator App
                  </a>
                </div>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
                <label htmlFor="totp-verify-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  2. Enter the 6-digit code shown in your app
                </label>
                <div className="flex gap-2">
                  <input
                    id="totp-verify-input"
                    data-testid="profile-2fa-verify-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={setupCode}
                    onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-center font-mono-tabular text-sm font-bold tracking-[0.22em] text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    data-testid="profile-2fa-activate-btn"
                    disabled={twoFaBusy}
                    onClick={handleVerifyEnableTwoFa}
                    className="cursor-pointer rounded-lg bg-[var(--bg-obsidian)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] whitespace-nowrap"
                  >
                    {twoFaBusy ? 'Checking...' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupData(null);
                      setSetupCode('');
                      setTwoFaError(null);
                    }}
                    className="cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          ) : user.totpEnabled ? (
            <div className="space-y-2.5">
              {!disablePanelOpen ? (
                <button
                  type="button"
                  data-testid="profile-2fa-disable-toggle"
                  onClick={() => {
                    setDisablePanelOpen(true);
                    setTwoFaError(null);
                  }}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-red-300 hover:text-red-700 transition-colors"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  Disable 2FA
                </button>
              ) : (
                <div className="rounded-xl border border-red-200 bg-red-50/50 p-3.5 space-y-2.5">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Enter your current <strong>authenticator code</strong>, a <strong>backup code</strong>, or your <strong>account password</strong> to turn off 2FA:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={disableCredential}
                      onChange={(e) => setDisableCredential(e.target.value)}
                      placeholder="Code or password"
                      className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      disabled={twoFaBusy}
                      onClick={handleDisableTwoFa}
                      className="cursor-pointer rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                    >
                      {twoFaBusy ? 'Turning off...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDisablePanelOpen(false);
                        setDisableCredential('');
                        setTwoFaError(null);
                      }}
                      className="cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-testid="profile-2fa-setup-btn"
              disabled={twoFaBusy}
              onClick={handleStartTwoFaSetup}
              className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-primary-tint)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[#EDE3CE] transition-colors"
            >
              <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
              {twoFaBusy ? 'Generating QR Code...' : 'Set Up Authenticator App'}
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
