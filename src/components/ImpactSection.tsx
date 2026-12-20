import { Download } from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import type { ImpactMetrics } from '../types/secondserve';
import { buildImpactCsv } from '../utils/workspaceHelpers';

interface ImpactSectionProps {
  t: Dictionary;
  impact: ImpactMetrics;
  embedded?: boolean;
}

const PARTNER_THUMBS: Record<string, string> = {
  'org-bkc': '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
  'org-imperial': '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
  'org-kes': '/src/assets/images/dish_veg_thali_1797407680646.jpg',
  'org-thakur': '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
  'org-malad-rasoi': '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
  'org-borivali': '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
};

export function ImpactSection({ t, impact, embedded = false }: ImpactSectionProps) {
  const handleDownloadCsv = () => {
    const csv = buildImpactCsv(impact);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mangaud-foodhelp-mumbai-impact-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inner = (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-primary)]">
            {t.freeForeverBadge}
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl headline-balance">
            {t.impactTitle}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{t.impactSubtitle}</p>
        </div>

        <button
          type="button"
          data-testid="export-impact-csv-btn"
          onClick={handleDownloadCsv}
          className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[40px]"
        >
          <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          Export CSV
        </button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="reveal-on-scroll editorial-card rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">{t.mealsSaved}</div>
          <div className="mt-1.5 font-mono-tabular text-3xl font-semibold text-[var(--text-primary)]">
            {impact.mealsSaved.toLocaleString()}
          </div>
        </div>
        <div className="reveal-on-scroll editorial-card rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">{t.weightRescued}</div>
          <div className="mt-1.5 font-mono-tabular text-3xl font-semibold text-[var(--text-primary)]">
            {impact.weightRescuedKg.toLocaleString()} kg
          </div>
        </div>
        <div className="reveal-on-scroll editorial-card rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">{t.co2Prevented}</div>
          <div className="mt-1.5 font-mono-tabular text-3xl font-semibold text-[var(--accent-primary)]">
            {impact.co2PreventedKg.toLocaleString()} kg
          </div>
        </div>
        <div className="reveal-on-scroll editorial-card rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">{t.activeVenues}</div>
          <div className="mt-1.5 font-mono-tabular text-3xl font-semibold text-[var(--text-primary)]">
            {impact.activeVenuesCount}
          </div>
        </div>
      </div>

      {/* Visual Partner Leaderboard */}
      <div className="mt-6 overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
            <tr>
              <th className="px-4 py-3">{t.partnerCol}</th>
              <th className="px-4 py-3">{t.corridorCol}</th>
              <th className="px-4 py-3 text-right">{t.mealsCol}</th>
              <th className="px-4 py-3 text-right">{t.weightCol}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {impact.topDonors.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                  Live kitchen rescue totals appear here once verified partner kitchens publish and hand off batches.
                </td>
              </tr>
            ) : (
              impact.topDonors.map((donor) => (
                <tr key={donor.donorId} className="hover:bg-[var(--bg-canvas)] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={PARTNER_THUMBS[donor.donorId] || '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg'}
                        alt={donor.name}
                        referrerPolicy="no-referrer"
                        className="h-9 w-12 shrink-0 rounded-md object-cover"
                      />
                      <span className="font-semibold text-[var(--text-primary)]">{donor.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)]">{donor.neighborhood}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {donor.mealsRescued.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-[var(--text-secondary)]">
                    {donor.weightKg.toLocaleString()} kg
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );

  if (embedded) return <div>{inner}</div>;

  return (
    <section id="impact" className="scroll-mt-20 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">{inner}</div>
    </section>
  );
}
