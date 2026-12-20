import { useState } from 'react';
import { Award, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Dictionary } from '../i18n/translations';
import type { ImpactMetrics, IncidentLog, OrganizationRecord } from '../types/secondserve';

interface AdminTrustConsoleProps {
  t: Dictionary;
  organizations: OrganizationRecord[];
  incidents: IncidentLog[];
  impact: ImpactMetrics;
  onUpdateOrgStatus: (orgId: string, status: 'verified' | 'pending' | 'suspended') => Promise<void>;
  onResolveIncident: (incidentId: string) => Promise<void>;
  viewSection?: 'all' | 'approvals' | 'incidents';
}

export function AdminTrustConsole({
  t,
  organizations,
  incidents,
  impact,
  onUpdateOrgStatus,
  onResolveIncident,
  viewSection = 'all',
}: AdminTrustConsoleProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [certOrgName, setCertOrgName] = useState(organizations[0]?.name || 'BKC Grand Pavilion Hotel');
  const [certCopied, setCertCopied] = useState(false);

  const handleOrgStatus = async (orgId: string, status: 'verified' | 'pending' | 'suspended') => {
    setBusyId(orgId);
    try {
      await onUpdateOrgStatus(orgId, status);
    } finally {
      setBusyId(null);
    }
  };

  const issueCertificateText = () => {
    const text = `MANGAUD-FOODHELP — FREE CIVIC IMPACT CERTIFICATE\nIssued to: ${certOrgName}\nMumbai Network Total Rescued: ${impact.mealsSaved.toLocaleString()} meals (${impact.weightRescuedKg.toLocaleString()} kg)\nEstimated CO2 Prevented: ${impact.co2PreventedKg.toLocaleString()} kg\nIssued: ${new Date().toISOString().slice(0, 10)}`;
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCertCopied(true);
    setTimeout(() => setCertCopied(false), 3000);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <h3 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t.adminConsoleTitle}
        </h3>
      </div>

      {/* Organization KYC & Governance Table */}
      {(viewSection === 'all' || viewSection === 'approvals') && (
      <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-semibold text-[var(--text-secondary)]">
            <tr>
              <th className="px-4 py-3">Organization</th>
              <th className="px-4 py-3">Corridor &amp; Role</th>
              <th className="px-4 py-3">Darpan / FSSAI ID</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Trust Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {organizations.map((org) => (
              <tr key={org.id} className="hover:bg-[var(--bg-canvas)]">
                <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{org.name}</td>
                <td className="px-4 py-3 text-[var(--text-muted)]">
                  {org.corridorZone} · {org.type.replace('_', ' ')}
                </td>
                <td className="px-4 py-3 font-mono-tabular text-[var(--text-secondary)]">
                  {org.darpanId || org.hygieneCertId || 'N/A'}
                </td>
                    <td className="px-4 py-3">
                  <span
                    className={`font-semibold uppercase ${
                      org.verificationStatus === 'verified'
                        ? 'text-[var(--accent-green)]'
                        : org.verificationStatus === 'suspended'
                        ? 'text-[var(--accent-crimson)]'
                        : 'text-[var(--accent-amber)]'
                    }`}
                  >
                    {org.verificationStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {org.verificationStatus !== 'verified' && (
                      <button
                        type="button"
                        disabled={busyId === org.id}
                        onClick={() => handleOrgStatus(org.id, 'verified')}
                        className="cursor-pointer inline-flex items-center gap-1 rounded bg-[var(--bg-obsidian)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Approve Partner
                      </button>
                    )}
                    {org.verificationStatus !== 'suspended' && (
                      <button
                        type="button"
                        disabled={busyId === org.id}
                        onClick={() => handleOrgStatus(org.id, 'suspended')}
                        className="cursor-pointer inline-flex items-center gap-1 rounded border border-[#E5B8B8] bg-[var(--accent-crimson-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-crimson)] hover:opacity-90"
                      >
                        <ShieldAlert className="h-3 w-3" />
                        Suspend
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {(viewSection === 'all' || viewSection === 'incidents') && (
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Incident & Safety Dispute Log */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
            Network Safety &amp; No-Show Incident Log ({incidents.length})
          </h4>
          <div className="mt-3 space-y-2.5">
            {incidents.map((inc) => (
              <div
                key={inc.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    {inc.actorName} → {inc.targetName}
                  </div>
                  <p className="mt-0.5 text-[var(--text-muted)]">{inc.summary}</p>
                </div>
                {inc.resolved ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[var(--accent-primary)] font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Resolved
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onResolveIncident(inc.id)}
                    className="cursor-pointer shrink-0 rounded border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Free Civic Impact Certificate Issuer */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[var(--accent-primary)]" />
            <h4 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Civic Impact Certificate
            </h4>
          </div>
          <select
            aria-label="Select organization for certificate"
            value={certOrgName}
            onChange={(e) => setCertOrgName(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            {organizations.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name} ({o.corridorZone})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={issueCertificateText}
            className="cursor-pointer rounded-lg bg-[var(--bg-obsidian)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)]"
          >
            {certCopied ? 'Certificate Copied' : 'Copy Free Certificate'}
          </button>
        </div>
      </div>
      )}
    </div>
  );
}
