import { Globe } from 'lucide-react';
import { LANGUAGE_LABELS } from '../../i18n/translations';
import type { Language } from '../../types/secondserve';

interface LanguageSelectProps {
  value: Language;
  onChange: (lang: Language) => void;
  compact?: boolean;
}

export function LanguageSelect({ value, onChange, compact }: LanguageSelectProps) {
  return (
    <div className="relative inline-flex items-center shrink-0">
      <Globe
        className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
        aria-hidden="true"
      />
      <select
        aria-label="Select display language"
        data-testid="language-select"
        value={value}
        onChange={(e) => onChange(e.target.value as Language)}
        className={`cursor-pointer appearance-none rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pl-7 pr-6 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 transition-colors min-h-[40px] ${
          compact ? 'w-[76px] sm:w-auto' : 'w-[78px] sm:w-auto'
        }`}
      >
        {(['en', 'hi', 'mr', 'gu'] as Language[]).map((lang) => (
          <option key={lang} value={lang}>
            {LANGUAGE_LABELS[lang].code} · {LANGUAGE_LABELS[lang].native}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--text-muted)]"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  );
}
