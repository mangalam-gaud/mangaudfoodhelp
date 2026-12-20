import { useState, type ReactNode } from 'react';
import {
  Award,
  BarChart3,
  Building2,
  ClipboardCheck,
  LogOut,
  Menu,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  User,
  Utensils,
  X,
} from 'lucide-react';
import type { Dictionary } from '../../i18n/translations';
import type { Language, UserProfile, UserRole } from '../../types/secondserve';
import type { WorkspaceNotification } from '../../utils/workspaceHelpers';
import { BrandLogo } from '../BrandLogo';
import { PWAInstallButton } from '../PWAControls';
import { NotificationsPopover } from '../dashboard/NotificationsPopover';
import { LanguageSelect } from './LanguageSelect';

export type DashboardTabId =
  | 'feed'
  | 'passes'
  | 'kitchens'
  | 'impact'
  | 'donor_overview'
  | 'donor_handoffs'
  | 'approvals'
  | 'incidents';

export interface SidebarNavItem {
  id: DashboardTabId;
  label: string;
  group: string;
  badgeCount?: number;
  icon: typeof Utensils;
}

export function getRoleSidebarItems(
  role: UserRole,
  t: Dictionary,
  counts: {
    activeFeed: number;
    openPasses: number;
    incomingPickups: number;
    pendingOrgs: number;
    openIncidents: number;
  }
): SidebarNavItem[] {
  if (role === 'donor') {
    return [
      {
        id: 'donor_overview',
        label: 'Post Surplus & Batches',
        group: 'Kitchen Operations',
        icon: Utensils,
      },
      {
        id: 'donor_handoffs',
        label: 'Verify Handoffs',
        group: 'Kitchen Operations',
        badgeCount: counts.incomingPickups,
        icon: QrCode,
      },
      {
        id: 'feed',
        label: 'Mumbai Live Feed',
        group: 'Network & Insights',
        badgeCount: counts.activeFeed,
        icon: ClipboardCheck,
      },
      {
        id: 'kitchens',
        label: 'Partner Directory',
        group: 'Network & Insights',
        icon: Building2,
      },
      {
        id: 'impact',
        label: 'Impact & Reports',
        group: 'Network & Insights',
        icon: BarChart3,
      },
    ];
  }

  if (role === 'admin') {
    return [
      {
        id: 'approvals',
        label: 'Partner Approvals',
        group: 'Trust Governance',
        badgeCount: counts.pendingOrgs,
        icon: ShieldCheck,
      },
      {
        id: 'incidents',
        label: 'Safety & Incidents',
        group: 'Trust Governance',
        badgeCount: counts.openIncidents,
        icon: ShieldAlert,
      },
      {
        id: 'feed',
        label: 'Mumbai Live Feed',
        group: 'City Operations',
        badgeCount: counts.activeFeed,
        icon: Utensils,
      },
      {
        id: 'kitchens',
        label: 'Mumbai Kitchens',
        group: 'City Operations',
        icon: Building2,
      },
      {
        id: 'impact',
        label: 'Impact & Certificates',
        group: 'City Operations',
        icon: Award,
      },
    ];
  }

  // Individual Claimer or Verified NGO
  const isNgo = role === 'ngo';
  return [
    {
      id: 'feed',
      label: isNgo ? 'All & Bulk Meals' : t.liveFeedTitle,
      group: isNgo ? 'Relief Operations' : 'Meal Discovery',
      badgeCount: counts.activeFeed,
      icon: Utensils,
    },
    {
      id: 'passes',
      label: isNgo ? 'Active Dispatches' : t.myPassesTitle,
      group: isNgo ? 'Relief Operations' : 'Meal Discovery',
      badgeCount: counts.openPasses,
      icon: QrCode,
    },
    {
      id: 'kitchens',
      label: 'Mumbai Kitchens',
      group: 'Community Network',
      icon: Building2,
    },
    {
      id: 'impact',
      label: t.impactTitle,
      group: 'Community Network',
      icon: BarChart3,
    },
  ];
}

