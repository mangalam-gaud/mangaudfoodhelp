import { LogOut, User } from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import type { Language, UserProfile } from '../types/secondserve';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAControls';
import { LanguageSelect } from './layout/LanguageSelect';

interface HeaderNavProps {
  t: Dictionary;
  user: UserProfile | null;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onOpenPwaPopup?: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function HeaderNav({
  t,
  user,
  language,
  onLanguageChange,
  onOpenAuth,
  onOpenProfile,
  onSignOut,
  onOpenPwaPopup,
}: HeaderNavProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-md transition-colors">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <a
          href="#top"
          className="flex items-center gap-2 sm:gap-3 shrink-0 group focus:outline-none min-w-0"
        >
          <BrandLogo size={36} className="transition-transform duration-300 group-hover:scale-[1.03]" />
          <div className="leading-none min-w-0">
            <div className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              Mangaud<span className="italic font-semibold text-[var(--accent-primary)]">-FoodHelp</span>
            </div>
            <div className="mt-0.5 text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.18em] text-[var(--text-muted)] whitespace-nowrap">
              Mumbai Surplus Rescue
            </div>
          </div>
        </a>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-8 text-sm font-medium text-[var(--text-secondary)]"
        >
          <a
            href="#live-feed"
            className="hover:text-[var(--accent-primary)] transition-colors whitespace-nowrap shrink-0"
          >
            {t.navFeed}
          </a>
          <a
            href="#partners"
            className="hover:text-[var(--accent-primary)] transition-colors whitespace-nowrap shrink-0"
          >
            Kitchens
          </a>
          <a
            href="#impact"
            className="hover:text-[var(--accent-primary)] transition-colors whitespace-nowrap shrink-0"
          >
            {t.navImpact}
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton onOpenPopup={onOpenPwaPopup} />
          <LanguageSelect value={language} onChange={onLanguageChange} />

          {user ? (
            <>
              <button
                type="button"
                data-testid="header-profile-btn"
                onClick={onOpenProfile}
                aria-label="Open profile settings"
                className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors whitespace-nowrap min-h-[40px]"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="h-6 w-6 rounded-full object-cover border border-[var(--accent-primary)]/40"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--bg-obsidian)] text-[10px] font-bold text-[var(--accent-gold-bright)]">
                    {getInitials(user.name) || <User className="h-3.5 w-3.5" />}
                  </span>
                )}
                <span className="max-w-[90px] truncate hidden sm:inline">{user.name.split(' ')[0]}</span>
              </button>
              <button
                type="button"
                data-testid="header-signout-btn"
                onClick={onSignOut}
                aria-label={t.signOut}
                title={t.signOut}
                className="cursor-pointer inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[40px] min-w-[40px]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid="header-signin-btn"
              onClick={onOpenAuth}
              className="cursor-pointer inline-flex items-center justify-center rounded-lg bg-[var(--bg-obsidian)] px-3 py-2 sm:px-4 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {t.signInJoin}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
