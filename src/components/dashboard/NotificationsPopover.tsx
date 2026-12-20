import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Info } from 'lucide-react';
import type { WorkspaceNotification } from '../../utils/workspaceHelpers';

interface NotificationsPopoverProps {
  notifications: WorkspaceNotification[];
  onNavigateView: (viewId: string) => void;
}

export function NotificationsPopover({
  notifications,
  onNavigateView,
}: NotificationsPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const urgentCount = notifications.length;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        data-testid="notifications-bell-btn"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${urgentCount})`}
        aria-expanded={open}
        className="cursor-pointer relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] transition-colors"
      >
        <Bell className="h-4 w-4" />
        {urgentCount > 0 && (
          <span className="font-mono-tabular absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-crimson)] px-1 text-[10px] font-bold text-white">
            {urgentCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Workspace alerts"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Activity &amp; Alerts
            </span>
            <span className="font-mono-tabular text-[11px] font-semibold text-[var(--text-muted)]">
              {urgentCount} active
            </span>
          </div>

          {notifications.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-7 text-center">
              <CheckCircle2 className="h-6 w-6 text-[var(--accent-green)]" />
              <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                All caught up
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                No urgent pickup windows or review items right now.
              </p>
            </div>
          ) : (
            <div className="max-h-72 divide-y divide-[var(--border-hairline)] overflow-y-auto">
              {notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.targetView) onNavigateView(item.targetView);
                    setOpen(false);
                  }}
                  className="cursor-pointer flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-[var(--bg-canvas)] transition-colors"
                >
                  {item.severity === 'critical' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-crimson)]" />
                  ) : item.severity === 'warning' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-amber)]" />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
                      {item.detail}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