interface DashboardShellProps {
  t: Dictionary;
  user: UserProfile;
  language: Language;
  activeTab: DashboardTabId;
  navItems: SidebarNavItem[];
  notifications: WorkspaceNotification[];
  onSelectTab: (tab: DashboardTabId) => void;
  onLanguageChange: (lang: Language) => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onOpenPwaPopup?: () => void;
  children: ReactNode;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function DashboardShell({
  t,
  user,
  language,
  activeTab,
  navItems,
  notifications,
  onSelectTab,
  onLanguageChange,
  onOpenProfile,
  onSignOut,
  onOpenPwaPopup,
  children,
}: DashboardShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const activeItem = navItems.find((i) => i.id === activeTab) || navItems[0];
  const groups = Array.from(new Set(navItems.map((i) => i.group)));

  const handleNotificationTarget = (target: string) => {
    if (target === 'passes') onSelectTab('passes');
    else if (target === 'handoffs') onSelectTab('donor_handoffs');
    else if (target === 'approvals') onSelectTab('approvals');
    else if (target === 'incidents') onSelectTab('incidents');
  };

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-surface)]">
      <div>
        {/* Brand Lockup */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={34} />
            <div className="min-w-0 leading-none">
              <div className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] truncate">
                Mangaud<span className="italic font-semibold text-[var(--accent-primary)]">-FoodHelp</span>
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)] truncate">
                {t.roleNames[user.role]}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation drawer"
            className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav aria-label="Dashboard navigation" className="space-y-5 px-3 py-5">
          {groups.map((group) => (
            <div key={group}>
              <div className="px-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                {group}
              </div>
              <ul className="mt-2 space-y-1">
                {navItems
                  .filter((item) => item.group === group)
                  .map((item) => {
                    const Icon = item.icon;
                    const active = item.id === activeTab;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          data-testid={isMobile ? `mobile-sidebar-nav-${item.id}` : `sidebar-nav-${item.id}`}
                          onClick={() => {
                            onSelectTab(item.id);
                            setMobileNavOpen(false);
                          }}
                          aria-current={active ? 'page' : undefined}
                          className={`cursor-pointer flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 text-left text-xs font-semibold transition-colors min-h-[40px] ${
                            active
                              ? 'bg-[var(--bg-obsidian)] text-white'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                active ? 'text-[var(--accent-gold-bright)]' : 'text-[var(--text-muted)]'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.badgeCount !== undefined && item.badgeCount > 0 && (
                            <span
                              className={`font-mono-tabular shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold ${
                                active
                                  ? 'bg-white/15 text-[var(--accent-gold-bright)]'
                                  : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                              }`}
                            >
                              {item.badgeCount}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      {/* Sidebar User Footer */}
      <div className="border-t border-[var(--border-hairline)] p-3 space-y-2">
        <button
          type="button"
          data-testid={isMobile ? 'mobile-sidebar-profile-btn' : 'sidebar-profile-btn'}
          onClick={() => {
            onOpenProfile();
            setMobileNavOpen(false);
          }}
          className="cursor-pointer flex w-full items-center gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-left hover:border-[var(--accent-primary)] transition-colors"
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              className="h-9 w-9 shrink-0 rounded-full object-cover border border-[var(--accent-primary)]/40"
            />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-obsidian)] text-xs font-bold text-[var(--accent-gold-bright)]">
              {getInitials(user.name) || <User className="h-4 w-4" />}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold text-[var(--text-primary)]">
              {user.name}
            </div>
            <div className="truncate text-[11px] text-[var(--text-muted)]">
              {user.orgName || user.neighborhood || user.email}
            </div>
          </div>
        </button>

        <button
          type="button"
          data-testid={isMobile ? 'mobile-sidebar-signout-btn' : 'sidebar-signout-btn'}
          onClick={onSignOut}
          className="cursor-pointer flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors min-h-[40px]"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t.signOut}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Persistent Sidebar (240px) */}
      <aside
        data-testid="role-sidebar"
        className="hidden lg:block w-60 shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] sticky top-0 h-screen overflow-y-auto"
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45"
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            data-testid="mobile-sidebar-drawer"
            className="relative z-10 w-64 max-w-[82vw] border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl"
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Crisp Dashboard Top Header (3-Zone Contract) */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                data-testid="mobile-sidebar-toggle"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open workspace menu"
                className="cursor-pointer inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[var(--text-muted)] truncate">
                  {activeItem?.group} / {t.roleNames[user.role]}
                </div>
                <h1 className="font-display text-xl font-bold leading-tight text-[var(--text-primary)] truncate sm:text-2xl">
                  {activeItem?.label}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton onOpenPopup={onOpenPwaPopup} />
              <LanguageSelect value={language} onChange={onLanguageChange} compact />
              <NotificationsPopover
                notifications={notifications}
                onNavigateView={handleNotificationTarget}
              />
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
