import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, WifiOff, X } from 'lucide-react';
import {
  markInstallPopupDismissed,
  useOnlineStatus,
  usePWAInstall,
  wasInstallPopupRecentlyDismissed,
} from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';

export function PWAInstallButton({ onOpenPopup }: { onOpenPopup?: () => void }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && onOpenPopup) onOpenPopup();
      return;
    }
    if (onOpenPopup) onOpenPopup();
  };

  if (!isInstallable && !isIOS && !onOpenPopup) return null;

  return (
    <button
      type="button"
      data-testid={isIOS && !isInstallable ? 'pwa-install-ios-btn' : 'pwa-install-btn'}
      onClick={handleClick}
      className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-tint)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[#EDE3CE] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
    >
      <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
      <span className="hidden sm:inline">Install App</span>
      <span className="sm:hidden">App</span>
    </button>
  );
}

interface PWAInstallPopupProps {
  forceOpen?: boolean;
  onClose?: () => void;
}

/**
 * Minimal compact PWA install toast. Waits 10 seconds before appearing automatically,
 * remembers dismissal for 7 days, and hides once installed.
 */
export function PWAInstallPopup({ forceOpen = false, onClose }: PWAInstallPopupProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [autoOpen, setAutoOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installedNotice, setInstalledNotice] = useState(false);

  useEffect(() => {
    if (isInstalled || wasInstallPopupRecentlyDismissed()) return;
    const timer = window.setTimeout(() => {
      setAutoOpen(true);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [isInstalled]);

  const open = !isInstalled && (forceOpen || autoOpen);
  if (!open) return null;

  const handleDismiss = () => {
    setAutoOpen(false);
    markInstallPopupDismissed();
    onClose?.();
  };

  const handleInstall = async () => {
    if (!isInstallable) return;
    setInstalling(true);
    try {
      const accepted = await install();
      if (accepted) {
        setInstalledNotice(true);
        window.setTimeout(() => {
          setAutoOpen(false);
          onClose?.();
        }, 1200);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed right-3 bottom-20 left-3 z-50 mx-auto max-w-[320px] sm:left-auto sm:right-5 sm:bottom-20 modal-panel-enter"
      role="dialog"
      aria-modal="false"
      aria-labelledby="pwa-install-popup-title"
      data-testid="pwa-install-popup"
    >
      <div className="flex items-center gap-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--bg-surface)]/98 px-3.5 py-2.5 shadow-[0_14px_32px_-14px_rgba(22,20,18,0.3)] backdrop-blur-md">
        <BrandLogo size={34} />

        <div className="min-w-0 flex-1">
          <h3
            id="pwa-install-popup-title"
            className="text-xs font-semibold leading-tight text-[var(--text-primary)] truncate"
          >
            Install Mangaud-FoodHelp
          </h3>

          {installedNotice ? (
            <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-[var(--accent-green)]">
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span>Added to your device</span>
            </p>
          ) : isInstallable ? (
            <p className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)] truncate">
              Quick access &amp; offline QR passes
            </p>
          ) : isIOS ? (
            <p className="mt-0.5 flex items-center gap-1 text-[11px] leading-tight text-[var(--text-muted)]">
              <Share className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
              <span>Tap Share, then Add to Home Screen</span>
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)]">
              Use browser menu (⋮) &rarr; Install app
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!installedNotice && isInstallable && (
            <button
              type="button"
              data-testid="pwa-popup-install-now"
              onClick={handleInstall}
              disabled={installing}
              className="cursor-pointer rounded-lg bg-[var(--bg-obsidian)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors whitespace-nowrap"
            >
              {installing ? '...' : 'Install'}
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install prompt"
            className="cursor-pointer flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function OfflineIndicator({ queuedCount }: { queuedCount: number }) {
  const isOnline = useOnlineStatus();

  if (isOnline && queuedCount === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-[var(--accent-primary)] bg-[var(--bg-obsidian)] px-3 py-2 text-xs font-medium text-white shadow-md">
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold-bright)]" />
      <span>
        {!isOnline
          ? 'Reconnecting · Saved passes ready'
          : `Updating ${queuedCount} entry...`}
      </span>
    </div>
  );
}
